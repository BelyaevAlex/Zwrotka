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

### Requirement: Favourite machines
A user SHALL be able to mark stores as favourites ("Ulubione automaty") and see how many favourites they have.

#### Scenario: Add favourite
- **WHEN** a user marks a store as a favourite
- **THEN** it appears in their favourites, and the count on the settings screen increases

### Requirement: Notification preferences
A user SHALL be able to switch each notification type on or off separately:
- "Awaria w ulubionych": a favourite machine breaks down
- "Pełny automat w pobliżu": a machine near the user is full
- "Przypomnienie o zwrocie": a reminder to return containers

#### Scenario: Disabled type
- **WHEN** "Pełny automat w pobliżu" is off
- **THEN** the user receives no notifications of that type

### Requirement: Favourite breakdown alert
When a favourite machine's status changes to BROKEN with a confidence of at least 0.7, the system SHALL send a push notification to users who have that machine as a favourite and have this type enabled.

#### Scenario: Favourite breaks
- **WHEN** a favourite machine becomes BROKEN with confidence 0.8
- **THEN** each subscribed user receives a single push notification

### Requirement: Debouncing
The system SHALL send at most one notification per user per machine per 30 minutes. It SHALL NOT notify on a status that flaps back within 5 minutes.

#### Scenario: Flapping status
- **WHEN** a machine goes BROKEN → WORKING → BROKEN within 10 minutes
- **THEN** a user receives at most one notification

### Requirement: Location-based alert
The system SHALL notify only users whose last known location (coarse, shared with consent) is within 1 km of a machine that becomes FULL. This SHALL apply only while location sharing is allowed ("Lokalizacja: Podczas używania" or "Zawsze").

#### Scenario: No location permission
- **WHEN** a user has not granted location permission
- **THEN** they receive no location-based notifications

### Requirement: Outbound partner notification (assumption A7)
When enabled by configuration, the system SHALL send machine breakdown events to Żabka through the adapter or a signed webhook.

#### Scenario: Breakdown forwarded
- **WHEN** a machine becomes BROKEN with a confidence of at least 0.8 and partner forwarding is enabled
- **THEN** a signed event containing the store id, machine id, status and confidence is delivered to the configured Żabka endpoint

