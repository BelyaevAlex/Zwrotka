# zabka-integration Specification

## Purpose
The boundary to the Żabka API: documented assumptions, adapters, capability detection, catalog sync and resilience.

## Requirements
### Requirement: Single integration boundary
The system SHALL access the Żabka API only through the `ZabkaPort` interface in the `ingest` module. No other module SHALL import Żabka-specific types or call Żabka endpoints.

#### Scenario: Other modules use internal models
- **WHEN** the `catalog`, `status` or `rewards` module needs store, machine or telemetry data
- **THEN** it consumes internal `Store`, `Machine` or `TelemetrySample` models or `catalog.*` / `telemetry.*` events, never Żabka response types

#### Scenario: Boundary enforced in CI
- **WHEN** code outside `apps/api/src/modules/ingest` imports from the Żabka adapter internals
- **THEN** the lint step fails

### Requirement: Documented API assumptions
The system SHALL keep the assumptions A1–A7 about the Żabka API in the design document. Each assumption SHALL have a fallback behaviour. The assumptions SHALL be reviewed against the official documentation when it becomes available.

#### Scenario: Fallback when an assumption is false
- **WHEN** an assumed capability (for example telemetry, A3) is not provided by the configured adapter
- **THEN** the dependent features use the documented fallback (for example status from reports only) without errors

### Requirement: Fake adapter for development
The system SHALL provide a `FakeZabkaAdapter`, seeded from fixture and OpenStreetMap data, that implements `ZabkaPort` including optional telemetry simulation. It SHALL be selectable through configuration.

#### Scenario: Local development without Żabka credentials
- **WHEN** the API runs with `ZABKA_ADAPTER=fake`
- **THEN** the store catalog is populated and simulated telemetry events are emitted at a configurable rate

### Requirement: Capability detection
The adapter SHALL report which optional capabilities it supports (`telemetry`, `zappka`, `webhooks`) at startup. The system SHALL enable or disable dependent features accordingly.

#### Scenario: Telemetry unavailable
- **WHEN** the adapter reports `telemetry: false`
- **THEN** the status fusion telemetry weight is zero and machine responses carry `sources: ["reports"]`

### Requirement: Catalog synchronisation
The system SHALL synchronise stores and machines from the adapter at least once per day, using delta sync when the source supports it. It SHALL publish `catalog.store_upserted`, `catalog.store_closed` and `catalog.machine_upserted` events.

#### Scenario: Store closed upstream
- **WHEN** a store present in the catalog is no longer returned by a full sync
- **THEN** the store is marked inactive, a `catalog.store_closed` event is published and the store disappears from map tiles at the next tile build

### Requirement: Resilience to upstream failures
The adapter SHALL apply retries with exponential backoff, a circuit breaker and quota-aware rate limiting. An upstream outage SHALL NOT make the read path unavailable.

#### Scenario: Żabka API down
- **WHEN** the Żabka API returns errors for 10 consecutive minutes
- **THEN** the circuit opens, the last known catalog keeps being served, telemetry evidence decays, and an alert is raised

