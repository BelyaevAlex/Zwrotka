## 1. App scaffold

- [x] 1.1 Create `apps/app` (Vite + React + React Router + TanStack Query), dev server on port 5174, `VITE_API_BASE_URL` and `VITE_MAP_STYLE_URL` env, Polish copy
- [x] 1.2 Add `vite-plugin-pwa`: manifest (name, icons, standalone, light/dark theme colours), service worker with `registerType: "prompt"` and the update prompt
- [x] 1.3 Create `packages/ui-app` with theme setup on `@bottlemap/tokens/theme.css` (system light/dark, `[data-theme]` override)

## 2. Move client logic from apps/mobile

- [x] 2.1 Move `apps/mobile/src/lib/*` and tests into `apps/app/src/lib`; all tests pass under vitest
- [x] 2.2 Move `src/api/{client,queries,statusFeed}.ts`; rewrite session (cookie with IndexedDB bearer fallback) and SSE (native `EventSource`)

## 3. UI components (packages/ui-app)

- [x] 3.1 BottomSheet with pointer-event drag and snap points, TabBar with search button
- [x] 3.2 RadioCard, StatusBadge, ListRow, Chip, Button, IconButton, Card, PointsPill
- [x] 3.3 BarChart24h (SVG), SwitchRow/NavRow, ProgressBar, SVG icon set; component tests with Testing Library

## 4. Screens

- [x] 4.1 Map: MapLibre GL JS, store tile layer joined with status feed via feature-state, filters, nearest list, search, locate-me, navigation links
- [x] 4.2 Store details: status with confidence and freshness, accepted types, 24 h chart, prediction, live SSE updates
- [x] 4.3 Report status ("Jak działa butelkomat?"): geolocation with accuracy, photo via file input with `capture`, Turnstile widget, problem-code messages
- [x] 4.4 Rewards (points, level, stats, catalog, redeem, district ranking) and History
- [x] 4.5 Account/settings: notification preferences, favourites, anonymous reports, default filter, Żappka link when available

## 5. PWA features

- [x] 5.1 Runtime caching rules (tiles SWR with LRU, status feed NetworkFirst with stale fallback, no caching of POST/auth/SSE) and offline banner with disabled reporting
- [x] 5.2 Web Push subscription flow with iOS standalone detection and "Dodaj do ekranu początkowego" guide
- [x] 5.3 Foreground location updates (≤ every 10 min, > 200 m moved)

## 6. Backend changes

- [x] 6.1 Cookie session on `POST /v1/auth/device`, cookie auth in `registerAuth`, double-submit CSRF for cookie-authenticated mutations, credentialed CORS for configured app origins
- [x] 6.2 Migration: `push_tokens.platform` allows `web`, add `subscription jsonb`; update `POST /v1/me/push-tokens` contract and handler
- [x] 6.3 `WebPushSender` (VAPID config, 404/410 handling) behind `PushSender`; select sender by token platform
- [x] 6.4 Turnstile verification on `POST /v1/reports` (`BOT_CHECK_FAILED`, skipped without secret)
- [x] 6.5 Judging: reports contradicted by telemetry younger than 10 min are always contradicted

## 7. Remove the native client

- [x] 7.1 Delete `apps/mobile` and `packages/ui-native`; drop them from Dockerfile manifest lists and docs
- [x] 7.2 Restore the default pnpm node linker in `.npmrc`, reinstall, and confirm build/typecheck/test/lint pass

## 8. Infra and docs

- [x] 8.1 Add `app` service to `docker-compose.yml` (nginx static build) and `apps/app/Dockerfile`
- [x] 8.2 Terraform/Cloudflare: `app.bottlemap.pl` static hosting, VAPID keys and Turnstile secret in Secret Manager
- [x] 8.3 Update `openspec/config.yaml` context and supersede D2 in the foundation design
