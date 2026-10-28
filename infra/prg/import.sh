#!/usr/bin/env bash
# Loads the Polish state address register (PRG, GUGiK) into `address_points`, the table the
# geocoder reads (migration 0700). PRG is published free of charge "do dowolnego wykorzystania"
# and is the only complete source of Polish addresses: 8.6 million points.
#
#   infra/prg/import.sh                # whole country
#   infra/prg/import.sh --teryt 20     # one voivodeship by TERYT prefix (20 = podlaskie)
#   infra/prg/import.sh --keep         # keep the download and the extracted layer
#
# Needs Docker and about 10 GB of free disk in WORK_DIR: the download is 560 MB and the
# address layer alone expands to ~7 GB (the register ships a very wide DBF). Neither GDAL nor
# psql has to be installed — both run in containers.
#
# Environment:
#   PRG_URL     source archive (default: the nationwide shapefile package)
#   WORK_DIR    download/extract directory (default: .prg-import, git-ignored)
#   PSQL        command executing SQL read from stdin against the target database
#   GDAL_IMAGE  image providing ogr2ogr
set -euo pipefail

PRG_URL="${PRG_URL:-https://opendata.geoportal.gov.pl/prg/adresy/PunktyAdresowe/POLSKA.zip}"
WORK_DIR="${WORK_DIR:-.prg-import}"
GDAL_IMAGE="${GDAL_IMAGE:-ghcr.io/osgeo/gdal:alpine-small-latest}"
PSQL="${PSQL:-docker compose exec -T postgres psql -v ON_ERROR_STOP=1 -U bottlemap -d bottlemap}"

# Layer and field names as published in the PRG shapefile package.
LAYER="PRG_PunktyAdresowe_POLSKA"

teryt_prefix=""
keep=0
while [ $# -gt 0 ]; do
  case "$1" in
    --teryt)
      teryt_prefix="${2:?--teryt needs a TERYT prefix, e.g. 20}"
      shift 2
      ;;
    --keep) keep=1; shift ;;
    -h | --help) sed -n '2,18p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) echo "unknown argument: $1" >&2; exit 64 ;;
  esac
done

cd "$(dirname "$0")/../.."
mkdir -p "$WORK_DIR/shp"
# Resolved because it is bind-mounted into the GDAL container, where a relative path is meaningless.
work_abs="$(cd "$WORK_DIR" && pwd)"
archive="$WORK_DIR/prg-addresses.zip"

if [ -s "$archive" ]; then
  echo "==> using cached $archive"
else
  echo "==> downloading $PRG_URL (560 MB)"
  curl -fL --retry 3 --retry-delay 5 -o "$archive.part" "$PRG_URL"
  mv "$archive.part" "$archive"
fi

if [ -s "$WORK_DIR/shp/$LAYER.shp" ]; then
  echo "==> using already extracted $LAYER"
else
  # Only the address layer: the package also holds streets and localities, which would triple
  # the unpacked size for nothing.
  echo "==> extracting $LAYER (~7 GB)"
  unzip -q -o "$archive" "$LAYER.*" -d "$WORK_DIR/shp"
fi

# The register is in PL-1992 (EPSG:2180). ogr2ogr reprojects to WGS 84 and writes plain lat/lng
# columns, so loading is a COPY and needs no PostGIS-aware client. The layer ships without a
# .cpg, hence SHAPE_ENCODING.
if [ -s "$WORK_DIR/addresses.csv" ]; then
  echo "==> using already converted addresses.csv"
else
  echo "==> converting to WGS 84 CSV (the slow step)"
  docker run --rm -e SHAPE_ENCODING=UTF-8 -v "$work_abs:/data" "$GDAL_IMAGE" \
    ogr2ogr -f CSV /data/addresses.csv "/data/shp/$LAYER.shp" \
    -t_srs EPSG:4326 \
    -select ID_IIP,NUMER_PORZ,KOD_POCZT,NAZWA_ULC,ID_ULIC,NAZWA_GMI,TERYT_GMI,NAZWA_MSC,ID_SIMC \
    -lco GEOMETRY=AS_XY -lco STRING_QUOTING=IF_NEEDED
fi

echo "==> loading into Postgres"
# The staging table mirrors the CSV column for column, so a rename upstream fails loudly here
# rather than quietly importing nulls. UNLOGGED because it is thrown away at the end.
$PSQL <<'SQL'
drop table if exists address_points_staging;
create unlogged table address_points_staging (
  x           double precision,
  y           double precision,
  external_id text,
  number      text,
  postal_code text,
  street      text,
  ulic        text,
  commune     text,
  teryt       text,
  city        text,
  simc        text
);
SQL

# \copy reads from the client side, so the CSV is streamed in over stdin and never has to be
# visible inside the database container.
echo "\\copy address_points_staging from stdin with (format csv, header true)" \
  | cat - "$WORK_DIR/addresses.csv" \
  | $PSQL

where_teryt=""
[ -n "$teryt_prefix" ] && where_teryt="and teryt like '${teryt_prefix}%'"

# Maintaining a GIN trigram index row by row across millions of inserts costs far more than
# rebuilding it once at the end, so it comes off for the duration of the load.
$PSQL <<'SQL'
drop index if exists address_points_search_trgm_idx;
drop index if exists address_points_location_idx;
SQL

$PSQL <<SQL
begin;
truncate address_points;
insert into address_points
  (external_id, teryt, simc, ulic, commune, city, street, number, postal_code, location)
select
  external_id, teryt, simc, nullif(ulic, ''), nullif(commune, ''),
  city, nullif(street, ''), number, nullif(postal_code, ''),
  ST_SetSRID(ST_MakePoint(x, y), 4326)::geography
from address_points_staging
where city is not null and city <> ''
  and number is not null and number <> ''
  and x is not null and y is not null
  $where_teryt;
drop table address_points_staging;
commit;
SQL

echo "==> rebuilding indexes (minutes on the full country)"
$PSQL <<'SQL'
create index address_points_search_trgm_idx on address_points using gin (search_text gin_trgm_ops);
create index address_points_location_idx on address_points using gist (location);
analyze address_points;
select count(*) as address_points, count(distinct city) as cities from address_points;
SQL

if [ "$keep" -eq 0 ]; then
  rm -rf "$WORK_DIR/shp" "$WORK_DIR/addresses.csv" "$archive"
fi
echo "==> done"
