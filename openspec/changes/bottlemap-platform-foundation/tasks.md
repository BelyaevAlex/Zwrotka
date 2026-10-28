## 1. Monorepo foundation

- [x] 1.1 Create pnpm workspace + Turborepo (`pnpm-workspace.yaml`, `turbo.json`, root `package.json`), remove `package-lock.json`
- [x] 1.2 `git mv` existing `src/`, `playground/`, `tsup.config.ts`, `tsconfig.json` into `packages/ui-web`; verify `@bottlemap/ui` build output and exports are unchanged
- [x] 1.3 Add shared `tsconfig.base.json` (strict), ESLint + Prettier, and boundary lint rule forbidding Żabka adapter imports outside `ingest`
- [x] 1.4 Add Vitest workspace config and CI pipeline (typecheck, lint, test, build) for all packages
- [x] 1.5 Add `docker-compose.yml` for local Postgres (PostGIS + TimescaleDB) and Redis

## 2. Design tokens

- [x] 2.1 Create `packages/tokens` with semantic light/dark sets (Żabka-green accent, success/warning/danger/info, radius scale from `--bm-radius-*`)
- [x] 2.2 Generate CSS variables (with `[data-theme]` + `prefers-color-scheme`) and a typed RN theme object
- [x] 2.3 Add a "legacy" token set and switch `packages/ui-web` styles to consume generated variables without visual change

## 3. Contracts and domain

- [x] 3.1 Create `packages/contracts` with OpenAPI 3.1 document for `/v1` read endpoints, report submission, rewards and problem+json errors
- [x] 3.2 Generate zod schemas and a typed client from the OpenAPI document; add contract test helper
- [x] 3.3 Create `packages/domain` with internal models (`Store`, `Machine`, `TelemetrySample`, `Report`, `StatusSnapshot`)
- [x] 3.4 Implement status fusion (prior + telemetry + decayed trust-weighted reports, softmax confidence, separate QUEUE flag, UNKNOWN threshold) with unit tests for spec scenarios
- [x] 3.5 Implement Beta trust update and report validation rules (distance ≤ 75 m, accuracy ≤ 50 m, cooldowns, impossible travel) with unit tests
- [x] 3.6 Implement hour-of-week EWMA profile and district-prior shrinkage for `predict(machineId, horizonMin)` with unit tests

## 4. Backend skeleton

- [x] 4.1 Create `apps/api` Fastify app with module folders (`catalog`, `ingest`, `status`, `reports`, `rewards`, `prediction`, `notifications`, `public-api`) and `read-api` / `write-api` entrypoints
- [x] 4.2 Add DB migrations: stores, machines (PostGIS), users, trust, favourites, points_ledger, api_keys, outbox; Timescale hypertables `status_events`, `telemetry_samples` with hourly continuous aggregate and retention
- [x] 4.3 Implement transactional outbox relay to Redis Streams and a consumer-group helper in `apps/worker`
- [x] 4.4 Add auth (anonymous device bootstrap + account), problem+json error handler, OpenTelemetry and Sentry wiring

## 5. Żabka integration

- [x] 5.1 Define `ZabkaPort` and capability flags in `ingest`; document assumptions A1–A7 in module README
- [x] 5.2 Implement `FakeZabkaAdapter` seeded from fixtures + OSM import script, with configurable telemetry simulation
- [x] 5.3 Implement catalog sync job (full + delta) publishing `catalog.*` events, marking closed stores inactive
- [x] 5.4 Add retry/backoff, circuit breaker and quota-aware limiter wrapper; alert on open circuit
- [x] 5.5 Stub `HttpZabkaAdapter` behind `ZABKA_ADAPTER=http` (to be completed when documentation arrives)

## 6. Store map and read path

- [x] 6.1 Implement `/v1/stores` (bbox + filters), `/v1/stores/nearby` (Redis GEO), `/v1/stores/{id}`, and text search
- [x] 6.2 Implement vector tile build job (tippecanoe → PMTiles or `ST_AsMVT`) triggered by catalog events, uploaded to object storage
- [x] 6.3 Implement `/v1/status-feed` (compact, ETag, `Cache-Control` 15–30 s + stale-while-revalidate) from Redis status hashes
- [ ] 6.4 Configure Cloudflare caching rules for tiles and status feed; load-test read path to p95 < 200 ms at edge

## 7. Machine status

- [x] 7.1 Worker consumer: on `report.validated` / `telemetry.sample` recompute status via domain fusion, write Redis hash + `status_events`, publish `status.changed`
- [x] 7.2 Periodic decay recomputation job (≤ 5 min)
- [x] 7.3 Implement `/v1/machines/{id}/status` and `/history?window=24h` from continuous aggregate
- [x] 7.4 Implement SSE endpoint for machine detail / favourites using Redis pub/sub fan-out

## 8. Status reporting

- [x] 8.1 Implement `POST /v1/reports` in write-api with proximity, cooldown, daily limit and travel checks; write report + outbox in one transaction
- [x] 8.2 Implement photo upload (pre-signed URL), EXIF stripping and async moderation queue
- [x] 8.3 Implement trust evaluation job (30 min after report) updating Beta parameters and emitting confirm/reverse events
- [x] 8.4 Implement location coarsening after validation and anonymous reporting flag

## 9. Rewards

- [x] 9.1 Implement idempotent ledger writer (pending/confirmed/reversed) consuming report and trust events
- [x] 9.2 Implement balance, level and user stats projections; monthly district ranking ZSET
- [x] 9.3 Implement rewards catalog and `POST /v1/rewards/{id}/redeem` with idempotency key; coupon-code fulfilment
- [x] 9.4 Add Żappka linking/fulfilment path gated on adapter capability (A5)

## 10. Prediction

- [x] 10.1 Hourly worker job computing per-machine profiles from transitions; cache in Redis
- [x] 10.2 Implement `/v1/machines/{id}/prediction` reading cache only
- [x] 10.3 Record outcomes after horizon and compute calibration metric

## 11. Notifications

- [x] 11.1 Implement favourites and notification preference endpoints
- [x] 11.2 Implement push token registration (Expo push) and notifier consumer for favourite-breakdown and nearby-full triggers with 30 min debounce and 5 min flap suppression
- [x] 11.3 Implement optional outbound breakdown forwarding to Żabka (A7) behind config flag

## 12. Public API

- [x] 12.1 Implement API key issuance (hashed, tiered), rotation and revocation
- [x] 12.2 Implement per-key Redis token-bucket rate limiting with `429`, `Retry-After`, `RateLimit-*` headers
- [x] 12.3 Implement field source classification and configurable redistribution filter (A6)
- [x] 12.4 Implement signed webhook subscriptions with backoff retries and DLQ
- [x] 12.5 Add Deprecation/Sunset header middleware and contract tests against OpenAPI

## 13. Mobile app

- [x] 13.1 Create `apps/mobile` Expo app with tab navigation (Mapa, Nagrody, Historia, Konto), theme provider from `packages/tokens`, Polish copy
- [x] 13.2 Build `packages/ui-native` primitives: bottom sheet, tab bar, radio card, status badge, list row, 24h bar chart, switch, progress bar
- [x] 13.3 Map screen: MapLibre with PMTiles basemap (light/dark), store layer + status feed join, filters, nearest list, search, navigation hand-off
- [x] 13.4 Store details screen: status with confidence/freshness, accepted types, 24h chart, prediction, live SSE updates
- [x] 13.5 Report status screen with location capture and error handling ("Jak działa butelkomat?" — fix mockup typo "paczkomat")
- [x] 13.6 Rewards screen (points, level progress, stats, rewards catalog, district ranking) and Account/settings screen (notifications, favourites, location, anonymous reports, Żappka link)

## 14. Web, infra and compliance

- [x] 14.1 Create `apps/web` (landing + developer portal with API keys and OpenAPI docs) using `packages/ui-web`
- [x] 14.2 Provision EU infrastructure (containers, managed Postgres with Timescale, Redis, object storage, Cloudflare) as code
- [x] 14.3 Implement GDPR data export and deletion endpoints; prepare DPIA draft and brand-usage checklist for Żabka
- [ ] 14.4 Review assumptions A1–A7 against official Żabka API documentation once received and update design/specs
