## Why

Sometimes every screen shows "Ładowanie…" forever. Nothing in the request path has a timeout: the session reads its bearer token from IndexedDB (forced in demo/OSM mode), `indexedDB.open()` has no `onblocked` handler and no timeout and is known to hang in WebKit, the device bootstrap and API requests have no timeout, and the service worker's NetworkFirst rule for API GETs waits for the network indefinitely. Any single hang blocks every request with neither data nor an error.

## What Changes

- IndexedDB token store: every operation times out (1.5 s) and handles `onblocked`; on failure the session keeps the token in memory.
- Demo and OSM modes keep the token in memory only (the demo API accepts any token).
- Every API request and the device bootstrap abort after 15 s, turning hangs into errors that screens show with a retry button.
- The service worker falls back to cached API responses after 5 s without a network answer.
- The shared loading indicator offers "Odśwież" after 10 s, so a user is never stuck without a way out.

## Capabilities

### Modified Capabilities
- `pwa-client`: no request may load forever (added requirement).

## Impact

- `apps/app`: `api/session.ts`, `api/session.default.ts`, `components/States.tsx`, `vite.config.ts`, tests.
