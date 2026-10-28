# notifications Specification

## Purpose
Push notifications about machine status (favourite breakdowns, full machines nearby) and how users subscribe to them.

## Requirements
### Requirement: Web Push delivery
Push notifications SHALL be delivered with the Web Push protocol using VAPID keys. The app SHALL register a push subscription through `POST /v1/me/push-tokens` with `platform: "web"` and the subscription object. The system SHALL delete subscriptions that the push service reports as gone (HTTP 404 or 410).

#### Scenario: Subscription registered
- **WHEN** a user enables "Awaria w ulubionych" and grants notification permission
- **THEN** the app sends its push subscription and later receives breakdown notifications for favourite machines

#### Scenario: Expired subscription
- **WHEN** sending to a subscription returns HTTP 410
- **THEN** the subscription is deleted and no further sends are attempted to it

### Requirement: iOS install guidance before push
On iOS, where Web Push works only for installed web apps, the app SHALL show instructions for adding the app to the home screen instead of requesting notification permission when it is not running in standalone mode.

#### Scenario: iOS Safari tab
- **WHEN** a user on iOS Safari (not installed) turns on a notification setting
- **THEN** the app shows the "Dodaj do ekranu początkowego" guide and does not call the permission prompt

### Requirement: Nearby alerts from foreground location
Location-based alerts ("Pełny automat w pobliżu") SHALL use the last coarse location the app sent while it was open. The system SHALL NOT rely on background location.

#### Scenario: Stale location
- **WHEN** the user's last location update is older than 24 hours
- **THEN** the user receives no nearby alerts until the app sends a new location

