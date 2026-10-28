import type { DisplayStatus, StatusFeed, StoreSummary } from "@bottlemap/contracts";

/** Decoded status-feed entry: `[machineId, status, confidencePct, queue, confirmedAtEpochSec | null]`. */
export interface FeedStatus {
  status: DisplayStatus;
  confidencePct: number;
  queue: boolean;
  confirmedAt: string | undefined;
}

export type FeedIndex = ReadonlyMap<string, FeedStatus>;

export function indexFeed(feed: StatusFeed | undefined): FeedIndex {
  const map = new Map<string, FeedStatus>();
  if (!feed) return map;
  for (const [id, status, confidencePct, queue, confirmedAt] of feed.entries) {
    map.set(id, {
      status,
      confidencePct,
      queue: queue === 1,
      confirmedAt: confirmedAt == null ? undefined : new Date(confirmedAt * 1000).toISOString(),
    });
  }
  return map;
}

export interface StoreStatusView {
  machineId: string | undefined;
  status: DisplayStatus;
  confidencePct: number;
  queue: boolean;
}

/**
 * The status shown for a store row: the first machine, with the (fresher) polled feed taking
 * precedence over the status embedded in the list response.
 */
export function storeStatus(store: StoreSummary, feed: FeedIndex): StoreStatusView {
  const machine = store.machines[0];
  if (!machine) return { machineId: undefined, status: "UNKNOWN", confidencePct: 0, queue: false };
  const live = feed.get(machine.id);
  if (live) return { machineId: machine.id, ...live };
  return {
    machineId: machine.id,
    status: machine.status.status,
    confidencePct: Math.round(machine.status.confidence * 100),
    queue: machine.status.queue,
  };
}

/** Current status of every machine in a store, with feed overrides. */
export function machineStatuses(store: StoreSummary, feed: FeedIndex): DisplayStatus[] {
  return store.machines.map((m) => feed.get(m.id)?.status ?? m.status.status);
}

/** Map-style expression value (kept structurally compatible with MapLibre's `Expression`). */
export type StyleExpression = readonly [string, ...unknown[]];

export type StatusColors = Record<DisplayStatus, string>;

/**
 * Builds a `match` expression that colors store points (tile property `machineId`) by the
 * polled status. Machines missing from the feed render as UNKNOWN.
 */
export function statusColorExpression(feed: FeedIndex, colors: StatusColors): StyleExpression | string {
  const groups: Record<DisplayStatus, string[]> = { WORKING: [], FULL: [], BROKEN: [], UNKNOWN: [] };
  for (const [id, s] of feed) groups[s.status].push(id);
  const branches: unknown[] = [];
  for (const status of ["WORKING", "FULL", "BROKEN"] as const) {
    if (groups[status].length > 0) branches.push(groups[status], colors[status]);
  }
  if (branches.length === 0) return colors.UNKNOWN;
  return ["match", ["get", "machineId"], ...branches, colors.UNKNOWN];
}

export function workingMachineIds(feed: FeedIndex): string[] {
  const ids: string[] = [];
  for (const [id, s] of feed) if (s.status === "WORKING") ids.push(id);
  return ids;
}
