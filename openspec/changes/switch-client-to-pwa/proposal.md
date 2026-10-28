## Why

BottleMap should ship as a web app that users install on their phones as a PWA, not as a native app. A native client means two store builds, store review for every release, and a toolchain (Xcode, Android SDK) the team cannot run locally today: the Expo app from `bottlemap-platform-foundation` has never run on a device or simulator. A PWA can be opened from a link (store map, QR code in a Żabka), runs in any browser during development, and can reuse almost all of the client logic already written. Web Push now works on iOS for installed PWAs, which removes the main reason the foundation design rejected a PWA.

## What Changes

- **BREAKING:** remove `apps/mobile` (Expo / React Native) and `packages/ui-native`, together with their dependencies (Expo, React Native, MapLibre RN, Reanimated, Metro…).
- Add `apps/app`: an installable PWA (Vite + React + `vite-plugin-pwa`) served at `app.bottlemap.pl`. It contains all five screens from the mockup — map with bottom sheet, store details, report status, rewards, account/settings — in light and dark, with Polish copy.
- Keep `apps/web` (landing + developer portal at `bottlemap.pl`) as a separate app (option B), so the PWA's service worker and bundle stay small.
- Add `packages/ui-app`: DOM components for the app (bottom sheet, tab bar, radio card, status badge, list row, 24 h bar chart, switch row, progress bar, chip, points pill) themed from `packages/tokens` (`theme.css`).
- Move the pure client logic from `apps/mobile/src/lib` (status labels, filters, ETag cache, prediction text, problem messages, time formatting) and the API layer (React Query hooks, status feed polling) into `apps/app` with their tests.
- Map: MapLibre GL JS with the existing `/tiles/stores/{z}/{x}/{y}.mvt` layer and a basemap style URL (Protomaps PMTiles or a free hosted style).
- Push: Web Push with VAPID keys instead of Expo push. The backend gains a `WebPushSender` behind the existing `PushSender` interface; **BREAKING** for the contract: `POST /v1/me/push-tokens` accepts a Web Push subscription (`platform: web`).
- Session: the session token is stored in an httpOnly, `SameSite=Lax` cookie shared by `app.bottlemap.pl` and `api.bottlemap.pl`, with CSRF protection for mutating requests. Bearer tokens keep working for third parties and tests.
- Anti-fraud without device attestation: App Attest / Play Integrity (planned for v2) are dropped. Telemetry cross-checks, pending points and trust scores stay the main defence; Cloudflare Turnstile is added on report submission.

## Capabilities

### New Capabilities
- `pwa-client`: installability, service worker and offline behaviour, session handling in the browser, geolocation and camera access, "add to home screen" onboarding for iOS push.

### Modified Capabilities
- `notifications`: push delivery moves to Web Push; location-based alerts use the last location sent while the app was open (no background location).
- `status-reporting`: report submission requires a Turnstile token; device attestation is no longer planned.

Note: `bottlemap-platform-foundation` has not been archived yet, so its specs are not in `openspec/specs/`. This change adds requirements to `notifications` and `status-reporting` (ADDED only) and must be archived after the foundation change.

## Impact

- **Removed:** `apps/mobile`, `packages/ui-native`, Expo-related config in `.npmrc` (`node-linker=hoisted` can go back to the pnpm default), the mobile entries in Dockerfiles' manifest lists, and the Expo push sender.
- **Added code:** `apps/app`, `packages/ui-app`, `WebPushSender` in the notifications module, cookie session + CSRF in `http/auth.ts`, Turnstile verification in the reports module.
- **Contract:** `POST /v1/me/push-tokens` body changes; `push_tokens.platform` gains `web` and a `subscription` JSON column (new migration).
- **Dependencies:** add `maplibre-gl`, `pmtiles`, `vite-plugin-pwa` (Workbox), `web-push`; remove the Expo / React Native stack.
- **Infra:** a new static site `app.bottlemap.pl` (Cloudflare/GCS like the web app), VAPID keys and the Turnstile secret in Secret Manager, `docker-compose.yml` gains an `app` service.
- **Design:** decision D2 of `bottlemap-platform-foundation` (React Native + Expo) is superseded by this change.
