import type { StoreSummary } from "@bottlemap/contracts";
import { walkMinutes } from "@bottlemap/domain";
import { ListRow, StatusBadge } from "@bottlemap/ui-app";
import { statusLabel, statusTone } from "../lib/status";
import { storeStatus, type FeedIndex } from "../lib/statusFeed";
import { distanceLabel, openingLabel } from "../lib/time";
import { ChainMark } from "./ChainMark";

export function storeWalkMin(store: StoreSummary): number | undefined {
  if (store.walkMin != null) return store.walkMin;
  return store.distanceM != null ? walkMinutes(store.distanceM) : undefined;
}

export interface StoreRowProps {
  store: StoreSummary;
  feed: FeedIndex;
  selected?: boolean;
  onClick?: () => void;
}

export function StoreRow({ store, feed, selected, onClick }: StoreRowProps) {
  const s = storeStatus(store, feed);
  const walk = storeWalkMin(store);
  const subtitle = [store.distanceM != null ? distanceLabel(store.distanceM) : null, openingLabel(store)]
    .filter(Boolean)
    .join(" · ");
  const queue = s.queue && s.status === "WORKING";
  const badge = queue ? "Kolejka" : statusLabel(s.status);
  return (
    <ListRow
      leading={<ChainMark tile chain={store.chain} chainKey={store.chainKey} />}
      title={store.name}
      subtitle={subtitle}
      value={walk != null ? `${walk} min` : undefined}
      accessory={<StatusBadge label={badge} tone={queue ? "warning" : statusTone(s.status)} />}
      selected={selected}
      onClick={onClick}
      aria-label={`${store.name}, ${subtitle}${walk != null ? `, ${walk} min pieszo` : ""}, ${badge}`}
    />
  );
}
