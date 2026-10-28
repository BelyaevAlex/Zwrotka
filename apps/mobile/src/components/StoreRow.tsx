import type { StoreSummary } from "@bottlemap/contracts";
import { walkMinutes } from "@bottlemap/domain";
import { BrandMark, ListRow, StatusBadge } from "@bottlemap/ui-native";
import React from "react";
import { statusLabel, statusTone } from "../lib/status";
import { storeStatus, type FeedIndex } from "../lib/statusFeed";
import { distanceLabel, openingLabel } from "../lib/time";

export function storeWalkMin(store: StoreSummary): number | undefined {
  if (store.walkMin != null) return store.walkMin;
  return store.distanceM != null ? walkMinutes(store.distanceM) : undefined;
}

export interface StoreRowProps {
  store: StoreSummary;
  feed: FeedIndex;
  selected?: boolean;
  onPress?: () => void;
}

export function StoreRow({ store, feed, selected, onPress }: StoreRowProps) {
  const s = storeStatus(store, feed);
  const walk = storeWalkMin(store);
  const subtitle = [store.distanceM != null ? distanceLabel(store.distanceM) : null, openingLabel(store)]
    .filter(Boolean)
    .join(" · ");
  const badge = s.queue && s.status === "WORKING" ? "Kolejka" : statusLabel(s.status);
  return (
    <ListRow
      leading={<BrandMark />}
      title={store.name}
      subtitle={subtitle}
      value={walk != null ? `${walk} min` : undefined}
      accessory={
        <StatusBadge
          label={badge}
          tone={s.queue && s.status === "WORKING" ? "warning" : statusTone(s.status)}
        />
      }
      selected={selected}
      onPress={onPress}
      accessibilityLabel={`${store.name}, ${subtitle}${walk != null ? `, ${walk} min pieszo` : ""}, ${badge}`}
    />
  );
}
