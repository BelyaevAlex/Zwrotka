## ADDED Requirements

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
