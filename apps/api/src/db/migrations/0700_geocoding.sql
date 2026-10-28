-- Address points from the state address register (PRG, GUGiK): every official address in
-- Poland, 8.6 million of them. Loaded by infra/prg/import.sh and never written by the
-- application, so there are no foreign keys and no triggers — only what the geocoder reads.
-- Columns mirror the register's own fields (PRG_PunktyAdresowe shapefile) one for one.
--
-- Why a local copy instead of calling GUGiK's geocoding service (UUG): UUG answers only the
-- exact form "Miejscowość, Ulica Numer" with correct Polish diacritics, so "Jurowiecka 1,
-- Białystok", "ul. Jurowiecka 1" and "Bialystok, Jurowiecka 1" all return nothing from it.
-- Holding the register here lets the same normalisation as the store search apply (0600).

create table if not exists address_points (
  id          bigserial primary key,
  -- ID_IIP: the register's own identifier, kept so a row can be traced back to PRG.
  external_id text,
  teryt       text,                -- TERYT_GMI: identifies the gmina
  simc        text,                -- ID_SIMC: identifies the locality
  ulic        text,                -- ID_ULIC: identifies the street (null when there is none)
  commune     text,                -- NAZWA_GMI: disambiguates the many identically named villages
  city        text not null,       -- NAZWA_MSC
  -- Addresses in small localities have no street; the locality name carries the address.
  street      text,                -- NAZWA_ULC
  number      text not null,       -- NUMER_PORZ
  postal_code text,                -- KOD_POCZT
  location    geography(Point, 4326) not null
);

-- Stored rather than computed per query, so the trigram index and the WHERE clause match on
-- byte-identical text. bm_unaccent (migration 0600) is immutable, which is what allows it in a
-- generated column and an index. The commune is included because typing it only ever narrows:
-- every word of a query has to appear, so extra words in the haystack cost nothing.
alter table address_points
  add column if not exists search_text text generated always as (
    bm_unaccent(
      lower(
        coalesce(street || ' ', '') || number || ' ' || city ||
        coalesce(' ' || commune, '') || coalesce(' ' || postal_code, '')
      )
    )
  ) stored;

create index if not exists address_points_search_trgm_idx
  on address_points using gin (search_text gin_trgm_ops);

create index if not exists address_points_location_idx
  on address_points using gist (location);
