## Context

- The repository has one package, `@bottlemap/ui`. It is a React DOM component kit for a landing page: dark theme only, blue accent, plain CSS variables (`--bm-*`), built with tsup, no tests and no CI. None of its components work in React Native.
- The product design (`docs/Zrzut ekranu 2026-10-28 o 15.18.48.png`) has five mobile screens, each in a light and a dark version:
  - map with a bottom sheet
  - machine details
  - report status
  - rewards
  - account / settings
- BottleMap has a partnership with Żabka. An official Żabka API is promised but has no documentation yet. Without it we have no telemetry on how full the machines are. With it, we may have telemetry.
- Competing apps rely only on crowdsourcing. Our advantages are official data, predictions, real rewards and a public API.
- Load assumptions:
  - About 10–13k stores.
  - Up to tens of thousands of users at the same time.
  - Map traffic is mostly reads.
  - Report writes come in bursts in the evening.
  - Target: map data delivered in under 200 ms at the CDN edge.

## Goals / Non-Goals

**Goals:**
- One TypeScript monorepo, with contracts and domain logic shared between the app, the API and the worker.
- A read path that scales horizontally and costs about the same at 10× traffic. Reads are served from the CDN and Redis and do not touch Postgres.
- Isolate the undocumented Żabka API completely, so the rest of the system can be built and tested now against a fake adapter.
- Make status confidence and prediction pure, testable domain functions with stable interfaces.
- Design the public API from day one: OpenAPI first, versioned.

**Non-Goals:**
- Machine-learning prediction. It comes later, behind the same interface.
- Microservices. We start with a modular monolith.
- Coverage of other retail chains or of other deposit operators.
- Building our own turn-by-turn navigation. We hand off to external navigation apps.
- Redesigning the landing-page UI kit.

## Decisions

### D1. Monorepo: pnpm + Turborepo
```
apps/mobile      Expo (React Native), MapLibre
apps/api         Fastify; entrypoints: read-api, write-api
apps/worker      stream consumers + scheduled jobs
apps/web         landing + developer portal (uses packages/ui-web)
packages/tokens      single TS source of light/dark tokens -> CSS vars + RN theme
packages/ui-web      existing @bottlemap/ui (moved, unchanged API)
packages/ui-native   RN primitives for the mockups (sheet, tab bar, radio card, bar chart…)
packages/contracts   OpenAPI spec + zod schemas + generated client
packages/domain      pure TS: status fusion, trust, prediction, points rules
```
*Alternatives:* Nx is heavier than we need. Separate repos would lose the shared types between packages.

### D2. Client: React Native + Expo, MapLibre with self-hosted PMTiles

> **Superseded** by change `switch-client-to-pwa` (decisions P1–P10): the client is an installable PWA (`apps/app`), and `apps/mobile` / `packages/ui-native` were removed.

- Expo gives us one codebase for iOS and Android, EAS builds, over-the-air updates and push notifications.
- MapLibre has no per-map-load fees and supports our own vector layers and light/dark map styles.
- Basemap: Protomaps PMTiles stored in object storage and served through the CDN.

*Alternatives:*
- Flutter: Dart can't share code with the backend.
- Native apps: two codebases.
- PWA: weak push and background location on iOS.
- Google or Apple map SDKs: cost per load, and their custom layers are weaker.

### D3. Backend: Fastify modular monolith, read and write paths split (CQRS)
- One codebase. The modules are `catalog`, `ingest`, `status`, `reports`, `rewards`, `prediction`, `notifications` and `public-api`.
- Each module owns its own tables. Modules communicate only through events or exported interfaces.
- The code is deployed as separate processes so each can scale on its own:
  - `read-api`: stateless; reads from Redis and the CDN.
  - `write-api`: accepts reports and writes them to Postgres through an outbox.
  - `worker`: runs the event consumers and scheduled jobs.
- `notifications` and `prediction` are the first candidates to become separate services later.

*Alternatives:*
- NestJS: more ceremony than we need.
- Go: we would lose shared TypeScript code.
- Microservices: too much operational cost for an MVP.

### D4. Data stores
- **PostgreSQL + PostGIS:** stores, machines, users, trust, the points ledger, API keys.
- **TimescaleDB** (in the same cluster): the `status_events` and `telemetry_samples` hypertables.
  - A continuous aggregate per machine and hour feeds the 24h chart.
  - Retention policies drop raw samples after 90 days.
- **Redis:**
  - `status:{machineId}` hash holding each machine's current status
  - a GEO set for nearest-store queries
  - ZSETs for district rankings
  - token buckets for rate limiting
  - pub/sub for SSE fan-out
- **Event bus:** Redis Streams with consumer groups, fed by a transactional outbox table in Postgres. This guarantees a report and its event are never lost one without the other. We move to NATS JetStream when replay or durability needs grow.

*Alternatives:*
- ClickHouse: only worth it once there are hundreds of millions of events.
- Kafka: too much operational cost at this scale.

### D5. Żabka integration: anti-corruption adapter + documented assumptions
The rest of the system depends only on this interface, `ZabkaPort`:
```ts
interface ZabkaPort {
  listStores(since?: Date): AsyncIterable<ExternalStore>;        // A1
  listMachines(storeId?: string): AsyncIterable<ExternalMachine>; // A2
  telemetry?(since: Date): AsyncIterable<ExternalTelemetry>;     // A3 (optional)
  zappka?: ZappkaPort;                                           // A5 (optional)
}
```
The adapter maps Żabka's records into our own models (`Store`, `Machine`, `TelemetrySample`) and publishes `catalog.*` and `telemetry.*` events. It ships in two implementations:

- `FakeZabkaAdapter` is seeded from fixtures and OSM, and can simulate telemetry.
- `HttpZabkaAdapter` is written once the documentation arrives.

Optional capabilities (`telemetry`, `zappka`) are detected when the app starts. Features that depend on them degrade gracefully when they're missing.

**Assumptions** (to be checked against the real documentation; each has a fallback):

| # | Assumption | If false |
|---|---|---|
| A1 | Store list with id, coordinates, address, opening hours, delta sync | Full nightly sync; OSM for gaps |
| A2 | Per-store machine presence and accepted types (PET, can, glass) | Store-level flag only; types crowdsourced |
| A3 | Telemetry: fill level (0–100 or full flag), error state, emptied events | Status from reports only; prediction learns from report transitions |
| A4 | Pull REST with OAuth2 client credentials, quotas ≥ 1 req/s | Adaptive polling within quota; webhooks if offered |
| A5 | Żappka account linking (OAuth) and żappsy crediting | Internal points + Żabka-issued coupon codes |
| A6 | We may redistribute derived status (not raw telemetry) via public API | Public API exposes crowdsourced status only |
| A7 | Żabka wants breakdown reports fed back | Outbound webhook to Żabka from `notifications` |

### D6. Status fusion and confidence
This is a pure function in `packages/domain`:
```
for state s ∈ {WORKING, FULL, BROKEN, QUEUE}:
  E_s = w_tel · telemetryEvidence_s · e^(−age/τ_tel)
      + Σ_reports trust_u · proximity_i · e^(−Δt_i/τ_s) · [r_i = s]
p_s = (α0 · prior_s(machine, hourOfWeek) + E_s) / (α0 + Σ E)     # Dirichlet posterior mean, α0 = 1
confidence = max_s p_s
τ: QUEUE 15 min · FULL 60 min · BROKEN 6 h · WORKING 60 min; τ_tel 10 min
```
- The status shown is the state with the highest confidence. "Confirmed X min ago" is the time of the most recent report or telemetry sample that agrees with it.
- QUEUE is a separate flag. Telemetry can't detect a queue, so it is not part of the main state.
- Status is recomputed whenever a new report or telemetry sample arrives, and also periodically so old evidence fades.

*Alternatives:* majority vote ignores how old a report is and how trustworthy the reporter is. An HMM is overkill for an MVP. Softmax over raw scores was tried first and rejected during implementation: it needs an arbitrary temperature, and without one a single fresh report only reaches ~42%. With the Dirichlet form, no evidence falls back to the prior and the strength of the evidence controls the confidence directly.

### D7. Trust and anti-fraud
- Each user's trust is a Beta(α, β) distribution; their weight in status fusion is its mean. A user's trust goes up or down depending on whether their report agreed with the consensus or telemetry 30 minutes later.
- New users start with a low trust prior.
- A report is accepted only if:
  - the device's GPS is within 75 m of the store and its accuracy is better than 50 m,
  - the user hasn't reported this machine in the last 10 minutes,
  - the user has made at most 20 reports today,
  - the user hasn't moved impossibly fast since their previous report.
- Points stay **pending** until the report is corroborated by telemetry or by a second reporter, or until a timeout passes without contradiction.
- App Attest and Play Integrity come in v2.

### D8. Points ledger
- `points_ledger(id, user_id, delta, reason, source_event_id UNIQUE, status pending|confirmed|reversed, created_at)`.
- Balances, levels and district rankings are projections built from the ledger: a materialized view plus a Redis ZSET.
- Redeeming a reward is a debit entry in the ledger, made with an idempotency key.
- If Żappka integration (A5) is available, a reward is credited as żappsy through the adapter with the same idempotency key.

### D9. Prediction
- Interface: `predict(machineId, horizonMin) -> { pAvailable, pEmptied, basis }`.
- The MVP uses an hour-of-week profile per machine, built from FULL→WORKING transitions. It is computed with EWMA over 8 weeks.
- When a machine has little data, its profile is pulled towards the average of its district (empirical Bayes).
- Profiles are recomputed by an hourly batch job in the worker and cached in Redis.
- The `basis` field tells clients when there wasn't enough data, so the UI can hide the prediction.

### D10. Read path and live updates
- **Store points:** vector tiles. We build them in batch from PostGIS with tippecanoe, or with `ST_AsMVT`. They change rarely, so they are served from the CDN with a long cache life (TTL).
- **Status:** one compact status feed for all machines (~10k entries, a few hundred KB gzipped), plus a per-tile variant. It is served from the CDN with a 15–30 s TTL, ETag and stale-while-revalidate. The client merges this feed with the point tiles.
- **Map screen:** the app polls the CDN every 30–60 s.
- **Detail and favourites screens:** use Server-Sent Events, fanned out through Redis pub/sub.

*Alternatives:* WebSockets for every map viewer would mean tens of thousands of stateful connections for very little benefit.

### D11. Public API
- The OpenAPI 3.1 spec in `packages/contracts` is the source of truth. Server-side request validation and the client SDKs are generated from it.
- Versioning:
  - The version is in the URL (`/v1`).
  - Deprecations are announced with `Sunset` and `Deprecation` headers.
- API keys are stored as hashes, with tiers (free and partner).
- Rate limiting is enforced at Cloudflare and with Redis token buckets.
- Webhooks:
  - Event types: `machine.status_changed` and `machine.prediction_changed`.
  - Signed with HMAC-SHA256.
  - Retried with exponential backoff and moved to a dead-letter queue after the last attempt.
- Public reads use the same CDN-cached read model as the app.

### D12. Design tokens
- `packages/tokens` is the single source of design tokens. It defines semantic names (for example `bg`, `surface`, `text`, `accent`, `success`, `warning`, `danger`, `info`) in a light and a dark set, with a Żabka-green accent.
- The radius scale is kept from `--bm-radius-*`.
- It generates two outputs:
  - CSS variables for `ui-web`, including `[data-theme]` and `prefers-color-scheme`.
  - A typed theme object for `ui-native`.
- `ui-web` keeps its current values through a "legacy" token set, so the landing page doesn't change.

### D13. Infrastructure and operations
- Containers run in an EU region, either GCP europe-central2 or AWS eu-central-1. We use managed Postgres with TimescaleDB support (for example Timescale Cloud EU) and managed Redis.
- Cloudflare provides the CDN, WAF and DNS.
- Photos go to S3-compatible object storage. EXIF metadata is stripped and the photos are moderated asynchronously.
- Monitoring: OpenTelemetry traces, metrics and logs, plus Sentry for both the app and the server.
- GDPR:
  - Store raw GPS only until the report has been validated. After that, keep coordinates rounded to about 100 m.
  - Provide data export and data deletion endpoints.
  - Offer anonymous reporting (it already appears in the settings mockup).

## Risks / Trade-offs

- [The Żabka API is very different from our assumptions A1–A7] → All access goes through `ZabkaPort` and the fake adapter, and each assumption has a documented fallback. Re-check them as soon as the documentation arrives.
- [The contract forbids redistributing Żabka-derived data (A6)] → The public API returns only fields we are allowed to share. A per-field `source` tag lets us filter them out.
- [Too few reports when we launch (cold start)] → Use telemetry where it exists, priors from district averages, and say clearly when confidence is low ("brak danych").
- [Farming for rewards and GPS spoofing] → Points stay pending until corroborated, reports are checked against telemetry, the trust score down-weights bad reporters, and device attestation comes in v2.
- [Bursts of evening writes and storms of push notifications] → The outbox and streams absorb the bursts. Notifications are debounced (at most 1 per machine per user every 30 minutes).
- [Too much load on the CDN/feed or delays from caching] → Status data is at most 30 s old. That is acceptable compared with status lifetimes measured in minutes.
- [Moving to the monorepo breaks consumers of `@bottlemap/ui`] → Keep the package name and exports, and re-publish from `packages/ui-web`.
- [TimescaleDB is not available on the managed Postgres we choose] → Use Timescale Cloud EU, or fall back to native partitioning plus rollup tables.

## Migration Plan

1. Create the pnpm workspace. Use `git mv` to move the current `src/`, `playground/`, `tsup.config.ts` and `tsconfig.json` into `packages/ui-web`. Check that `pnpm --filter @bottlemap/ui build` produces identical `dist` exports.
2. Add the other apps and packages next to it. Nothing else depends on them yet.
3. Rollback: the move is a single commit, so reverting that commit restores the old layout.

## Open Questions

- Żabka API: what data it contains (A1–A3), how it is delivered and its quotas (A4), Żappka integration (A5), redistribution rights (A6), and whether Żabka wants reports fed back (A7).
- Brand usage terms: can we use the logo on map markers, and do we need co-branding approval for the app name?
- Who the public API is for (cities, operators, researchers) and what pricing tiers it has.
- Do we cover returns at the counter (staff take containers by hand when the machine is down) as a separate status?
- Hosting: GCP Warsaw or AWS Frankfurt (team preference, credits).
