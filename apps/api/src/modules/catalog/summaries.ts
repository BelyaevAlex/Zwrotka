import type { MachineStatus, StoreDetail, StoreSummary } from "@bottlemap/contracts";
import {
  chainKey,
  distanceM,
  isOpenAt,
  walkMinutes,
  warsawLocal,
  type LatLng,
  type OpeningHours,
} from "@bottlemap/domain";
import type { CachedStore } from "./types";

export type StoreFilter = "works_now" | "can" | "glass" | "open_24h";

export function parseFilters(value: string | undefined): StoreFilter[] {
  return value ? ([...new Set(value.split(","))] as StoreFilter[]) : [];
}

const hhmm = (minutes: number) => {
  const m = ((minutes % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
};

/** Local closing time ("HH:MM") of the interval that is open now, or null when closed / 24 h. */
export function openUntil(hours: OpeningHours, open24h: boolean, now: Date): string | null {
  if (open24h) return null;
  const { weekday, minuteOfDay } = warsawLocal(now);
  const today = hours[weekday]!.find((i) => minuteOfDay >= i.open && minuteOfDay < i.close);
  if (today) return hhmm(today.close);
  const prev = hours[(weekday + 6) % 7]!.find((i) => i.close > 1440 && minuteOfDay + 1440 < i.close);
  return prev ? hhmm(prev.close) : null;
}

/** Placeholder for machines without a computed status yet ("brak danych"). */
export function unknownStatus(machineId: string, now: Date): MachineStatus {
  return {
    machineId,
    status: "UNKNOWN",
    confidence: 0,
    queue: false,
    sources: [],
    computedAt: now.toISOString(),
  };
}

export interface SummaryOptions {
  now: Date;
  statuses: Map<string, MachineStatus>;
  /** Applied to every machine status (redistribution policy, A6). */
  shape?: (status: MachineStatus) => MachineStatus;
  origin?: LatLng;
  /** Pre-computed distance (e.g. from Redis GEO); otherwise computed from `origin`. */
  distanceM?: number;
}

export function toSummary(store: CachedStore, opts: SummaryOptions): StoreSummary {
  const { now, statuses } = opts;
  const shape = opts.shape ?? ((s) => s);
  const dist = opts.distanceM ?? (opts.origin ? distanceM(opts.origin, store.location) : undefined);
  return {
    id: store.id,
    name: store.name,
    address: `${store.address}, ${store.city}`,
    chain: store.chain ?? null,
    chainKey: chainKey(store.chain),
    district: store.district,
    location: store.location,
    // Unknown hours (e.g. OSM machines without opening_hours): shown as open, no closing time.
    open: store.hoursKnown === false || isOpenAt(store.openingHours, now),
    open24h: store.open24h,
    openUntil: store.hoursKnown === false ? null : openUntil(store.openingHours, store.open24h, now),
    ...(dist !== undefined ? { distanceM: Math.round(dist), walkMin: walkMinutes(dist) } : {}),
    machines: store.machines.map((m) => ({
      id: m.id,
      accepts: m.accepts,
      status: shape(statuses.get(m.id) ?? unknownStatus(m.id, now)),
    })),
  };
}

export function toDetail(store: CachedStore, opts: SummaryOptions): StoreDetail {
  return { ...toSummary(store, opts), openingHours: store.openingHours };
}

/**
 * Map filters combine with AND (spec: store-map "Map filters"). Machine-level conditions must hold
 * for the same machine; "works_now" also needs the store to be open.
 */
export function matchesFilters(summary: StoreSummary, filters: StoreFilter[]): boolean {
  if (filters.length === 0) return true;
  if (filters.includes("open_24h") && !summary.open24h) return false;
  if (filters.includes("works_now") && !summary.open) return false;
  const machineFilters = filters.filter((f) => f !== "open_24h");
  if (machineFilters.length === 0) return true;
  return summary.machines.some((m) =>
    machineFilters.every((f) =>
      f === "can"
        ? m.accepts.includes("CAN")
        : f === "glass"
          ? m.accepts.includes("GLASS")
          : m.status.status === "WORKING",
    ),
  );
}
