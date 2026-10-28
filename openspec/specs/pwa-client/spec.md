# pwa-client Specification

## Purpose
The BottleMap user-facing app as an installable web application (PWA): screens, map, browser session, foreground location, offline behaviour and updates.

## Requirements
### Requirement: Installable web app
The user-facing app SHALL be a web application served at its own origin (`app.bottlemap.pl`), separate from the landing page and developer portal. It SHALL provide a web app manifest (name, icons, `display: standalone`, theme colours for light and dark) and a service worker so that it can be installed on iOS and Android home screens.

#### Scenario: Install on Android
- **WHEN** a user opens the app in Chrome on Android
- **THEN** the browser offers installation and the installed app opens in standalone mode without browser UI

#### Scenario: Runs in a normal browser tab
- **WHEN** a user opens the app in a browser without installing it
- **THEN** all screens work, except that push notifications may be unavailable

### Requirement: Mockup screens in the browser
The app SHALL implement the mockup screens — map with bottom sheet, store details, report status, rewards, account/settings — with the bottom tab bar (Mapa, Nagrody, Historia, Konto), Polish copy, and light and dark themes that follow the system setting.

#### Scenario: Dark mode
- **WHEN** the device uses dark mode
- **THEN** the app and the map style use the dark theme

### Requirement: Map in the browser
The map SHALL use MapLibre GL JS with the store vector tiles (`/tiles/stores/{z}/{x}/{y}.mvt`, layer `stores`) joined with the polled status feed, and a configurable basemap style.

#### Scenario: Status colours on the map
- **WHEN** the status feed reports a machine as FULL
- **THEN** that store's marker uses the FULL colour without reloading the tiles

### Requirement: Browser session
The app SHALL obtain an anonymous device session through `POST /v1/auth/device`. On the production site the session SHALL be kept in an httpOnly cookie, and mutating requests authenticated by the cookie SHALL carry a CSRF token matching the `bm_csrf` cookie.

#### Scenario: Missing CSRF token
- **WHEN** a cookie-authenticated `POST /v1/reports` arrives without a matching `X-CSRF-Token`
- **THEN** the API responds `403` with code `CSRF_TOKEN_INVALID`

#### Scenario: Bearer clients unaffected
- **WHEN** a request is authenticated with an `Authorization: Bearer` token
- **THEN** no CSRF token is required

### Requirement: Foreground location
The app SHALL request the browser location only after a user action (opening the report screen, tapping "locate me", or enabling nearby alerts). While the app is open and permission is granted, it SHALL send the coarse location at most every 10 minutes and only when the user moved more than 200 m.

#### Scenario: Location denied
- **WHEN** the user denies location permission
- **THEN** the map still works, the nearest list is sorted by the map centre, and the report screen explains that location is required to report

### Requirement: Offline behaviour
The service worker SHALL precache the app shell and cache map tiles and the last status feed. When offline, the app SHALL open, show the cached map and statuses marked as possibly outdated, and disable report submission.

#### Scenario: Opening the app offline
- **WHEN** the user opens the installed app without a network connection
- **THEN** the app shell loads, cached statuses are shown with an offline banner, and "Zgłoś status" is disabled

### Requirement: Update prompt
When a new version of the app is available, the app SHALL offer to reload instead of reloading automatically.

#### Scenario: New version during a report
- **WHEN** a new service worker is installed while the user is on the report screen
- **THEN** the app shows a "Nowa wersja — odśwież" prompt and does not reload until the user accepts

