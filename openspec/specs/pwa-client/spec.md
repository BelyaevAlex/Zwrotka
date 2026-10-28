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

### Requirement: Startup preloading with a splash screen
When an app screen (any route except the landing page `/`) opens, the app SHALL show a splash screen immediately and, before showing the first screen, load in parallel the code of all screens and the data of the main tabs. It SHALL show the app after everything has loaded or after at most 8 seconds, whichever comes first, continuing to load anything missing in the background.

#### Scenario: Normal start
- **WHEN** the user opens the app with a working connection
- **THEN** a splash with loading progress is shown until all screens and tab data are loaded, and afterwards switching tabs shows content without a loading spinner

#### Scenario: Slow or failing network
- **WHEN** some preload requests have not finished after 8 seconds or have failed
- **THEN** the app opens anyway and the missing parts load in the background

#### Scenario: Landing page
- **WHEN** the user opens the landing page `/`
- **THEN** it renders immediately without the splash, preloading runs in the background, and if the user enters the app before it finishes, the app shows the loading screen until it does

#### Scenario: App fails to start
- **WHEN** the app's JavaScript has not started 20 seconds after an app route was opened
- **THEN** the splash shows an error message and a "Odśwież" button instead of loading forever

### Requirement: No request loads forever
API requests, including the device session bootstrap, SHALL fail after at most 15 seconds without a response, and token storage problems (e.g. a blocked or hanging IndexedDB) SHALL NOT block requests. A loading indicator shown for more than 10 seconds SHALL offer a way to reload.

#### Scenario: Hanging IndexedDB
- **WHEN** opening IndexedDB never completes
- **THEN** within about 1.5 seconds the session continues with an in-memory token and requests proceed

#### Scenario: Hanging API request
- **WHEN** the API does not answer a request for 15 seconds
- **THEN** the request fails and the screen shows its error state with a retry button instead of "Ładowanie…"

#### Scenario: Long loading
- **WHEN** a loading indicator has been visible for 10 seconds
- **THEN** it shows "Długo to trwa" with an "Odśwież" button

