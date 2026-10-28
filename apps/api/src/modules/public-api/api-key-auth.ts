import type { FastifyInstance, FastifyReply } from "fastify";
import type { ModuleContext } from "../../context";
import { ApiError } from "../../http/errors";
import { keyMatches, prefixOf } from "./keys";
import type { RateLimiter, RateLimitResult } from "./rate-limit";
import type { PublicApiRepo } from "./repository";

const invalidKey = () => new ApiError(401, "INVALID_API_KEY", "Invalid or revoked API key");

function rateLimitHeaders(r: RateLimitResult): Record<string, string> {
  return {
    "RateLimit-Limit": String(r.limit),
    "RateLimit-Remaining": String(r.remaining),
    "RateLimit-Reset": String(r.resetS),
  };
}

const setHeaders = (reply: FastifyReply, headers: Record<string, string>) => {
  for (const [k, v] of Object.entries(headers)) reply.header(k, v);
};

/**
 * Validates `X-Api-Key` (sha256 hash, prefix lookup) into `request.apiKey` and applies the
 * per-key token bucket. Requests without the header pass through (bearer or anonymous).
 */
export function registerApiKeyAuth(
  app: FastifyInstance,
  ctx: ModuleContext,
  repo: () => PublicApiRepo,
  limiter: RateLimiter,
): void {
  app.addHook("onRequest", async (request, reply) => {
    const raw = request.headers["x-api-key"];
    if (raw === undefined) return;
    const key = Array.isArray(raw) ? raw[0] : raw;
    const prefix = key ? prefixOf(key) : null;
    if (!key || !prefix) throw invalidKey();
    const row = await repo().findKeyByPrefix(prefix);
    if (!row || row.revokedAt || !keyMatches(key, row.hash)) throw invalidKey();
    request.apiKey = { id: row.id, tier: row.tier };

    const result = await limiter.take(row.id, row.tier, ctx.now());
    const headers = rateLimitHeaders(result);
    if (!result.allowed) {
      throw new ApiError(429, "RATE_LIMITED", "Rate limit exceeded", undefined, {
        ...headers,
        "Retry-After": String(result.retryAfterS),
      });
    }
    setHeaders(reply, headers);
  });
}
