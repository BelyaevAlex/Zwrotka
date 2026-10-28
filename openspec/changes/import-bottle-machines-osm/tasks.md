## 1. Data model

- [x] 1.1 Migration `0500_catalog_sources.sql`: `stores.source`, `stores.chain`, `stores.hours_known`
- [x] 1.2 Catalog writer, read model and summaries handle `source`, `chain`, `hours_known` (unknown hours → open, no closing time)

## 2. Importer

- [x] 2.1 Pure parser: Overpass elements → normalised locations (name, address, chain, accepts, opening hours) with unit tests
- [x] 2.2 Fetcher with retries/backoff across Overpass mirrors, `--file`, `--dry-run`, `--out`
- [x] 2.3 Writer: upsert through the catalog writer (outbox events), deactivate vanished OSM rows with the 50 % safety
- [x] 2.4 `import:osm` package script and documentation
