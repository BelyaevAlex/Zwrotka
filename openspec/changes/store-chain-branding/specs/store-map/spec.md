## ADDED Requirements

### Requirement: Store chain branding
Every store SHALL carry its chain (display name and normalised key) when known, and the app SHALL show a chain mark — the chain's name on a chain-coloured tile, never third-party logo artwork — in the nearest list, the store screen, the report screen and the selected-store map pin. Stores with an unknown chain SHALL show a neutral bottle mark labelled "Butelkomat".

#### Scenario: Lidl machine
- **WHEN** a store's chain is "Lidl sp. z o.o"
- **THEN** the API returns `chainKey: "lidl"` and the app shows a "Lidl" chain mark

#### Scenario: Unknown chain
- **WHEN** a store has no chain
- **THEN** the app shows the neutral "Butelkomat" mark instead of any brand
