## Context

The catalog (`stores`, `machines`) is filled by the ingest module from the Żabka adapter. OSM models a reverse vending machine as a point (`amenity=vending_machine` + `vending=bottle_return`, sometimes `can_return`), often without an address or opening hours, tagged with `brand`/`operator` of the shop it stands in, and optionally `recycling:*` tags for accepted containers.

## Goals / Non-Goals

**Goals:** one command that loads every OSM return machine in Poland into the catalog; idempotent re-runs; honest handling of missing data.

**Non-Goals:** chain filter in the app; merging OSM machines with Żabka API stores (deduplication) — later, once the Żabka API exists; scraping third-party sites.

## Decisions

- **One location per OSM machine.** Each OSM element becomes a `stores` row (`external_id = osm:<type>/<id>`, `source = 'osm'`) with one `machines` row (`external_id = osm:<type>/<id>`). Simple and idempotent; several machines in one shop appear as nearby points.
- **Name and address.** Title = street + house number when present, else `name`, else brand/operator, else "Butelkomat". `chain` = `brand` ?? `operator` ?? null. City from `addr:city`, district from `addr:suburb`.
- **Accepted containers.** From `recycling:plastic_bottles`/`recycling:PET_bottles` → PET, `recycling:cans` / `vending` containing `can_return` → CAN, `recycling:glass_bottles` → GLASS. With no such tags: PET (a bottle return machine by definition).
- **Opening hours.** Parse simple `opening_hours` (`24/7`, `Mo-Sa 06:00-23:00; Su 10:00-20:00`, `off`). Unparseable or missing → `hours_known = false`, stored with empty days; the API then reports `open: true`, `openUntil: null`, `open24h: false`.
- **Fetching.** POST to Overpass with `[timeout:180]`, `User-Agent` with contact; on 429/504/"too busy" retry with backoff across mirrors (overpass-api.de, overpass.private.coffee, overpass.kumi.systems). `--file` reads a saved response, `--dry-run` only prints statistics.
- **Writing.** Reuse `sqlCatalogWriter` (`upsertStores`, `upsertMachines`) so events go through the outbox; deactivate OSM rows that vanished, only when the new import has at least half the active OSM rows.

## Risks / Trade-offs

- [OSM coverage is incomplete] → Import is repeatable; crowdsourced reports can later add missing machines.
- [Duplicates with Żabka API stores] → Out of scope; `source` and `chain` make later merging possible.
- [ODbL share-alike] → Keep attribution; publishing the derived database requires ODbL terms for that part.
