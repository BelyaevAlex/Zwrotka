# Cloudflare cache rules for the read path (task 6.4)

The origin already sends the right `Cache-Control`; these rules make Cloudflare honour it for API
responses (which it does not cache by default) and keep the cache key small. Apply to the
`api.bottlemap.pl` zone (to be codified in infra-as-code, task 14.2).

| #   | Match                                                                                 | Action                                                                                                                                                                         | Origin headers                                                                                                 |
| --- | ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------- |
| 1   | `starts_with(http.request.uri.path, "/tiles/stores/")`                                | Eligible for cache; edge TTL: respect origin; browser TTL: respect origin; cache key: path only (ignore query string, cookies, `Authorization`)                                | `public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800`, `ETag: "stores-v<version>"`             |
| 2   | `http.request.uri.path eq "/v1/status-feed"`                                          | Eligible for cache; edge TTL: respect origin (15–30 s, `STATUS_FEED_TTL_S`); cache key: path + `tile` query parameter only; serve stale while revalidating; enable gzip/brotli | `public, max-age=20, s-maxage=20, stale-while-revalidate=60`, `ETag` over the entries (304 on `If-None-Match`) |
| 3   | `/v1/stores/{id}`, `/v1/machines/{id}/status`, `/v1/machines/{id}/history`            | Eligible for cache; respect origin; cache key: path + query                                                                                                                    | `public, max-age=10…60`                                                                                        |
| 4   | `/v1/stores/nearby`, `/v1/stores?…`, `/v1/me/*`, `/v1/machines/*/events`, all non-GET | Bypass cache                                                                                                                                                                   | `private` / SSE                                                                                                |

Notes

- Authentication on cached endpoints: the edge serves cached responses without contacting the origin,
  so `requireClient` only applies on cache misses. API-key rate limits for cacheable endpoints are
  enforced with Cloudflare rate-limiting rules on the `X-Api-Key` header (design D11); Redis token
  buckets cover the origin. Do not vary the cache key on `Authorization` / `X-Api-Key`.
- The status feed contains only redistributable fields (status, confidence, queue flag, confirmation
  time — no `fillPct`), so the same cached object can be served to the app and to public clients (A6).
- Tile invalidation: `catalog.*` events bump `tiles:stores:version`, which changes the tile `ETag`.
  Edge copies expire within `s-maxage` (24 h), matching "disappears at the next tile build". For
  immediate removal, purge by prefix `/tiles/stores/` via the Cloudflare API.
- SSE endpoints must have response buffering disabled (`X-Accel-Buffering: no` is sent) and a
  timeout above the 25 s heartbeat.

## Load test

`scripts/load-test.k6.js` ramps to 20k map viewers polling the feed and loading tiles, with the
threshold p95 < 200 ms for feed and tile requests. It must be run against the edge in a staging
zone; it has not been run yet (no edge environment exists).
