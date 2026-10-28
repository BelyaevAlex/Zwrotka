/* global __ENV */
/**
 * k6 load test for the map read path (task 6.4). Run against the CDN edge, not the origin:
 *
 *   k6 run -e BASE_URL=https://api.bottlemap.pl -e TOKEN=<session or empty> -e API_KEY=<key> \
 *     apps/api/scripts/load-test.k6.js
 *
 * Mix mirrors the app: every map viewer polls the status feed (30–60 s) and loads store tiles;
 * a smaller share opens the nearest list and machine details. Thresholds encode the target
 * p95 < 200 ms at the edge (spec: store-map "Map viewport load"). Cache rules: cloudflare-cache-rules.md.
 */
import http from "k6/http";
import { check, sleep } from "k6";

const BASE_URL = __ENV.BASE_URL || "http://localhost:3000";
const headers = {
  ...(__ENV.TOKEN ? { Authorization: `Bearer ${__ENV.TOKEN}` } : {}),
  ...(__ENV.API_KEY ? { "X-Api-Key": __ENV.API_KEY } : {}),
  "Accept-Encoding": "gzip",
};

export const options = {
  scenarios: {
    map_viewers: {
      executor: "ramping-vus",
      startVUs: 0,
      stages: [
        { duration: "2m", target: 2000 },
        { duration: "10m", target: 20000 },
        { duration: "2m", target: 0 },
      ],
    },
  },
  thresholds: {
    "http_req_duration{kind:feed}": ["p(95)<200"],
    "http_req_duration{kind:tile}": ["p(95)<200"],
    "http_req_duration{kind:nearby}": ["p(95)<300"],
    http_req_failed: ["rate<0.01"],
  },
};

// Łódź and Warsaw centres; tiles at z14 around them.
const CITIES = [
  { lat: 51.7592, lng: 19.456 },
  { lat: 52.2297, lng: 21.0122 },
];

function tileFor(lat, lng, z) {
  const n = 2 ** z;
  const x = Math.floor(((lng + 180) / 360) * n);
  const r = (lat * Math.PI) / 180;
  const y = Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n);
  return [z, x, y];
}

export default function () {
  const city = CITIES[Math.floor(Math.random() * CITIES.length)];
  const lat = city.lat + (Math.random() - 0.5) * 0.05;
  const lng = city.lng + (Math.random() - 0.5) * 0.08;

  const [z, x, y] = tileFor(lat, lng, 14);
  for (const [dx, dy] of [
    [0, 0],
    [1, 0],
    [0, 1],
    [1, 1],
  ]) {
    const res = http.get(`${BASE_URL}/tiles/stores/${z}/${x + dx}/${y + dy}.mvt`, { tags: { kind: "tile" } });
    check(res, { "tile 200/304": (r) => r.status === 200 || r.status === 304 });
  }

  let etag;
  for (let i = 0; i < 3; i++) {
    const res = http.get(`${BASE_URL}/v1/status-feed`, {
      headers: etag ? { ...headers, "If-None-Match": etag } : headers,
      tags: { kind: "feed" },
    });
    check(res, { "feed 200/304": (r) => r.status === 200 || r.status === 304 });
    etag = res.headers.Etag || res.headers.ETag || etag;
    if (Math.random() < 0.2) {
      const near = http.get(`${BASE_URL}/v1/stores/nearby?lat=${lat}&lng=${lng}&limit=10`, {
        headers,
        tags: { kind: "nearby" },
      });
      check(near, { "nearby 200": (r) => r.status === 200 });
    }
    sleep(30 + Math.random() * 30);
  }
}
