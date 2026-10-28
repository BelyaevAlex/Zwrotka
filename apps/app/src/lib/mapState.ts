import type { DisplayStatus } from "@bottlemap/contracts";
import type { FeedIndex } from "./statusFeed";

/** Properties of a feature in the `stores` layer of `/tiles/stores/{z}/{x}/{y}.mvt`. */
export interface StoreTileProps {
  storeId?: string | number;
  machineId?: string;
  /** Comma-separated active machine ids. */
  machineIds?: string;
  /** Comma-separated container types, e.g. "PET,CAN". */
  accepts?: string;
  open24h?: boolean;
}

/** Marker status of a store: its first machine (same rule as the list row), UNKNOWN if not in the feed. */
export function storeFeatureStatus(props: StoreTileProps, feed: FeedIndex): DisplayStatus {
  const first = props.machineId || props.machineIds?.split(",").find(Boolean);
  return (first && feed.get(first)?.status) || "UNKNOWN";
}

/**
 * Feature-state updates (keyed by `storeId`, the source's `promoteId`) needed to bring rendered
 * features in line with the feed. `applied` is updated in place so unchanged stores are skipped.
 */
export function featureStateUpdates(
  features: readonly { properties: StoreTileProps | null | undefined }[],
  feed: FeedIndex,
  applied: Map<string, DisplayStatus>,
): { id: string; status: DisplayStatus }[] {
  const out: { id: string; status: DisplayStatus }[] = [];
  const seen = new Set<string>();
  for (const f of features) {
    const props = f.properties ?? {};
    if (props.storeId == null) continue;
    const id = String(props.storeId);
    if (seen.has(id)) continue;
    seen.add(id);
    const status = storeFeatureStatus(props, feed);
    if (applied.get(id) === status) continue;
    applied.set(id, status);
    out.push({ id, status });
  }
  return out;
}
