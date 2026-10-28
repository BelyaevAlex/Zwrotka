# status-reporting Specification

## Purpose
How users report a machine's state and how reports are protected against abuse.
## Requirements
### Requirement: Bot protection on report submission
`POST /v1/reports` from the web app SHALL include a Cloudflare Turnstile token, which the write-api SHALL verify before running the other anti-fraud checks. Requests authenticated with a third-party API key are not accepted for reports.

#### Scenario: Missing Turnstile token
- **WHEN** a report arrives without a valid Turnstile token
- **THEN** the report is rejected with `422` and code `BOT_CHECK_FAILED`, and no points are awarded

#### Scenario: Turnstile disabled in development
- **WHEN** no Turnstile secret is configured
- **THEN** the check is skipped and reports are validated by the remaining rules

### Requirement: Telemetry cross-check as primary defence
Because a browser cannot attest the device, the system SHALL treat reports that contradict fresh Żabka telemetry (younger than 10 minutes) as contradicted at judging time, reverse their pending points and lower the reporter's trust, regardless of other reports.

#### Scenario: FULL report against low fill
- **WHEN** a user reports FULL and telemetry from 3 minutes earlier shows a fill level of 20%
- **THEN** the report's pending points are reversed and the user's β is incremented

### Requirement: Submit status report
An authenticated user SHALL be able to report a machine's state as one of Działa (WORKING), Pełny (FULL), Awaria (BROKEN) or Kolejka (QUEUE). The user MAY attach a photo or comment. Every report SHALL carry the device location and its accuracy.

#### Scenario: Valid report
- **WHEN** a user within 75 m of the store submits FULL with GPS accuracy of 20 m
- **THEN** the report is accepted, a `report.submitted` event is published, and the response shows the pending points awarded (for example +10)

### Requirement: Proximity check
The system SHALL reject a report if the reported location is more than 75 m from the store or if the GPS accuracy is worse than 50 m.

#### Scenario: Too far away
- **WHEN** a user 400 m from the store submits a report
- **THEN** the report is rejected with error `TOO_FAR` and no points are awarded

### Requirement: Rate limits and cooldowns
The system SHALL allow at most one report per user per machine every 10 minutes and at most 20 reports per user per day. It SHALL reject reports that imply impossible travel speed since the user's previous report.

#### Scenario: Repeated report
- **WHEN** a user reports the same machine twice within 10 minutes
- **THEN** the second report is rejected with `COOLDOWN`

#### Scenario: Impossible travel
- **WHEN** two reports from one user are 20 km apart within 5 minutes
- **THEN** the second report is rejected and the user's trust is decreased

### Requirement: Reporter trust
The system SHALL keep a trust score for each user as a Beta(α, β) distribution, starting with a low prior for new users. Thirty minutes after a report, the system SHALL compare it with the consensus or telemetry and update the trust score accordingly.

#### Scenario: Report confirmed by telemetry
- **WHEN** a user's FULL report is followed by telemetry showing fill ≥ 95%
- **THEN** the user's α is incremented

#### Scenario: Report contradicted
- **WHEN** a user's BROKEN report is contradicted by telemetry and by two trusted WORKING reports
- **THEN** the user's β is incremented and the report's pending points are reversed

### Requirement: Photo handling
Uploaded photos SHALL have EXIF metadata removed and SHALL be stored in object storage. They SHALL be moderated asynchronously before they become visible to other users.

#### Scenario: Photo with GPS EXIF
- **WHEN** a user uploads a photo containing GPS EXIF data
- **THEN** the stored file contains no EXIF metadata

### Requirement: Anonymous reporting
A user SHALL be able to enable "Anonimowe zgłoszenia". When it is enabled, their reports SHALL NOT be attributed to them in any public view, while still counting towards their points.

#### Scenario: Anonymous report in history
- **WHEN** another user views a machine's recent reports
- **THEN** reports from users with anonymous reporting enabled are shown without name or avatar

### Requirement: Location data minimisation
The system SHALL keep a report's raw coordinates only until the report has been validated. After validation it SHALL keep coordinates rounded to about 100 m.

#### Scenario: Stored report location
- **WHEN** a report has been validated
- **THEN** the stored location is coarsened and the raw coordinates are no longer kept

