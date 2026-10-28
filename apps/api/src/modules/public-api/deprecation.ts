import type { FastifyInstance } from "fastify";

/** A deprecated route, keyed as `"<METHOD> <route pattern>"`, e.g. `"GET /v1/stores/{storeId}"`. */
export interface Deprecation {
  /** ISO date the deprecation was announced. */
  deprecatedAt: string;
  /** ISO date the route is removed; at least 6 months after `deprecatedAt` (spec: public-api "Versioning"). */
  sunset: string;
  /** Optional migration guide. */
  link?: string;
}

/** Routes scheduled for removal. Empty while v1 has no deprecations. */
export const DEPRECATIONS: Record<string, Deprecation> = {};

const SIX_MONTHS_MS = 182 * 24 * 3600 * 1000;

/** Fastify uses `:param`; the map uses OpenAPI-style `{param}`. */
const toOpenApiPath = (url: string) => url.replace(/:([A-Za-z0-9_]+)/g, "{$1}");

export function validateDeprecations(map: Record<string, Deprecation>): void {
  for (const [route, d] of Object.entries(map)) {
    const from = Date.parse(d.deprecatedAt);
    const to = Date.parse(d.sunset);
    if (Number.isNaN(from) || Number.isNaN(to)) throw new Error(`Deprecation for ${route}: invalid date`);
    if (to - from < SIX_MONTHS_MS) {
      throw new Error(`Deprecation for ${route}: sunset must be at least 6 months after deprecation`);
    }
  }
}

/** Adds `Deprecation` (RFC 9745) and `Sunset` (RFC 8594) headers to deprecated routes. */
export function registerDeprecationHeaders(app: FastifyInstance, map: Record<string, Deprecation>): void {
  validateDeprecations(map);
  if (Object.keys(map).length === 0) return;
  app.addHook("onRequest", async (request, reply) => {
    const url = request.routeOptions.url;
    if (!url) return;
    const d = map[`${request.method} ${toOpenApiPath(url)}`];
    if (!d) return;
    reply.header("Deprecation", `@${Math.floor(Date.parse(d.deprecatedAt) / 1000)}`);
    reply.header("Sunset", new Date(d.sunset).toUTCString());
    if (d.link) reply.header("Link", `<${d.link}>; rel="deprecation"`);
  });
}
