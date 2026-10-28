import type { StatusFeed } from "@bottlemap/contracts";
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { config } from "../config";
import { EtagCache } from "../lib/etag";
import { indexFeed, type FeedIndex } from "../lib/statusFeed";
import { authedFetch } from "./client";

const cache = new EtagCache<StatusFeed>();

/** A feed older than this is shown as possibly outdated (e.g. served from the SW cache offline). */
export const FEED_STALE_AFTER_MS = 3 * 60_000;

async function fetchStatusFeed(): Promise<StatusFeed> {
  return cache.fetch(
    (url, init) => authedFetch(new Request(url, { headers: init.headers })),
    `${config.apiUrl}/v1/status-feed`,
    { Accept: "application/json" },
  );
}

/** Shared by `useStatusFeed` and startup preloading. */
export const statusFeedQuery = { queryKey: ["status-feed"] as const, queryFn: fetchStatusFeed };

export function isFeedStale(generatedAt: string | undefined, now = Date.now()): boolean {
  if (!generatedAt) return false;
  const t = Date.parse(generatedAt);
  return !Number.isNaN(t) && now - t > FEED_STALE_AFTER_MS;
}

/**
 * Polls the CDN-cached status feed (design D10) every ~45 s with `If-None-Match`, so an
 * unchanged feed costs a 304 and no parsing. Returns a machineId → status index.
 */
export function useStatusFeed(enabled = true): {
  feed: FeedIndex;
  generatedAt: string | undefined;
  stale: boolean;
} {
  const query = useQuery({
    ...statusFeedQuery,
    enabled,
    refetchInterval: config.statusFeedPollMs,
    staleTime: config.statusFeedPollMs / 2,
    networkMode: "offlineFirst",
  });
  const feed = useMemo(() => indexFeed(query.data), [query.data]);
  const generatedAt = query.data?.generatedAt;
  return { feed, generatedAt, stale: isFeedStale(generatedAt) };
}
