# rewards Specification

## Purpose
Points ledger, levels, user statistics, district ranking, rewards catalog and redemption.

## Requirements
### Requirement: Append-only points ledger
All changes to points SHALL be recorded as immutable entries in a ledger. Each entry SHALL have a unique source event id, so that processing the same event twice never awards points twice. Balances SHALL be derived from the ledger.

#### Scenario: Duplicate event delivery
- **WHEN** the same `report.submitted` event is consumed twice
- **THEN** exactly one ledger entry exists for it

### Requirement: Pending and confirmed points
Points for a report SHALL start as pending. They SHALL become confirmed when the report is corroborated by telemetry, by a second reporter, or by 2 hours passing without contradiction. They SHALL be reversed if the report is contradicted.

#### Scenario: Corroborated report
- **WHEN** a second trusted user reports the same state within 30 minutes
- **THEN** the first report's pending points become confirmed

### Requirement: Levels
The system SHALL assign each user a level based on confirmed lifetime points, for example Srebrny, Złoty and Platynowy. It SHALL show the points still needed for the next level ("260 do Platyny").

#### Scenario: Level-up
- **WHEN** a user's confirmed lifetime points cross the Platynowy threshold
- **THEN** the user's level becomes Platynowy and a level-up notification is sent

### Requirement: User statistics
The system SHALL show per-user statistics: number of reports, deposit value recovered (when available) and containers returned or plastic weight (when available).

#### Scenario: Rewards screen stats
- **WHEN** a user opens the rewards screen
- **THEN** they see their report count and the other statistics for which data exists

### Requirement: District ranking
The system SHALL rank districts by the confirmed points earned by their users in the current month. The ranking SHALL be served from a precomputed projection.

#### Scenario: Ranking view
- **WHEN** a user opens "Ranking dzielnic"
- **THEN** the top districts are shown with relative progress bars, and the response is served without querying the ledger directly

### Requirement: Rewards catalog and redemption
The system SHALL list rewards with a points cost and whether the user can afford them ("Brakuje 260"). Redeeming a reward SHALL debit the ledger exactly once, using an idempotency key. If Żappka integration is available, the reward SHALL be fulfilled through it. Otherwise the reward SHALL be fulfilled with a Żabka-issued coupon code.

#### Scenario: Redeem coffee
- **WHEN** a user with 1240 confirmed points redeems "Kawa w Żabce" (1000 pkt)
- **THEN** a −1000 ledger entry is written, the reward is fulfilled, and the balance shows 240

#### Scenario: Retry after network error
- **WHEN** the client retries a redemption with the same idempotency key
- **THEN** no second debit occurs and the original result is returned

### Requirement: Żappka account linking (assumption A5)
When the adapter supports Żappka, a user SHALL be able to link their Żappka account. The link status SHALL be shown on the account screen ("Żappka połączona").

#### Scenario: Żappka not supported
- **WHEN** the adapter reports `zappka: false`
- **THEN** the account-linking option is hidden and rewards are fulfilled with coupon codes

