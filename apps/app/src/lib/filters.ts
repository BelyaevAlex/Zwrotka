import type { StoreSummary } from "@bottlemap/contracts";
import { machineStatuses, type FeedIndex, type StyleExpression } from "./statusFeed";

/** Filter keys as accepted by the API `filters` query parameter. */
export type FilterKey = "works_now" | "can" | "glass" | "open_24h";

export const FILTERS: { key: FilterKey; label: string; icon: "check" | "can" | "glass" | "clock" }[] = [
  { key: "works_now", label: "Działa teraz", icon: "check" },
  { key: "can", label: "Puszki", icon: "can" },
  { key: "glass", label: "Szkło", icon: "glass" },
  { key: "open_24h", label: "24h", icon: "clock" },
];

export function filterLabel(key: FilterKey | null): string {
  return FILTERS.find((f) => f.key === key)?.label ?? "Brak";
}

export function toggleFilter(active: readonly FilterKey[], key: FilterKey): FilterKey[] {
  return active.includes(key) ? active.filter((k) => k !== key) : [...active, key];
}

/** Serialises filters for the API (`works_now,can`), in a stable order; undefined when empty. */
export function filtersParam(active: readonly FilterKey[]): string | undefined {
  const ordered = FILTERS.map((f) => f.key).filter((k) => active.includes(k));
  return ordered.length ? ordered.join(",") : undefined;
}

/**
 * Client-side filter predicate (filters combine with AND, spec store-map "Map filters").
 * "Działa teraz" = store open and a machine currently WORKING (feed status wins over list status).
 */
export function matchesFilters(store: StoreSummary, active: readonly FilterKey[], feed: FeedIndex): boolean {
  return active.every((key) => {
    switch (key) {
      case "works_now":
        return store.open && machineStatuses(store, feed).includes("WORKING");
      case "can":
        return store.machines.some((m) => m.accepts.includes("CAN"));
      case "glass":
        return store.machines.some((m) => m.accepts.includes("GLASS"));
      case "open_24h":
        return store.open24h;
    }
  });
}

/** Extra, client-side filters that the map can express with tile properties. */
export interface MapExtraFilters {
  /** Only stores whose machines accept PET. */
  pet?: boolean;
  /** Machines with a queue in the feed (hidden by "Bez kolejki"). */
  queueIds?: readonly string[];
  /** Chains switched off (tile property `chain`, when the tiles carry it). */
  hiddenChains?: readonly string[];
  /** Stores known (from the list) to be hidden by a client-side rule. */
  hiddenStoreIds?: readonly string[];
}

/**
 * MapLibre filter for the store vector-tile layer. Tile features carry `machineId`,
 * `accepts` (comma-separated, e.g. "PET,CAN") and `open24h` (and `chain` where available).
 * Opening hours are not in the tiles, so on the map "Działa teraz" filters by status only;
 * the list applies the full rule.
 */
export function mapFilterExpression(
  active: readonly FilterKey[],
  workingIds: readonly string[],
  extra: MapExtraFilters = {},
): StyleExpression | undefined {
  const parts: unknown[] = active.map((key) => {
    switch (key) {
      case "works_now":
        return ["in", ["get", "machineId"], ["literal", [...workingIds]]];
      case "can":
        return ["in", "CAN", ["get", "accepts"]];
      case "glass":
        return ["in", "GLASS", ["get", "accepts"]];
      case "open_24h":
        return ["==", ["get", "open24h"], true];
    }
  });
  if (extra.pet) parts.push(["in", "PET", ["get", "accepts"]]);
  if (extra.queueIds?.length) {
    parts.push(["!", ["in", ["coalesce", ["get", "machineId"], ""], ["literal", [...extra.queueIds]]]]);
  }
  if (extra.hiddenChains?.length) {
    parts.push(["!", ["in", ["coalesce", ["get", "chain"], ""], ["literal", [...extra.hiddenChains]]]]);
  }
  if (extra.hiddenStoreIds?.length) {
    parts.push(["!", ["in", ["to-string", ["get", "storeId"]], ["literal", [...extra.hiddenStoreIds]]]]);
  }
  if (parts.length === 0) return undefined;
  return ["all", ...parts];
}
