# machine-status Specification

## Purpose
Fused machine status from telemetry and reports, with confidence, freshness, 24-hour history and live updates.

## Requirements
### Requirement: Fused machine status
The system SHALL compute each machine's current status, one of WORKING, FULL or BROKEN, by combining these sources of evidence:
- a prior from the machine's hour-of-week profile
- Żabka telemetry, when available
- user reports, weighted by reporter trust, proximity and a time decay specific to each state

QUEUE SHALL be computed as a separate boolean flag using the same method.

#### Scenario: Recent full reports override old working evidence
- **WHEN** two trusted users report FULL within the last 10 minutes and the last WORKING evidence is 3 hours old
- **THEN** the machine status is FULL

#### Scenario: Telemetry and reports agree
- **WHEN** telemetry shows fill ≥ 95% and one user reports FULL
- **THEN** the status is FULL with a higher confidence than with either source alone

### Requirement: Confidence and freshness
Every status SHALL include a confidence value from 0 to 1, the time of the latest evidence that agrees with it, and the list of contributing sources. The UI SHALL display the confidence as a percentage ("92% pewności") and the freshness as relative time ("Potwierdzone 4 min temu").

#### Scenario: Low confidence
- **WHEN** confidence is below 0.5 or no evidence is younger than 24 h
- **THEN** the API returns `status: "UNKNOWN"` and the UI shows "brak danych"

### Requirement: Evidence decay
The system SHALL recompute statuses whenever new evidence arrives, and SHALL also recompute them periodically (at least every 5 minutes) so that old evidence fades. The decay time constants SHALL be: QUEUE 15 min, FULL 60 min, BROKEN 6 h, WORKING 60 min, telemetry 10 min.

#### Scenario: Queue fades
- **WHEN** a QUEUE report is 45 minutes old and no new evidence arrives
- **THEN** the queue flag is cleared

### Requirement: Fill level from telemetry
When telemetry provides a fill level, the system SHALL expose it as `fillPct`. When it does not, the system SHALL NOT invent a percentage.

#### Scenario: No telemetry
- **WHEN** the adapter has no telemetry capability
- **THEN** machine responses omit `fillPct`

### Requirement: 24-hour status history
The system SHALL provide hourly aggregates for the last 24 hours, giving the dominant status and the report count for each hour. This feeds the "Ostatnie 24 h" bar chart.

#### Scenario: Details screen chart
- **WHEN** the client requests `/v1/machines/{id}/history?window=24h`
- **THEN** it receives 24 hourly buckets, each with `dominantStatus` and `reportCount`, plus the total report count

### Requirement: Live updates
The system SHALL publish status changes to clients that are viewing a machine's details or that have it as a favourite, using Server-Sent Events. Map views SHALL receive updates by polling the status feed cached at the CDN (with a TTL of at most 30 s).

#### Scenario: Status change while viewing details
- **WHEN** a machine's status changes while a user has its details screen open
- **THEN** the screen updates within 5 seconds without a manual refresh

