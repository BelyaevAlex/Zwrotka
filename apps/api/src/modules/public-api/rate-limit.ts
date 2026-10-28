import type { Redis } from "ioredis";

export type Tier = "free" | "partner";

/** Per-key token buckets: `capacity` requests per minute, refilled continuously. */
export const TIERS: Record<Tier, { perMinute: number }> = {
  free: { perMinute: 60 },
  partner: { perMinute: 1200 },
};

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  /** Seconds until the bucket is full again. */
  resetS: number;
  /** Seconds until the next request would be allowed (0 when allowed). */
  retryAfterS: number;
}

// Atomic token bucket. KEYS[1] = bucket; ARGV = capacity, refill per ms, now ms, cost.
const TOKEN_BUCKET = `
local capacity = tonumber(ARGV[1])
local rate = tonumber(ARGV[2])
local now = tonumber(ARGV[3])
local cost = tonumber(ARGV[4])
local state = redis.call('HMGET', KEYS[1], 'tokens', 'ts')
local tokens = tonumber(state[1])
local ts = tonumber(state[2])
if tokens == nil then tokens = capacity end
if ts == nil then ts = now end
local elapsed = now - ts
if elapsed < 0 then elapsed = 0 end
tokens = math.min(capacity, tokens + elapsed * rate)
local allowed = 0
if tokens >= cost then
  tokens = tokens - cost
  allowed = 1
end
redis.call('HSET', KEYS[1], 'tokens', tostring(tokens), 'ts', tostring(now))
redis.call('PEXPIRE', KEYS[1], math.ceil((capacity - tokens) / rate) + 1000)
return {allowed, tostring(tokens)}
`;

export interface RateLimiter {
  take(keyId: string, tier: Tier, now: Date): Promise<RateLimitResult>;
}

export function createRateLimiter(redis: Redis, tiers = TIERS): RateLimiter {
  return {
    async take(keyId, tier, now) {
      const capacity = tiers[tier].perMinute;
      const ratePerMs = capacity / 60_000;
      const [allowed, tokensRaw] = (await redis.eval(
        TOKEN_BUCKET,
        1,
        `ratelimit:key:${keyId}`,
        capacity,
        ratePerMs,
        now.getTime(),
        1,
      )) as [number, string];
      const tokens = Number(tokensRaw);
      return {
        allowed: allowed === 1,
        limit: capacity,
        remaining: Math.max(0, Math.floor(tokens)),
        resetS: Math.ceil((capacity - tokens) / ratePerMs / 1000),
        retryAfterS: allowed === 1 ? 0 : Math.max(1, Math.ceil((1 - tokens) / ratePerMs / 1000)),
      };
    },
  };
}
