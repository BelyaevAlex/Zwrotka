## Why

BottleMap should show all bottle and can return machines in Poland, not only those in Żabka stores, and the official Żabka API is still undocumented. OpenStreetMap already maps reverse vending machines (`vending=bottle_return`) under an open licence (ODbL), so it is the fastest legal source. Scraping third-party maps such as butelkomat.pl was rejected: that site blocks automated access, and copying a substantial part of someone else's database without consent infringes the EU/Polish database right.

## What Changes

- Add an OpenStreetMap importer for all bottle/can return machines in Poland (`pnpm --filter @bottlemap/api import:osm`): fetches from the Overpass API (with retries and mirrors) or reads a saved Overpass JSON file, normalises the elements, and upserts them into `stores` and `machines` with the matching `catalog.*` events.
- Store the origin of every location: new `stores.source` (`zabka` or `osm`), `stores.chain` (brand/operator, e.g. Lidl, Biedronka, Żabka) and `stores.hours_known`.
- Locations without known opening hours are treated as open with no closing time, instead of inventing hours.
- OSM rows that disappear upstream are deactivated, with the same "refuse to close more than half" safety as the Żabka sync.
- Attribution "© OpenStreetMap contributors" is kept with imported data (ODbL).

## Capabilities

### New Capabilities
- `catalog-import`: importing return machines from OpenStreetMap into the catalog.

### Modified Capabilities
<!-- None: the store-map requirements keep working; filtering by chain is out of scope. -->

## Impact

- `apps/api`: new script `scripts/import-machines-osm.ts` with a pure parser module, migration `0500_catalog_sources.sql`, catalog writer/read model/summaries learn `source`, `chain`, `hours_known`.
- No new dependencies. Network access to the Overpass API only when the importer runs.
- Data licence: the catalog becomes partly ODbL-derived; the public API docs must carry OSM attribution.
