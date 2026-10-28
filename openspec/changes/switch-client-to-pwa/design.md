## Context

- `bottlemap-platform-foundation` built an Expo / React Native client (`apps/mobile`, `packages/ui-native`). It typechecks and its pure logic is tested, but it has never run: this machine has no Xcode, no Android SDK and little disk space, and Expo Go cannot load the native MapLibre module.
- The backend was designed client-agnostic: OpenAPI contract, typed `openapi-fetch` client, SSE, CDN-cached status feed, vector tiles. A browser client can use all of it unchanged.
- `apps/web` (landing + developer portal) is already Vite + React and uses `packages/ui-web` (dark-only landing kit) and `packages/tokens`.
- Reusable from `apps/mobile`: `src/lib/*` (about 535 lines of pure TS with 33 tests) and `src/api/{client,queries,statusFeed}.ts`. Not reusable: screens, components, `ui-native`, `session.ts` (secure-store), `sse.ts` (`react-native-sse`).

## Goals / Non-Goals

**Goals:**
- One web codebase for the user-facing app, installable as a PWA on iOS and Android.
- Keep every screen and behaviour from the mockup and the foundation specs.
- Runs locally with `pnpm dev` in a browser; no native toolchain.
- Fast on mobile networks: small initial bundle, cached app shell and tiles.

**Non-Goals:**
- Native wrappers (Capacitor/TWA) — possible later, not in this change.
- Full offline mode. A report needs a fresh GPS fix, so reports are not queued offline.
- Background location or background sync.
- Changes to the backend beyond push, session cookies, CSRF and Turnstile.

## Decisions

### P1. Two web apps: `apps/web` and `apps/app` (option B)
- `apps/web` stays at `bottlemap.pl`: landing page, developer portal, Swagger.
- `apps/app` is the PWA at `app.bottlemap.pl`.
- The service worker scope, cache rules and bundle size of the PWA are then independent of the 1.4 MB Swagger chunk and of landing-page SEO needs.

*Alternative:* one app with `/app/*` routes. Rejected: one service worker would cache the portal too, and releases of the landing page and the app would be coupled.

### P2. Stack: Vite + React + React Router + TanStack Query + `vite-plugin-pwa`
- Same build tool and React version as `apps/web`.
- `vite-plugin-pwa` (Workbox) generates the manifest and service worker; `registerType: "prompt"` so a new version is offered, not forced mid-report.
- *Alternative:* Next.js. Rejected: the app is fully client-side (map, geolocation), and SSR adds hosting cost without benefit.

### P3. UI: new `packages/ui-app` on top of `packages/tokens/theme.css`
- DOM components for the mockup: BottomSheet (drag with pointer events, snap points), TabBar, RadioCard, StatusBadge, ListRow, BarChart24h (SVG), SwitchRow, ProgressBar, Chip, Button, Card, PointsPill.
- Styling with CSS modules and the `--bm-*` variables from `theme.css`, which already switch on `prefers-color-scheme` and `[data-theme]`.
- `packages/ui-web` stays as the landing kit; it is not extended for the app because it is dark-only and its components target a marketing page.

### P4. Map: MapLibre GL JS
- Store layer: the existing `/tiles/stores/{z}/{x}/{y}.mvt` (layer `stores`, properties `storeId`, `machineId`, `machineIds`, `accepts`, `open24h`), joined client-side with the polled status feed through `feature-state`.
- Basemap: style URL from `VITE_MAP_STYLE_URL` (light/dark). Production uses Protomaps PMTiles on the CDN through the `pmtiles` protocol; development may use a free hosted style.
- Navigation hand-off: links to Google Maps / Apple Maps with walking directions (`https://www.google.com/maps/dir/?api=1&destination=…&travelmode=walking`, `maps://` on iOS).

### P5. Session: httpOnly cookie on the shared site, bearer still supported
- `POST /v1/auth/device` additionally sets `bm_session` (httpOnly, Secure, `SameSite=Lax`, `Domain=.bottlemap.pl`) when called with `credentials: "include"`.
- `registerAuth` accepts the bearer header first, then the cookie.
- CSRF: cookie-authenticated mutating requests must send `X-CSRF-Token` equal to a non-httpOnly `bm_csrf` cookie (double-submit). Bearer requests are exempt.
- CORS: credentials allowed only for the app origin(s) from config.
- *Alternative:* token in IndexedDB + bearer. Simpler, but any XSS can steal the token. Kept as the fallback for local development across ports.

### P6. Push: Web Push with VAPID
- The app subscribes through `PushManager.subscribe` with the public VAPID key and sends the subscription to `POST /v1/me/push-tokens` with `platform: "web"`.
- Migration: `push_tokens.platform` allows `web`; new `subscription jsonb`; `token` stores the endpoint URL (unique).
- `WebPushSender` (library `web-push`) implements the existing `PushSender` interface; 404/410 responses mark the subscription invalid, like `DeviceNotRegistered` today.
- iOS: push only works for an installed PWA (16.4+). The app detects iOS Safari not in standalone mode and shows an "Dodaj do ekranu początkowego" guide before asking for notification permission.

### P7. Location without background access
- Geolocation API with `enableHighAccuracy` when the user opens the report screen; accuracy is sent as today.
- While the app is open and the user has allowed location, the app sends `PUT /v1/me/location` at most every 10 minutes when the position moved more than 200 m. Nearby alerts already ignore locations older than 24 h.

### P8. Anti-fraud without device attestation
- Dropped: App Attest / Play Integrity (foundation D7, v2). Browsers can fake GPS easily.
- Added: Cloudflare Turnstile token on `POST /v1/reports`, verified server-side.
- Kept and relied on: pending points until corroboration, Beta trust, cooldowns, impossible-travel checks, telemetry cross-checks. With Żabka telemetry, a FULL report contradicted by a 20% fill reading is reversed.

### P9. Offline and caching
- Precache the app shell (HTML, JS, CSS, icons).
- Runtime caching: vector tiles and basemap tiles `StaleWhileRevalidate` with an LRU limit (~2,000 tiles), status feed `NetworkFirst` with a 3 s timeout falling back to the last feed (shown as stale), API GETs `NetworkFirst`.
- Never cache: `POST`, auth, SSE.
- Offline banner; the report button is disabled offline.

### P10. Code move from `apps/mobile`
- Copy `src/lib/*` and its tests into `apps/app/src/lib`, replacing React Native imports (none in `lib`).
- Copy `src/api/{client,queries,statusFeed}.ts`; rewrite `session.ts` (cookie/IndexedDB) and `sse.ts` (native `EventSource` with `withCredentials`).
- Then delete `apps/mobile` and `packages/ui-native`, remove their manifests from the Dockerfiles, and set `.npmrc` back to the default node linker.

## Risks / Trade-offs

- [Users don't install the PWA, so iOS push never works] → Show the install guide after the first successful report and on the favourites screen; keep everything except push working in the browser tab.
- [GPS spoofing is easier in a browser] → P8; trust and telemetry cross-checks; points stay pending until corroborated.
- [Bottom sheet and map gestures feel worse than native] → Pointer-event sheet with snap points, `touch-action` tuned, test on real iOS Safari and Chrome Android before release.
- [Safari evicts PWA storage after weeks of inactivity] → Session is a cookie (not affected the same way); cached tiles are disposable.
- [Cookie session adds CSRF surface] → Double-submit token, `SameSite=Lax`, strict CORS origin list.
- [Losing the Expo work] → The pure logic and API layer are moved with their tests; the screens were never run, so little proven work is lost. Git history keeps the native client.

## Migration Plan

1. Build `apps/app` and `packages/ui-app` next to `apps/mobile`; move `lib` and API code with tests.
2. Backend: cookie session + CSRF, Web Push sender and migration, Turnstile check, contract update.
3. Delete `apps/mobile` and `packages/ui-native`; clean `.npmrc`, Dockerfiles, lockfile.
4. Add the `app` service to `docker-compose.yml` and `app.bottlemap.pl` to Terraform/Cloudflare.
5. Rollback: revert the removal commit to restore the native client; the backend changes are additive (bearer auth and Expo-style tokens can stay accepted until removed).

## Open Questions

- Basemap for production: self-hosted Protomaps PMTiles (needs a build and storage) vs a hosted style with usage terms.
- Do we keep Expo push support in the backend for a possible future native wrapper, or remove it now?
- Turnstile on every report or only for low-trust users?
