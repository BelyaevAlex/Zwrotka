# BottleMap infrastructure

Infrastructure as code for task 14.2 of `openspec/changes/bottlemap-platform-foundation` (design D3, D4, D10, D11, D13).

> **Status: written, never applied.** Nothing here has been planned or applied against a real account, and
> `terraform validate` has not been run in CI yet. Review it before the first apply.

## Target architecture

```
                       Cloudflare (DNS, WAF rate limits, cache, Worker "bm-<env>-router")
 app / partners ──► api.bottlemap.pl ──► Worker ── GET/HEAD/OPTIONS ──► Cloud Run  bm-<env>-read-api  ─┐
                                              └── POST/PUT/PATCH/DELETE ► Cloud Run  bm-<env>-write-api ─┤
 app / web ─────► tiles.bottlemap.pl ─► Worker ─► GCS bm tiles bucket (public, PMTiles + MVT)          │
                                                                                                      │ Direct VPC egress
                                         Cloud Run  bm-<env>-worker (always-on CPU, min 1) ───────────┤
                                         Cloud Run job bm-<env>-migrate                               │
                                                                                                      ▼
                                   Memorystore Redis (private IP)        Cloud NAT (static egress IP)
                                   GCS photos bucket (private, S3 API)   └─► Timescale Cloud EU (Postgres + PostGIS + TimescaleDB)
                                   Secret Manager, Artifact Registry     └─► Żabka API (when available)
```

Everything runs in **GCP `europe-central2` (Warsaw)**. The only hosted service outside GCP is the database (see below).

| Component                 | Resource                                                    | Notes                                                                                      |
| ------------------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| read-api, write-api       | `google_cloud_run_v2_service` (`modules/cloud_run_service`) | Same image, `args = ["read-api"]` / `["write-api"]`. Own service accounts, min/max scaling |
| worker                    | `google_cloud_run_v2_service`, `cpu_idle = false`, internal | Health endpoint from `infra/docker/worker-entry.mjs`                                       |
| migrations                | `google_cloud_run_v2_job` `bm-<env>-migrate`                | `args = ["migrate"]`, run before each rollout                                              |
| Redis                     | `google_redis_instance` (`modules/redis`)                   | `noeviction` (Redis Streams = event bus); prod: `STANDARD_HA` + RDB                        |
| Photos                    | GCS bucket `<prefix>-photos`                                | Uniform access, public access prevented, lifecycle deletes, no soft delete (GDPR)          |
| Map tiles                 | GCS bucket `<prefix>-tiles`                                 | Public read, CORS for Range requests, old builds expire                                    |
| Secrets                   | Secret Manager (`modules/secrets`)                          | Replicas pinned to `europe-central2`, per-service accessor bindings                        |
| Images                    | Artifact Registry `bottlemap` (`modules/artifact_registry`) | Keeps the 20 newest versions, deletes untagged after 14 days                               |
| Network                   | VPC, subnet, Cloud Router + NAT with a static IP            | Cloud Run uses Direct VPC egress (`ALL_TRAFFIC`)                                           |
| DNS / CDN / WAF / routing | `modules/cloudflare_edge`                                   | Cloudflare provider v4                                                                     |

## Layout

```
infra/
  docker/                    entrypoints copied into the images (api-entrypoint.sh, worker-entry.mjs)
  terraform/
    modules/
      platform/              one complete environment; composes the modules below
      network/  redis/  storage/  secrets/  artifact_registry/  cloud_run_service/
      cloudflare_edge/       DNS, Worker router (router.js), cache rules, rate limits
    envs/
      staging/               small, scale-to-zero APIs, fake Żabka adapter
      prod/                  warm instances, HA Redis
apps/api/Dockerfile          API image (read-api | write-api | migrate | all)
apps/worker/Dockerfile       worker image
.dockerignore                build context for both images (built from the repo root)
```

## Database: Timescale Cloud EU (design risk)

The design needs PostgreSQL with **PostGIS and TimescaleDB** in the same cluster (D4: `status_events` and
`telemetry_samples` hypertables, continuous aggregates, retention policies). **Cloud SQL for PostgreSQL does not
offer the TimescaleDB extension**, and AlloyDB does not either. We therefore use **Timescale Cloud in an EU
region** (AWS `eu-central-1` Frankfurt is the closest one to Warsaw today; check the current Timescale region
list), with the PostGIS extension enabled.

- Terraform does not create the database. The connection string goes into the `DATABASE_URL` secret, either
  - out of band (recommended, keeps the password out of Terraform state):
    `printf '%s' 'postgres://…?sslmode=require' | gcloud secrets versions add bm-<env>-database-url --data-file=-`
  - or through the sensitive variable `database_url` (`TF_VAR_database_url`).
- Allow-list the static egress IP (`terraform output -json platform | jq -r .egress_ip`) in Timescale Cloud.
- Sign the Timescale DPA and record the sub-processor and the data location in `docs/compliance/dpia-draft.md`.
- Latency: Warsaw → Frankfurt adds roughly 15–20 ms per round trip. This is acceptable because the read path is
  served from Cloudflare and Redis (D10) and only writes and the worker talk to Postgres.
- Fallback if Timescale Cloud is ruled out: Cloud SQL (PostGIS) with native partitioning and rollup tables
  instead of hypertables (design "Risks"), or self-managed Postgres on GCE.

## Cloudflare: routing, cache and rate limits

**Routing decision.** `api.<domain>` is an originless proxied record (`AAAA 100::`) handled by the Worker
`bm-<env>-router` (`modules/cloudflare_edge/router.js`):

- `GET`, `HEAD`, `OPTIONS` → read-api, everything else → write-api (the CQRS split from D3). Both are reached over
  their public `*.run.app` URLs.
- `tiles.<domain>` → the public tiles bucket on `storage.googleapis.com`, with Range requests passed through.

We chose a Worker over a Google external HTTPS load balancer with serverless NEGs because it is one small script,
costs nothing extra at this scale, needs no certificates on GCP and keeps all edge logic in one place. If we
later need Cloud Armor or private ingress, replace the Worker with a GCLB (URL map with a method-based route
rule) and point the DNS records at it; the cache rules below then apply unchanged.

**Cache.**

| Traffic                         | Behaviour                                                                                 |
| ------------------------------- | ----------------------------------------------------------------------------------------- |
| `tiles.<domain>/*`              | Edge TTL 7 days, browser TTL 1 day (tile builds use new object names, so no purge needed) |
| `GET /v1/status-feed*`          | Cached, **origin `Cache-Control` respected** (15–30 s, `STATUS_FEED_TTL_S`), ETag → 304   |
| other `GET` on the API          | Not cached at the edge (per-user data, SSE streams)                                       |
| any non-`GET`/`HEAD` on the API | Cache bypassed                                                                            |

The zone Cache Rules (`cloudflare_ruleset.cache`) express this policy. Because the Worker fetches cross-zone
origins (`run.app`, `storage.googleapis.com`), it also sets the equivalent `cf` cache options on its
subrequests (`cacheEverything` for the feed and tiles, `cacheTtl: -1` for the rest).

Trade-off: a cached status feed is served without reaching the origin's API-key check. This is the intended
read model (D10/D11); per-key quotas only count cache misses.

**Rate limiting.** Two WAF rate-limiting rules per client IP: 20 report submissions per minute
(`POST /v1/reports`, 10-minute block) and 600 API requests per minute. Blocked requests get `429` with an
`application/problem+json` body. Per-key, per-tier limits (`RateLimit-*` headers) are enforced by the API with
Redis token buckets; per-header rate limiting at Cloudflare needs an Enterprise plan. A 60-second period needs
the **Pro plan or higher**.

**Hostnames.** Staging uses `api-staging.bottlemap.pl` and `tiles-staging.bottlemap.pl`, not
`api.staging.…`: Universal SSL only covers first-level subdomains.

**Origin protection (open item).** read-api and write-api must accept public ingress because the Worker calls
`run.app`. The Worker adds `x-bottlemap-edge: <secret>`, and the same value is in the `EDGE_SHARED_SECRET`
secret given to both APIs, but **the API does not check it yet**. Until it does, the `run.app` URLs bypass the
WAF rules (not the API's own key checks and rate limits).

## Containers

- `apps/api/Dockerfile`: multi-stage pnpm build (`pnpm install --frozen-lockfile --filter "@bottlemap/api..."`,
  builds `@bottlemap/contracts` and `@bottlemap/domain`, type-checks the API). The process is chosen by the CMD
  argument: `read-api` (default), `write-api`, `migrate` or `all`.
- `apps/worker/Dockerfile`: same pattern for `@bottlemap/worker...`; starts `infra/docker/worker-entry.mjs`,
  which serves `/healthz` on `$PORT` (Cloud Run requires a listener) and imports the worker.
- Both run TypeScript through `tsx` because `apps/api` has no emit step yet, so the runtime image keeps dev
  dependencies. Adding a JS build for the API would shrink the images and speed up cold starts.
- Build from the repo root, e.g.
  `docker build -f apps/api/Dockerfile -t europe-central2-docker.pkg.dev/<project>/bottlemap/api:<sha> .`
  (these Dockerfiles have not been built yet).

## PWA hosting (apps/app)

The installable web app is a static build on **Cloudflare Pages** (`modules/app_hosting`), at
`app.bottlemap.pl` (prod) and `app-staging.bottlemap.pl` (staging). The same module creates the
**Turnstile** widget for report submission; its secret is stored in Secret Manager as
`TURNSTILE_SECRET_KEY` (write-api) and its site key is an output for the build.

Deploy from CI after `pnpm --filter @bottlemap/app build` (with `VITE_API_BASE_URL`,
`VITE_TURNSTILE_SITE_KEY`, `VITE_VAPID_PUBLIC_KEY`, `VITE_MAP_STYLE_URL` set):

```sh
npx wrangler pages deploy apps/app/dist --project-name bottlemap-app-prod --branch main
```

Session cookies (`bm_session`, `bm_csrf`) use `COOKIE_DOMAIN=.bottlemap.pl` so the app can read the
CSRF cookie set by the API. Staging shares the parent domain, so a browser signed in to both
environments overwrites one session with the other — use separate browser profiles for testing.

Web Push: generate the VAPID pair once (`npx web-push generate-vapid-keys`), put the public key in
`vapid_public_key` (tfvars) and the private key in Secret Manager as `VAPID_PRIVATE_KEY` (worker).

## Secrets

| Secret (`bm-<env>-…`)                                                                            | Source                        | Used by                      |
| ------------------------------------------------------------------------------------------------ | ----------------------------- | ---------------------------- |
| `DATABASE_URL`                                                                                   | out of band or `database_url` | read, write, worker, migrate |
| `REDIS_URL`                                                                                      | Terraform (Memorystore AUTH)  | read, write, worker          |
| `SESSION_SECRET`                                                                                 | Terraform (`random_password`) | read, write, worker          |
| `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`                                                       | Terraform (GCS HMAC key)      | write, worker                |
| `EDGE_SHARED_SECRET`                                                                             | Terraform (`random_password`) | read, write                  |
| `extra_secret_names` (prod: `SENTRY_DSN`; later `ZABKA_CLIENT_SECRET`, `PARTNER_WEBHOOK_SECRET`) | out of band                   | all                          |

Terraform-generated values are stored in state: the state bucket must be private, versioned and in the EU.
Every secret referenced by a service needs at least one version before that service can deploy.

## Bootstrap (per environment, first time)

1. Create the GCP project and a private, versioned state bucket `bottlemap-tfstate` in `europe-central2`.
2. Create a Cloudflare API token with Zone DNS, Cache Rules, WAF and Workers Routes edit rights and Account
   Workers Scripts edit, and export it as `TF_VAR_cloudflare_api_token`.
3. `cd infra/terraform/envs/<env> && cp terraform.tfvars.example terraform.tfvars` and fill it in.
4. Apply the foundation first: `terraform apply -target=module.platform.module.registry -target=module.platform.module.secrets -target=module.platform.module.network -target=module.platform.module.redis -target=module.platform.module.storage`.
5. Add the out-of-band secret versions (`DATABASE_URL`, extra secrets) and allow-list the egress IP in Timescale Cloud.
6. Build and push both images with tag `<sha>`, then `terraform apply -var image_tag=<sha>`.
7. `gcloud run jobs execute bm-<env>-migrate --region europe-central2 --wait`.

Routine deploys: push images, run the migrate job, then `terraform apply -var image_tag=<sha>`.

## Checks

`terraform` is not installed on the development machines yet. Before the first apply run:

```
cd infra/terraform/envs/staging
terraform fmt -check -recursive ../../
terraform init -backend=false
terraform validate
```

## Open items

- Origin check of `x-bottlemap-edge` in the API (see above).
- Redis TLS: prod keeps `transit_encryption_mode = DISABLED` because the API's Redis client cannot load the
  Memorystore CA yet; traffic stays on the private VPC.
- Web hosting for `apps/web` (static build): Cloudflare Pages or a third bucket. Not provisioned here.
- Basemap size: Cloudflare caches objects up to 512 MB on non-Enterprise plans. Split the Poland basemap PMTiles
  if it is larger.
- GCP Warsaw vs AWS Frankfurt is still an open question in the design; this code assumes GCP.
- Observability backends (OTLP collector, Sentry project) are configured through env vars/secrets only.
