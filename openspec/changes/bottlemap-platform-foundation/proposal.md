## Why

Since the Polish deposit-return system started (1 Oct 2025), people returning bottles and cans regularly find Żabka machines (butelkomaty) that are full, broken or have a queue. Surveys report 78% of users have met a full machine and 69% a broken one. Nobody can see a machine's state before walking to it. BottleMap now has a partnership with Żabka and will get an official Żabka API. That lets us combine official store and machine data with crowdsourced reports, which crowdsourcing-only competitors such as "Butelkomat: Kaucja i Zwroty" and Botlo can't do. The repository today contains only a DOM-only, dark-only landing-page UI kit, so we need to set the platform architecture and MVP scope before any feature work starts.

## What Changes

- Turn the repository into a pnpm + Turborepo monorepo:
  - `apps/mobile`: Expo / React Native
  - `apps/api`: Fastify, run as separate read-api and write-api processes
  - `apps/worker`
  - `apps/web`: landing page and developer portal
  - `packages/tokens`, `packages/ui-web`, `packages/ui-native`, `packages/contracts`, `packages/domain`
- Move the existing `@bottlemap/ui` library into `packages/ui-web` without changing its public API. Its colours and radii become the first version of the new `packages/tokens`, which adds a light and a dark theme with a Żabka-green accent.
- Add an integration adapter for Żabka (`zabka-ingest`). The Żabka API is not documented yet, so this change writes down our **assumptions** about it and ships a fake implementation. Nothing outside the adapter may depend on the shape of Żabka's API.
- Add a store and machine catalog with a map:
  - Vector tiles served from the CDN
  - Filters: works now, cans, glass, open 24h
  - A list of the nearest stores with walking time
  - Hand-off to an external navigation app
- Add machine status as a probability, calculated from Żabka telemetry (when it's available) and from user reports. Each machine shows:
  - The current status with a confidence percentage
  - When the status was last confirmed
  - A status history for the last 24 hours
- Add status reports from users: works, full, broken, queue, plus an optional photo or comment. Reports are checked for fraud: the user must be near the store, there are cooldowns, and reports are compared against telemetry.
- Add points and levels:
  - Points are kept in an append-only, idempotent ledger.
  - Users have levels and appear in a ranking by city district.
  - Rewards are redeemed through Żabka. Linking a Żappka account is an **assumption** until we have documentation.
- Add a prediction of whether a full machine will be emptied within the hour. It sits behind a stable `predict(machineId, horizon)` interface and starts out as an hour-of-week heuristic.
- Add push notifications for favourite machines and for nearby full machines.
- Add a public REST API `/v1`, designed OpenAPI-first, with API keys, rate limits and signed webhooks. Which Żabka-sourced fields we may expose is limited by the contract (open question).
- Fix the copy in the design mockup: "Jak działa paczkomat?" should be "Jak działa butelkomat?".

## Capabilities

### New Capabilities
- `zabka-integration`: the adapter boundary, our documented assumptions about the Żabka API, the fake adapter, and how data is synced and kept fresh.
- `store-map`: the store and machine catalog, geo queries, map tiles, filters, the nearest-stores list and the navigation hand-off.
- `machine-status`: combining telemetry and reports into one status, the confidence score, the 24h history, and live updates.
- `status-reporting`: submitting a user report, anti-fraud checks, and the user trust score.
- `rewards`: the points ledger, levels, district rankings, the rewards catalog and redemption.
- `refill-prediction`: the prediction of whether a full machine will be emptied within a given time.
- `notifications`: push subscriptions and triggers, with debouncing.
- `public-api`: the versioned public REST API, API keys, rate limiting and webhooks.

### Modified Capabilities
<!-- None: openspec/specs/ is empty. -->

## Impact

- **Repository layout (BREAKING for the current package's build paths):** the root `package.json`, `tsup.config.ts`, `src/` and `playground/` move to `packages/ui-web`. We switch from the npm lockfile to pnpm.
- **New runtime dependencies:**
  - Expo, `@maplibre/maplibre-react-native`, Fastify
  - zod and an OpenAPI toolchain
  - PostgreSQL with PostGIS and TimescaleDB, Redis
  - Cloudflare (CDN/WAF), an EU container host, object storage for photos
  - FCM/APNs through Expo push
  - OpenTelemetry, Sentry
- **External dependency:** the Żabka API, whose contents, transport, quotas and data-redistribution rights are all still unknown. This is the main risk to the schedule.
- **Legal and privacy:**
  - GDPR: location data is coarsened, EXIF metadata is removed from photos, users can export and delete their data, and a DPIA is needed.
  - Using the Żabka brand depends on the partnership agreement.
