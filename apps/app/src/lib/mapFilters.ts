import type { ContainerType, StoreSummary } from "@bottlemap/contracts";
import { useSyncExternalStore } from "react";
import { readDefaultFilter } from "../preferences";
import { CHAINS } from "./chains";
import { matchesFilters, toggleFilter, type FilterKey } from "./filters";
import { machineStatuses, storeStatus, type FeedIndex } from "./statusFeed";
import { chainLabel } from "./storeChain";

/**
 * Map/list filter state shared by /mapa, /filtry and the store/report overlays (Figma
 * "Filtry sieci"). `keys` are the API filters (sent to /v1/stores/nearby); the rest is applied
 * client-side.
 */
export interface MapFilterState {
  keys: FilterKey[];
  /** Only machines that accept PET bottles. */
  pet: boolean;
  /** Store open now (opening hours). */
  openNow: boolean;
  /** No queue reported at the machine. */
  noQueue: boolean;
  /** Chains switched off in "Sieci sklepów"; empty = all chains. */
  hiddenChains: string[];
}

export function initialMapFilters(): MapFilterState {
  const d = readDefaultFilter();
  return { keys: d ? [d] : [], pet: false, openNow: false, noQueue: false, hiddenChains: [] };
}

export const EMPTY_MAP_FILTERS: MapFilterState = {
  keys: [],
  pet: false,
  openNow: false,
  noQueue: false,
  hiddenChains: [],
};

let state: MapFilterState | null = null;
const listeners = new Set<() => void>();

function current(): MapFilterState {
  if (!state) state = initialMapFilters();
  return state;
}

export function getMapFilters(): MapFilterState {
  return current();
}

export function setMapFilters(update: MapFilterState | ((prev: MapFilterState) => MapFilterState)) {
  state = typeof update === "function" ? update(current()) : update;
  for (const l of listeners) l();
}

/** Test helper: forget the state so the next read starts from the default filter again. */
export function resetMapFiltersForTests() {
  state = null;
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

/** The shared filter state (survives navigating between /mapa, /filtry, /store and /report). */
export function useMapFilters(): [MapFilterState, typeof setMapFilters] {
  const s = useSyncExternalStore(subscribe, current, current);
  return [s, setMapFilters];
}

// ---- pure helpers ---------------------------------------------------------------------------

export function toggleKey(s: MapFilterState, key: FilterKey): MapFilterState {
  return { ...s, keys: toggleFilter(s.keys, key) };
}

export function toggleChain(s: MapFilterState, chain: string): MapFilterState {
  const hidden = s.hiddenChains.includes(chain)
    ? s.hiddenChains.filter((c) => c !== chain)
    : [...s.hiddenChains, chain];
  return { ...s, hiddenChains: hidden };
}

/** Packaging cards: PET is client-side, cans and glass are API filters. */
export function packagingSelected(s: MapFilterState, type: ContainerType): boolean {
  if (type === "PET") return s.pet;
  return s.keys.includes(type === "CAN" ? "can" : "glass");
}

export function togglePackaging(s: MapFilterState, type: ContainerType): MapFilterState {
  if (type === "PET") return { ...s, pet: !s.pet };
  return toggleKey(s, type === "CAN" ? "can" : "glass");
}

/** Number of active filters (for the filter button badge). */
export function activeFilterCount(s: MapFilterState): number {
  return (
    s.keys.length + Number(s.pet) + Number(s.openNow) + Number(s.noQueue) + (s.hiddenChains.length ? 1 : 0)
  );
}

export function isDefaultFilters(s: MapFilterState): boolean {
  return activeFilterCount(s) === 0;
}

export function chainVisible(
  s: MapFilterState,
  store: Pick<StoreSummary, "chain"> & { chainKey?: string | null },
): boolean {
  // Machines without a chain are never hidden; known chains compare by their normalised label.
  const label = chainLabel(store);
  return !label || !s.hiddenChains.includes(label);
}

/** Full client-side predicate (API filters re-applied with the fresher feed + local filters). */
export function matchesMapFilters(store: StoreSummary, s: MapFilterState, feed: FeedIndex): boolean {
  if (!matchesFilters(store, s.keys, feed)) return false;
  if (!chainVisible(s, store)) return false;
  if (s.pet && !store.machines.some((m) => m.accepts.includes("PET"))) return false;
  if (s.openNow && !store.open) return false;
  if (s.noQueue) {
    const queue = store.machines.some((m) => feed.get(m.id)?.queue ?? m.status.queue);
    if (queue) return false;
  }
  return true;
}

export function applyMapFilters(stores: readonly StoreSummary[], s: MapFilterState, feed: FeedIndex) {
  return stores.filter((store) => matchesMapFilters(store, s, feed));
}

/** Chains offered in the filter, in Figma order. */
export const FILTER_CHAINS: readonly string[] = CHAINS;

export interface NearbyCounts {
  machines: number;
  chains: number;
  working: number;
}

export function nearbyCounts(stores: readonly StoreSummary[], feed: FeedIndex): NearbyCounts {
  let machines = 0;
  let working = 0;
  const chains = new Set<string>();
  for (const s of stores) {
    const statuses = machineStatuses(s, feed);
    machines += statuses.length;
    working += statuses.filter((st) => st === "WORKING").length;
    const label = chainLabel(s);
    if (label) chains.add(label);
  }
  return { machines, chains: chains.size, working };
}

/** Nearest store (other than `exceptId`) whose status is WORKING. */
export function nearestWorking(
  stores: readonly StoreSummary[],
  feed: FeedIndex,
  exceptId?: string,
): StoreSummary | undefined {
  return [...stores]
    .filter((s) => s.id !== exceptId && storeStatus(s, feed).status === "WORKING")
    .sort((a, b) => (a.distanceM ?? Infinity) - (b.distanceM ?? Infinity))[0];
}
