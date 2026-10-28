# BottleMap: Data Protection Impact Assessment (draft)

| Field         | Value                                                                                     |
| ------------- | ----------------------------------------------------------------------------------------- |
| Status        | **DRAFT v0.1, not reviewed by a lawyer or a DPO**                                         |
| Scope         | BottleMap mobile app, API (`read-api`, `write-api`), worker, public API, developer portal |
| Source        | OpenSpec change `bottlemap-platform-foundation` (design D5, D7, D8, D10, D11, D13; specs) |
| Controller    | BottleMap (legal entity and contact to be filled in)                                      |
| DPO / contact | _TBD_                                                                                     |
| Next review   | Before public launch, and again when the Żabka API documentation arrives (task 14.4)      |

## 1. Why a DPIA

Article 35 GDPR requires a DPIA when processing is likely to result in a high risk. The Polish supervisory
authority (UODO) list of processing operations requiring a DPIA, and the EDPB criteria (WP248), are met on at
least these points:

- **Location data** of users, collected at the moment of reporting and, with consent, for nearby alerts.
- **Systematic monitoring / evaluation**: a per-user trust score (D7) that affects how reports are weighted and
  whether points are confirmed.
- **Innovative use / combination of datasets**: crowdsourced reports combined with partner (Żabka) telemetry,
  and possibly Żappka account linking (A5).
- **Scale**: tens of thousands of concurrent users nationally.

## 2. Description of processing

### 2.1 Purposes

| #   | Purpose                                                                           | Feature / spec            |
| --- | --------------------------------------------------------------------------------- | ------------------------- |
| P1  | Show machines on a map with live status, confidence and 24h history               | store-map, machine-status |
| P2  | Accept status reports and keep them reliable (proximity check, anti-fraud, trust) | status-reporting (D7)     |
| P3  | Points, levels, district rankings and reward redemption                           | rewards (D8)              |
| P4  | Push notifications for favourites and nearby full machines                        | notifications             |
| P5  | Refill prediction (aggregate, per machine, no personal data in the model)         | refill-prediction (D9)    |
| P6  | Public API and webhooks for third parties (machine data only)                     | public-api (D11)          |
| P7  | Security, abuse prevention, debugging (logs, traces, rate limits)                 | D11, D13                  |
| P8  | Optional: Żappka account linking and żappsy crediting (assumption A5)             | rewards                   |
| P9  | Optional: forwarding breakdown reports to Żabka (assumption A7)                   | notifications             |

### 2.2 Data subjects

App users (anonymous device accounts by default), developers / partners using the public API, and
incidentally people visible in uploaded photos (bystanders, store staff).

### 2.3 Data inventory and retention

| Data                           | Where (table / store)                                             | Purpose      | Retention                                                                                                                                               |
| ------------------------------ | ----------------------------------------------------------------- | ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Device id (install id)         | `users.device_id`                                                 | P2, P3, P4   | Until account deletion (`DELETE /v1/me`)                                                                                                                |
| Display name, district         | `users.display_name`, `users.district`                            | P3 ranking   | Until account deletion; district is user-chosen, not derived from GPS                                                                                   |
| Session tokens                 | Signed tokens (HS256), not stored server-side                     | auth         | Token lifetime                                                                                                                                          |
| **Raw report location**        | `reports.location_raw` (+ GPS accuracy)                           | P2 proximity | **Only until the report is validated** (minutes), then set to `NULL` (spec: location data minimisation)                                                 |
| Coarse report location         | `reports.location_coarse` (~100 m grid)                           | P2, P5       | With the report (see reports row)                                                                                                                       |
| Last known location (opt-in)   | `user_locations` (coarsened, upsert = one row per user)           | P4 nearby    | Overwritten on each update; deleted when permission is revoked or on account deletion                                                                   |
| Status reports                 | `reports` (machine, state, time, trust weight, comment)           | P1, P2, P3   | Proposal: 24 months, then anonymised (user id removed); `status_events` hypertable 90 days                                                              |
| Free-text comment              | `reports.comment`                                                 | P1, P2       | With the report; moderated; may contain personal data typed by the user                                                                                 |
| **Photos**                     | GCS bucket `<prefix>-photos` (EU), key in `reports.photo_key`     | P1, P2       | EXIF stripped before storage; unattached uploads deleted after 2 days; hard cap 180 days (prod) / 30 days (staging) by bucket lifecycle; no soft delete |
| Trust score                    | `user_trust` (Beta α, β)                                          | P2           | Until account deletion                                                                                                                                  |
| Points ledger, redemptions     | `points_ledger`, `redemptions`, `reward_coupons`                  | P3, P8       | Ledger is append-only; on deletion the user link is removed (see §5); coupon codes until expiry + accounting period                                     |
| Favourites, notification prefs | `favourites`, `notification_prefs`                                | P4           | Until changed or account deletion                                                                                                                       |
| Push tokens                    | `push_tokens` (Expo push token, platform)                         | P4           | Until the token is invalidated by Expo/APNs/FCM, logout, or account deletion                                                                            |
| Notification log               | `notifications_sent`                                              | P4 debounce  | Proposal: 30 days                                                                                                                                       |
| Żappka link                    | `users.zappka_linked` (+ tokens held by the adapter, A5)          | P8           | Until unlinked or account deletion; token storage TBD with Żabka                                                                                        |
| Developer account, API keys    | `api_keys` (hash + prefix only), `webhooks`, `webhook_deliveries` | P6           | Keys until revoked; deliveries proposal 30 days                                                                                                         |
| IP address, user agent         | Cloudflare logs, Cloud Run request logs, Redis rate-limit buckets | P7           | Cloud Logging default 30 days; Redis buckets seconds–minutes; Cloudflare per plan                                                                       |
| Traces, errors                 | OpenTelemetry backend, Sentry                                     | P7           | Sentry: scrub PII, 30–90 days per plan; no request bodies or coordinates in spans                                                                       |

Machine and store data (catalog, telemetry, status, predictions) are not personal data.

### 2.4 Data flows

1. App → Cloudflare → `write-api`: report with raw GPS + accuracy, optional photo uploaded straight to the
   photos bucket with a presigned URL.
2. `write-api` checks proximity (≤ 75 m, accuracy < 50 m), cooldowns and speed, stores the report and an outbox
   event in Postgres (Timescale Cloud EU).
3. `worker`: validates and fuses status, coarsens / clears raw location, strips EXIF, moderates the photo,
   updates trust and points, sends pushes via Expo (→ APNs / FCM).
4. `read-api` and the CDN serve aggregated machine status. No user identifiers are in the public status feed
   or in the public API.
5. Optional: `ingest` adapter exchanges data with Żabka (A3 telemetry inbound; A5 Żappka; A7 breakdowns
   outbound, machine-level only).

## 3. Legal bases (Art. 6 GDPR)

| Processing                                              | Proposed legal basis                                                                          |
| ------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Account, reports, points, rewards (P2, P3)              | 6(1)(b) contract (app terms of service)                                                       |
| Raw location at reporting time (P2)                     | 6(1)(b) — needed to perform the report; device permission requested at use                    |
| Background / last-known location for nearby alerts (P4) | 6(1)(a) consent (in-app toggle + OS permission); withdrawable at any time                     |
| Push notifications (P4)                                 | 6(1)(a) consent (OS permission + per-type preferences)                                        |
| Trust score, anti-fraud, rate limiting, logs (P2, P7)   | 6(1)(f) legitimate interest (reliable data, preventing reward fraud); LIA to be written       |
| Photos and comments (P1, P2)                            | 6(1)(b), with a clear notice not to photograph people                                         |
| Żappka linking (P8)                                     | 6(1)(a) or (b) depending on the partnership model — **open**                                  |
| Forwarding breakdowns to Żabka (P9)                     | Machine-level data only (no personal data); if a user id were ever included: 6(1)(f) + notice |
| Developer accounts (P6)                                 | 6(1)(b) contract (API terms)                                                                  |

Art. 22: the trust score affects points confirmation but not legal or similarly significant effects; points
stay pending rather than being refused, and the user can contact support. Re-assess if rewards gain material
monetary value.

ePrivacy (Polish Telecommunications Law / PKE): storing the device id and push token on the device relies on
the "strictly necessary" exemption for the service requested; any analytics SDK would need consent.

## 4. Data subject rights

| Right                                   | How                                                                                                                                                                                                                           |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Access / portability (15, 20)           | `GET /v1/me/export` — machine-readable JSON of profile, reports (coarse location), points ledger, redemptions, favourites, preferences, push tokens (masked), Żappka link status. Photo files included as time-limited links. |
| Erasure (17)                            | `DELETE /v1/me` — see §5. Available in the app (Konto → Usuń konto).                                                                                                                                                          |
| Rectification (16)                      | `PATCH /v1/me` (display name, district, settings)                                                                                                                                                                             |
| Objection / withdraw consent (21, 7(3)) | Toggles for location and notifications; anonymous reporting (`anonymous_reports`) hides attribution in public views                                                                                                           |
| Restriction (18)                        | Manual, via support                                                                                                                                                                                                           |

Endpoints are defined in `packages/contracts/openapi.yaml` (`exportMe`, `deleteMe`) and implemented under
task 14.3 (backend part, tracked separately).

## 5. Account deletion: intended behaviour

1. `users` row: `deleted_at` set, `device_id`, `display_name`, `district` cleared; hard delete after the
   backup window.
2. Cascade delete: `push_tokens`, `user_locations`, `favourites`, `notification_prefs`, `notifications_sent`,
   `user_trust`, API keys and webhooks owned by the user.
3. Reports: user link removed (reports stay as anonymous evidence for machine status), `comment` cleared,
   photos deleted from the bucket (no soft delete is configured, so deletion is immediate).
4. Points ledger: append-only, so entries are re-linked to a tombstone / anonymised id instead of being
   deleted; district rankings recomputed.
5. Żappka: unlink at Żabka through the adapter (A5) — requires a Żabka-side API.
6. Backups: Timescale Cloud point-in-time backups expire per their retention (to be documented, ideally ≤ 30
   days); deleted data is not restored into production.

## 6. Necessity and proportionality

- Location is used at reporting time only for the 75 m proximity check; raw coordinates are discarded after
  validation and the rest is coarsened to ~100 m (D13).
- No account is required: identity is an anonymous device account; display name is optional.
- Public views and the public API expose machine-level data only. Anonymous reporting hides attribution.
- The prediction model uses aggregate machine transitions, not user histories.
- Data is hosted in the EU (GCP europe-central2, Timescale Cloud EU region, Cloudflare EU-processing where
  available).

## 7. Risks and mitigations

Likelihood (L) and severity (S): 1 = low, 3 = high. Residual risk after mitigation.

| #   | Risk                                                                  | L   | S   | Mitigations                                                                                                                                             | Residual   |
| --- | --------------------------------------------------------------------- | --- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| R1  | Reports reveal a user's movement pattern (home, routine)              | 2   | 3   | Raw GPS cleared after validation; ~100 m coarsening; reports not public per user; anonymous mode; retention + anonymisation after 24 months             | Medium-low |
| R2  | Photo EXIF leaks precise location / device                            | 2   | 3   | EXIF stripped server-side before the file is visible; private bucket, uniform access, presigned URLs only                                               | Low        |
| R3  | Photos show faces / licence plates / store staff                      | 2   | 2   | Upload notice; asynchronous moderation before display; rejected photos deleted; blur pipeline as v2 option                                              | Medium-low |
| R4  | Free-text comments contain personal data or abuse                     | 2   | 2   | Length limit; moderation; reportable; deleted with account                                                                                              | Low        |
| R5  | Trust score unfairly penalises honest users (profiling)               | 2   | 2   | Beta prior, slow updates, low-trust users still counted; points pending not refused; human review on complaint                                          | Low        |
| R6  | GPS spoofing / reward farming (integrity, not privacy)                | 3   | 2   | D7: proximity + accuracy check, cooldown 10 min, 20 reports/day, impossible-speed check, corroboration before points; App Attest / Play Integrity in v2 | Medium     |
| R7  | Location-based alerts require continuous location                     | 2   | 2   | Opt-in; "while using" sufficient; coarse last-known location only; 1 km radius; deleted on revoke                                                       | Low        |
| R8  | Push tokens / device ids leaked                                       | 1   | 2   | Secret Manager for credentials, private VPC Redis, TLS everywhere, least-privilege service accounts                                                     | Low        |
| R9  | Partner (Żabka) receives personal data beyond need (A5, A7)           | 2   | 3   | A7 payload is machine-level only; A5 linking limited to what the agreement defines; data-sharing agreement / joint-controller analysis                  | Open       |
| R10 | Third parties re-identify users through the public API                | 1   | 2   | Public API returns machine data only; per-field redistribution control (A6); rate limits                                                                | Low        |
| R11 | Logs/traces contain coordinates, tokens or IPs for too long           | 2   | 2   | No bodies/coordinates in logs; Sentry PII scrubbing; log retention 30 days                                                                              | Low        |
| R12 | Cached CDN responses serve stale or wrong data                        | 2   | 1   | Status feed TTL 15–30 s; no personal data in cached responses                                                                                           | Low        |
| R13 | Deletion not complete (backups, ledger, photos)                       | 2   | 2   | §5 procedure; no bucket soft delete; ledger anonymisation; backup expiry documented                                                                     | Low        |
| R14 | International transfers (Expo push, Sentry, Cloudflare, Apple/Google) | 2   | 2   | EU regions where offered; SCCs / EU-US DPF; minimal payloads (no location in push content)                                                              | Medium-low |

## 8. Processors and recipients

| Processor                   | Role                                                           | Location / transfer                        | Status                                                     |
| --------------------------- | -------------------------------------------------------------- | ------------------------------------------ | ---------------------------------------------------------- |
| Google Cloud (GCP)          | Cloud Run, Memorystore, Cloud Storage, Secret Manager, logging | europe-central2 (Warsaw)                   | DPA (CDPA) — sign                                          |
| Timescale (Timescale Cloud) | Managed Postgres + PostGIS + TimescaleDB                       | EU region (e.g. eu-central-1 Frankfurt)    | DPA — sign                                                 |
| Cloudflare                  | DNS, CDN, WAF, Workers (sees IPs, request metadata)            | Global edge; EU data localisation optional | DPA — sign                                                 |
| Expo (EAS / push)           | Push notification relay, OTA updates                           | US — SCCs / DPF                            | DPA — check                                                |
| Apple (APNs), Google (FCM)  | Push delivery                                                  | US — SCCs / DPF                            | Platform terms                                             |
| Sentry                      | Error tracking (app + server)                                  | EU region (de.sentry.io) preferred         | DPA — sign                                                 |
| OpenTelemetry backend       | Traces / metrics                                               | TBD (prefer GCP Cloud Trace, EU)           | TBD                                                        |
| Żabka                       | Partner: data source (A1–A3); possibly recipient (A5, A7)      | Poland                                     | Role (processor / independent / joint controller) **open** |

## 9. Open items

1. Identify the controller entity and DPO; publish the privacy notice (Polish) in the app and on the website.
2. Confirm retention proposals: reports 24 months then anonymisation, notification log 30 days, webhook
   deliveries 30 days, photos 180 days.
3. Żabka relationship: controller/processor analysis and data-sharing clauses for A5 (Żappka) and A7
   (breakdowns) — see `brand-usage-checklist.md`.
4. Write the legitimate-interest assessment for trust scoring and anti-fraud.
5. Verify the export/deletion implementation (task 14.3 backend) against §4–§5, including photos and ledger.
6. Confirm Timescale Cloud region and backup retention; confirm Cloudflare data localisation needs.
7. Decide on photo blurring (faces/plates) before public photo display.
8. Age: decide minimum age (16 in Poland for consent-based processing) and how the app handles minors.
9. Re-run this DPIA after the Żabka API documentation arrives (task 14.4) and before enabling telemetry,
   Żappka linking or partner forwarding in production.
