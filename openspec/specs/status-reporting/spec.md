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

