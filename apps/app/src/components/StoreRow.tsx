import type { StoreSummary } from "@bottlemap/contracts";
import { walkMinutes } from "@bottlemap/domain";
import { ListRow, StatusBadge } from "@bottlemap/ui-app";
import { chainName } from "../lib/chains";
import { statusLabel, statusTone } from "../lib/status";
import { storeStatus, type FeedIndex } from "../lib/statusFeed";
import { distanceLabel, openingLabel, plural } from "../lib/time";
import { markProps } from "../lib/storeChain";
import { BrandMark } from "./BrandMark";
import "./StoreRow.css";

export function storeWalkMin(store: StoreSummary): number | undefined {
  if (store.walkMin != null) return store.walkMin;
  return store.distanceM != null ? walkMinutes(store.distanceM) : undefined;
}

/** "2 automaty" */
export function machineCountLabel(n: number): string {
  return `${n} ${plural(n, "automat", "automaty", "automatów")}`;
}

/** Short hours for a row: "do 23:00" / "całodobowo" / "zamknięte". */
function shortHours(store: StoreSummary): string {
  return openingLabel(store).replace(/^otwarte do /, "do ");
}

/** Row meta line (Figma "350 m · 2 automaty · do 22:00", "900 m · zgłoszona awaria"). */
export function storeRowMeta(store: StoreSummary, feed: FeedIndex): string {
  const s = storeStatus(store, feed);
  return [
    store.distanceM != null ? distanceLabel(store.distanceM) : null,
    store.machines.length > 1 ? machineCountLabel(store.machines.length) : null,
    s.status === "BROKEN" ? "zgłoszona awaria" : shortHours(store),
  ]
    .filter(Boolean)
    .join(" · ");
}

export interface StoreRowProps {
  store: StoreSummary;
  feed: FeedIndex;
  selected?: boolean;
  onClick?: () => void;
}

/** Figma "zw/Wiersz automatu": chain tile, chain overline, address, meta, walk time and status. */
export function StoreRow({ store, feed, selected, onClick }: StoreRowProps) {
  const s = storeStatus(store, feed);
  const walk = storeWalkMin(store);
  const subtitle = storeRowMeta(store, feed);
  const queue = s.queue && s.status === "WORKING";
  const badge = queue ? "Kolejka" : statusLabel(s.status);
  const badgeLabel = s.status === "UNKNOWN" && !queue ? "Brak danych" : badge;
  return (
    <ListRow
      className="store-row"
      leading={<BrandMark {...markProps(store)} tile size={46} />}
      overline={chainName(store)}
      title={store.name}
      subtitle={subtitle}
      value={walk != null ? `${walk} min` : undefined}
      accessory={<StatusBadge label={badgeLabel} tone={queue ? "warning" : statusTone(s.status)} />}
      selected={selected}
      onClick={onClick}
      aria-label={`${chainName(store)} ${store.name}, ${subtitle}${walk != null ? `, ${walk} min pieszo` : ""}, ${badge}`}
    />
  );
}
