# store-map Specification

## Purpose
Store and machine catalog shown on the map and in lists: tiles, filters, nearest stores, search, navigation hand-off, themes and chain branding.

## Requirements
### Requirement: Store and machine catalog
The system SHALL store each Żabka store with an id, location (PostGIS point), address, district and opening hours. It SHALL store each of the store's return machines with the container types it accepts (PET, CAN, GLASS).

#### Scenario: Store with machine
- **WHEN** a client requests a store that has a machine accepting PET and cans
- **THEN** the response includes the store data, opening hours and `accepts: ["PET","CAN"]` for that machine

### Requirement: Map tiles from the CDN
The system SHALL serve store locations as vector tiles that can be cached by the CDN. Status SHALL be delivered separately in a status feed, so that store tiles can be cached for a long time.

#### Scenario: Map viewport load
- **WHEN** the mobile app displays a map viewport
- **THEN** it loads store tiles from the CDN and joins them with the status feed by machine id, with p95 edge latency under 200 ms

### Requirement: Map filters
The map and list SHALL support filters "Działa teraz" (current status WORKING and store open), "Puszki" (accepts CAN), "Szkło" (accepts GLASS) and "24h" (store open around the clock). Filters SHALL combine with AND.

#### Scenario: Works now and cans
- **WHEN** the user enables "Działa teraz" and "Puszki"
- **THEN** only open stores whose machine accepts cans and whose current status is WORKING are shown

### Requirement: Nearest stores list
The system SHALL return the nearest stores to a given position, ordered by distance, with walking time, opening hours and current status. The list SHALL be shown in the map bottom sheet.

#### Scenario: Nearby query
- **WHEN** the client requests `/v1/stores/nearby?lat=…&lng=…&limit=10`
- **THEN** the system returns up to 10 stores sorted by distance, each with `distanceM`, `walkMin`, `openUntil` and `status`

### Requirement: Store search
The system SHALL allow searching stores by street or address text ("Dokąd z butelkami?").

#### Scenario: Search by street
- **WHEN** the user types "Piotrkowska"
- **THEN** matching stores are returned, ordered by relevance and then by distance

### Requirement: Navigation hand-off
The app SHALL open walking directions to a selected store in the user's chosen external navigation app.

#### Scenario: Navigate to machine
- **WHEN** the user taps "Prowadź do automatu"
- **THEN** the app opens the default maps app with walking directions to the store's coordinates

### Requirement: Light and dark themes
The app SHALL render the map style and all UI in light and dark themes, following the system setting by default.

#### Scenario: System dark mode
- **WHEN** the device is in dark mode
- **THEN** the app uses the dark token set and the dark map style

### Requirement: Store chain branding
Every store SHALL carry its chain (display name and normalised key) when known, and the app SHALL show a chain mark — the chain's name on a chain-coloured tile, never third-party logo artwork — in the nearest list, the store screen, the report screen and the selected-store map pin. Stores with an unknown chain SHALL show a neutral bottle mark labelled "Butelkomat".

#### Scenario: Lidl machine
- **WHEN** a store's chain is "Lidl sp. z o.o"
- **THEN** the API returns `chainKey: "lidl"` and the app shows a "Lidl" chain mark

#### Scenario: Unknown chain
- **WHEN** a store has no chain
- **THEN** the app shows the neutral "Butelkomat" mark instead of any brand

