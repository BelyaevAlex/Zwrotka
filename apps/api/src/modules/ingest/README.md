# ingest — Żabka integration

The only module that talks to the Żabka API (design D5, spec `zabka-integration`). Everything under
`adapters/` is private: ESLint fails any import of `ingest/adapters/**` from outside this module.
Other modules consume internal models (`StoreInput`, `MachineInput`, `TelemetrySample`) and the
`catalog.*` / `telemetry.*` events.

```
adapters/types.ts       ZabkaPort + assumed upstream shapes, capability detection
adapters/mapping.ts     anti-corruption mapping → internal models
adapters/fake.ts        FakeZabkaAdapter (fixtures/zabka-stores.json, simulated telemetry, fake Żappka)
adapters/http.ts        HttpZabkaAdapter stub (ZABKA_ADAPTER=http) — throws until docs arrive
adapters/resilience.ts  quota limiter → retry/backoff → circuit breaker
sync.ts                 full/delta catalog sync, telemetry pull
```

## Configuration

| Variable                                                   | Meaning                                                                       |
| ---------------------------------------------------------- | ----------------------------------------------------------------------------- |
| `ZABKA_ADAPTER`                                            | `fake` (default) or `http` (stub, not implemented yet)                        |
| `FAKE_TELEMETRY_PER_MIN`                                   | simulated telemetry samples per minute; `0` disables the telemetry capability |
| `ZABKA_BASE_URL`, `ZABKA_CLIENT_ID`, `ZABKA_CLIENT_SECRET` | reserved for the HTTP adapter (A4)                                            |

## Capabilities

Detected at startup from the adapter (`detectCapabilities`) and published as `ctx.capabilities`:

- `telemetry` — `port.telemetry` exists. Without it the status fusion gets no telemetry evidence and
  machine responses carry `sources: ["reports"]` and no `fillPct`.
- `zappka` — `port.zappka` exists; registers `ctx.services.zappka`.
- `webhooks` — upstream can push changes (not used yet; we poll).
- `reportBreakdown` (A7) — when present, registers `ctx.services.partnerFeedback`.

## Jobs (worker)

| Job                    | Interval                   | Notes                                                                                                                              |
| ---------------------- | -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `ingest.catalog.full`  | 24 h (and at worker start) | upsert all, close missing stores, deactivate missing machines; refuses to close stores if upstream returns < 50 % of active stores |
| `ingest.catalog.delta` | 15 min                     | stores changed since the last cursor and their machines                                                                            |
| `ingest.telemetry`     | 60 s                       | only with the telemetry capability; publishes `telemetry.sample`                                                                   |

Resilience: 1 req/s quota with burst 5, 4 retries with exponential backoff + jitter, circuit opens
after 10 minutes of continuous failures (or 20 consecutive failures), 60 s cooldown. Opening logs
an error with `alert: "zabka_circuit_open"` and sets Redis key `ingest:circuit`. The read path never
calls the adapter, so it keeps serving the last known catalog while telemetry evidence decays.

## Assumptions about the Żabka API (A1–A7)

To be reviewed against the official documentation as soon as it arrives (task 14.4).

| #   | Assumption                                                                                | Where it shows up                                            | If false (fallback)                                                                 |
| --- | ----------------------------------------------------------------------------------------- | ------------------------------------------------------------ | ----------------------------------------------------------------------------------- |
| A1  | Store list with id, coordinates, address, opening hours and an `updatedAt` for delta sync | `ExternalStore`, `listStores(since)`                         | Full nightly sync only; OpenStreetMap (`scripts/import-osm.ts`) fills gaps          |
| A2  | Per-store machine presence and accepted types (PET, ALU, GLASS)                           | `ExternalMachine`, `listMachines`                            | Store-level "has machine" flag only; accepted types crowdsourced                    |
| A3  | Telemetry: fill level 0–100 or full flag, error state, emptied events                     | `ExternalTelemetry`, optional `telemetry(since)`             | Capability off: status from reports only; prediction learns from report transitions |
| A4  | Pull REST with OAuth2 client credentials, quota ≥ 1 req/s                                 | `HttpZabkaAdapter`, `QuotaLimiter`                           | Adaptive polling within quota; webhooks if offered (`webhooks` capability)          |
| A5  | Żappka account linking (OAuth) and żappsy crediting                                       | optional `zappka` port → `ctx.services.zappka`               | Internal points + Żabka-issued coupon codes (rewards module)                        |
| A6  | We may redistribute derived status (not raw telemetry) through the public API             | `public-api` redistribution policy (`REDISTRIBUTION_POLICY`) | Public API exposes crowdsourced status only                                         |
| A7  | Żabka wants breakdown reports fed back                                                    | optional `reportBreakdown` → `ctx.services.partnerFeedback`  | Outbound webhook from `notifications` (`PARTNER_FORWARDING`)                        |

## Fixtures and OSM

- `apps/api/fixtures/zabka-stores.json` — ~150 **synthetic** stores in Łódź and Warsaw (not real Żabka
  data), regenerated with `pnpm --filter @bottlemap/api exec tsx scripts/generate-fake-fixture.ts`.
- `apps/api/scripts/import-osm.ts` — Overpass query for `brand=Żabka`, converts to the same fixture
  format. Respect the ODbL licence and Overpass usage policy before running it.
