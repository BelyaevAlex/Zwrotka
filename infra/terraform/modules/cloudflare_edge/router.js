/* global fetch, Headers, Response, URL */
// BottleMap edge router (Cloudflare Worker, ES module syntax).
//
// api host:   GET/HEAD/OPTIONS -> read-api, every other method -> write-api (CQRS split, design D3).
// tiles host: read-only proxy to the public GCS tiles bucket with a long edge TTL.
//
// Bindings (set by Terraform): READ_ORIGIN, WRITE_ORIGIN, API_HOST, TILES_HOST, TILES_BUCKET,
// TILES_EDGE_TTL, TILES_BROWSER_TTL, EDGE_SECRET (secret).

const READ_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

// GET paths whose responses may be stored in the edge cache. TTL comes from the origin's
// Cache-Control (status feed: 15-30 s with ETag). Everything else is passed through uncached.
const CACHEABLE_PREFIXES = ["/v1/status-feed"];

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.hostname === env.TILES_HOST) return tiles(request, url, env);
    if (url.hostname === env.API_HOST) return api(request, url, env);
    return new Response("Not found", { status: 404 });
  },
};

async function api(request, url, env) {
  const isRead = READ_METHODS.has(request.method);
  const upstream = new URL(url.pathname + url.search, isRead ? env.READ_ORIGIN : env.WRITE_ORIGIN);

  const headers = new Headers(request.headers);
  headers.delete("host");
  headers.set("x-forwarded-host", url.hostname);
  headers.set("x-forwarded-proto", "https");
  const clientIp = request.headers.get("cf-connecting-ip");
  if (clientIp) headers.set("x-forwarded-for", clientIp);
  // Lets the origin reject traffic that bypassed Cloudflare (see infra/README.md, "Origin protection").
  if (env.EDGE_SECRET) headers.set("x-bottlemap-edge", env.EDGE_SECRET);

  const cacheable =
    request.method === "GET" && CACHEABLE_PREFIXES.some((prefix) => url.pathname.startsWith(prefix));

  return fetch(upstream, {
    method: request.method,
    headers,
    body: isRead ? undefined : request.body,
    redirect: "manual",
    // cacheEverything without cacheTtl = cache, honouring the origin's Cache-Control/ETag.
    cf: cacheable ? { cacheEverything: true } : { cacheTtl: -1 },
  });
}

async function tiles(request, url, env) {
  if (request.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: {
        "access-control-allow-origin": "*",
        "access-control-allow-methods": "GET, HEAD, OPTIONS",
        "access-control-allow-headers": "range, if-match, if-none-match",
        "access-control-max-age": "86400",
      },
    });
  }
  if (!READ_METHODS.has(request.method)) {
    return new Response("Method not allowed", { status: 405, headers: { allow: "GET, HEAD, OPTIONS" } });
  }

  const upstream = `https://storage.googleapis.com/${env.TILES_BUCKET}${url.pathname}`;
  const headers = new Headers();
  for (const name of ["range", "if-none-match", "if-modified-since"]) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }

  const res = await fetch(upstream, {
    method: request.method,
    headers,
    cf: {
      cacheEverything: true,
      cacheTtlByStatus: { "200-299": Number(env.TILES_EDGE_TTL), 404: 60, "500-599": 0 },
    },
  });

  const out = new Response(res.body, res);
  out.headers.set("access-control-allow-origin", "*");
  out.headers.set("access-control-expose-headers", "content-length, content-range, etag");
  if (res.ok) out.headers.set("cache-control", `public, max-age=${env.TILES_BROWSER_TTL}`);
  return out;
}
