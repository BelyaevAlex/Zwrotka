# catalog-import Specification

## Purpose
Loading bottle and can return machines from open data sources (OpenStreetMap) into the catalog, without inventing missing data.

## Requirements
### Requirement: Import return machines from OpenStreetMap
The system SHALL provide a command that loads all bottle/can return machines in Poland from OpenStreetMap into the catalog, creating one location and one machine per OSM element, marked with `source = osm` and the element's brand or operator as `chain`.

#### Scenario: First import
- **WHEN** the importer runs against an empty catalog and Overpass returns 3 return machines
- **THEN** 3 stores and 3 machines with `source = osm` exist and a `catalog.store_upserted` event is published for each store

#### Scenario: Re-run is idempotent
- **WHEN** the importer runs twice with the same OSM data
- **THEN** no duplicate stores or machines are created and the second run publishes no events

### Requirement: Honest defaults for missing OSM data
The importer SHALL NOT invent opening hours. A location without parseable `opening_hours` SHALL be stored with `hours_known = false`, and the API SHALL report it as `open: true` with `openUntil: null` and `open24h: false`. Accepted container types SHALL come from `recycling:*` and `vending` tags, defaulting to PET.

#### Scenario: Machine without opening hours
- **WHEN** an OSM machine has no `opening_hours` tag
- **THEN** the API shows the location as open with no closing time

#### Scenario: Can return
- **WHEN** an OSM machine has `vending=bottle_return;can_return`
- **THEN** its machine accepts PET and CAN

### Requirement: Removal safety
When OSM machines disappear, the importer SHALL deactivate the corresponding locations, but SHALL refuse to deactivate anything if the new import contains fewer than half of the currently active OSM locations.

#### Scenario: Truncated Overpass response
- **WHEN** an import returns 100 machines while 2,000 OSM locations are active
- **THEN** nothing is deactivated and the importer exits with an error

### Requirement: Resilient fetching and attribution
The importer SHALL retry Overpass "too busy" and timeout errors with backoff across mirrors, support importing from a saved file, and record the ODbL attribution "© OpenStreetMap contributors".

#### Scenario: Busy server
- **WHEN** the first Overpass mirror answers 504 "server too busy"
- **THEN** the importer waits and retries, then tries the next mirror

