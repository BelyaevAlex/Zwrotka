# public-api Specification

## Purpose
Versioned public REST API: OpenAPI contract, API keys, rate limits, redistribution control, webhooks and error format.

## Requirements
### Requirement: OpenAPI-first contract
The public API SHALL be defined in an OpenAPI 3.1 document in `packages/contracts`. Server-side validation and client SDKs SHALL be generated from that document. The mobile app SHALL use the same contract.

#### Scenario: Contract drift
- **WHEN** a route's response does not match the OpenAPI schema
- **THEN** contract tests in CI fail

### Requirement: Versioning
All public endpoints SHALL be under `/v1`. Breaking changes SHALL require a new major version. Deprecated endpoints SHALL send `Deprecation` and `Sunset` headers for at least 6 months before removal.

#### Scenario: Deprecated endpoint
- **WHEN** a client calls an endpoint scheduled for removal
- **THEN** the response includes `Deprecation` and `Sunset` headers

### Requirement: Read endpoints
The public API SHALL provide these read endpoints:
- `GET /v1/stores`, with bbox and filters
- `GET /v1/stores/nearby`
- `GET /v1/stores/{id}`
- `GET /v1/machines/{id}/status`
- `GET /v1/machines/{id}/history`
- `GET /v1/machines/{id}/prediction`
- `GET /v1/status-feed`

These endpoints SHALL be served from the same read model that is cached at the CDN.

#### Scenario: Status feed caching
- **WHEN** a client requests `/v1/status-feed` with a matching `If-None-Match`
- **THEN** the response is `304 Not Modified`

### Requirement: API keys and tiers
Third-party access SHALL require an API key. Keys SHALL be stored hashed and belong to a tier (free or partner) that defines rate limits. Keys SHALL be possible to rotate and revoke.

#### Scenario: Missing key
- **WHEN** a third-party request has no valid API key
- **THEN** the response is `401` with a problem+json body

### Requirement: Rate limiting
The system SHALL enforce per-key rate limits and SHALL return `429` with `Retry-After` and `RateLimit-*` headers when a limit is exceeded.

#### Scenario: Limit exceeded
- **WHEN** a free-tier key exceeds its per-minute quota
- **THEN** further requests get `429` until the window resets

### Requirement: Data redistribution control (assumption A6)
Every field derived from Żabka data SHALL carry a source classification. The public API SHALL expose only fields whose classification the partnership agreement allows to be redistributed. This SHALL be configurable without a code change.

#### Scenario: Raw telemetry not allowed
- **WHEN** configuration marks `fillPct` as non-redistributable
- **THEN** public API responses omit `fillPct`, while the first-party app still receives it

### Requirement: Webhooks
Partners SHALL be able to subscribe to the `machine.status_changed` and `machine.prediction_changed` events. Deliveries SHALL be signed with HMAC-SHA256. Failed deliveries SHALL be retried with exponential backoff for up to 24 h and then moved to a dead-letter queue.

#### Scenario: Endpoint temporarily down
- **WHEN** a partner endpoint returns `503`
- **THEN** delivery is retried with increasing delays, and the partner can see the failure in the developer portal

### Requirement: Error format
Errors SHALL use RFC 9457 `application/problem+json`, with a stable `type` URI and a machine-readable `code`.

#### Scenario: Validation error
- **WHEN** `lat` is out of range
- **THEN** the response is `400` with `code: "VALIDATION_ERROR"` and the invalid parameter named

