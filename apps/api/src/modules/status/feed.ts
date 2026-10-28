import { createHash } from "node:crypto";
import type { StatusFeed, StatusFeedEntry } from "@bottlemap/contracts";
import type { Redis } from "ioredis";
import { STATUS_KEYS, type StatusStore } from "./store";

export interface BuiltFeed {
  body: StatusFeed;
  etag: string;
}

/** ETag over the entries only, so an unchanged feed revalidates with 304 even though generatedAt moves. */
export function feedEtag(entries: StatusFeedEntry[]): string {
  return `"${createHash("sha1").update(JSON.stringify(entries)).digest("base64url").slice(0, 22)}"`;
}

export function feedCacheControl(ttlS: number): string {
  return `public, max-age=${ttlS}, s-maxage=${ttlS}, stale-while-revalidate=${ttlS * 3}`;
}

/** Seconds a built full feed is shared between requests on the origin (CDN TTL covers the rest). */
const ORIGIN_CACHE_S = 5;

/**
 * Builds the compact status feed (design D10). The full feed is memoised in Redis for a few seconds
 * so a burst of CDN misses across read-api instances builds it once.
 */
export async function buildFeed(
  redis: Redis,
  store: StatusStore,
  now: Date,
  machineIds?: string[],
): Promise<BuiltFeed> {
  if (!machineIds) {
    const cached = await redis.get(STATUS_KEYS.feedCache);
    if (cached) return JSON.parse(cached) as BuiltFeed;
  }
  const entries = await store.feedEntries(machineIds);
  const feed: BuiltFeed = { body: { generatedAt: now.toISOString(), entries }, etag: feedEtag(entries) };
  if (!machineIds) await redis.set(STATUS_KEYS.feedCache, JSON.stringify(feed), "EX", ORIGIN_CACHE_S);
  return feed;
}
