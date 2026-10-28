import type { StatusFeed } from "@bottlemap/contracts";
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { config } from "../config";
import { EtagCache } from "../lib/etag";
import { indexFeed, type FeedIndex } from "../lib/statusFeed";
import { getToken } from "./client";

const cache = new EtagCache<StatusFeed>();

async function fetchStatusFeed(): Promise<StatusFeed> {
  const token = await getToken();
  return cache.fetch((url, init) => fetch(url, init), `${config.apiUrl}/v1/status-feed`, {
    Accept: "application/json",
    Authorization: `Bearer ${token}`,
  });
}

/**
 * Polls the CDN-cached status feed (design D10) every ~45 s with `If-None-Match`, so an
 * unchanged feed costs a 304 and no parsing. Returns a machineId → status index.
 */
export function useStatusFeed(enabled = true): { feed: FeedIndex; generatedAt: string | undefined } {
  const query = useQuery({
    queryKey: ["status-feed"],
    queryFn: fetchStatusFeed,
    enabled,
    refetchInterval: config.statusFeedPollMs,
    staleTime: config.statusFeedPollMs / 2,
    // Same object back on 304 → structural sharing keeps referential equality.
  });
  const feed = useMemo(() => indexFeed(query.data), [query.data]);
  return { feed, generatedAt: query.data?.generatedAt };
}
