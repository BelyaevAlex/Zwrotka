import type { StoreSummary } from "@bottlemap/contracts";
import { Chip, Icon } from "@bottlemap/ui-app";
import { useNavigate } from "react-router-dom";
import { useMe } from "../api/queries";
import { CHAINS } from "../lib/chains";
import { initials } from "../lib/format";
import { activeFilterCount, toggleKey, useMapFilters, type NearbyCounts } from "../lib/mapFilters";
import { storeStatus, type FeedIndex } from "../lib/statusFeed";
import { plural } from "../lib/time";
import { StoreRow } from "./StoreRow";
import "../screens/map-workspace.css";

/** Search pill "Gdzie oddać butelki?" with the profile chip, and the filter button (Figma "wyszukiwarka"). */
export function MapSearchBar() {
  const navigate = useNavigate();
  const me = useMe();
  const [filters] = useMapFilters();
  const active = activeFilterCount(filters);
  return (
    <div className="mw-search">
      <div className="mw-search__field">
        <button type="button" className="mw-search__open" onClick={() => navigate("/search")}>
          <Icon name="search" size={20} />
          <span>Gdzie oddać butelki?</span>
        </button>
        <button
          type="button"
          className="mw-search__avatar"
          aria-label="Konto i ustawienia"
          title="Konto i ustawienia"
          onClick={() => navigate("/account")}
        >
          {initials(me.data?.displayName)}
        </button>
      </div>
      <button
        type="button"
        className="mw-search__filter"
        aria-label={active ? `Filtry (aktywne: ${active})` : "Filtry"}
        title="Filtry"
        onClick={() => navigate("/filtry")}
      >
        <SlidersIcon />
        {active ? (
          <span className="mw-search__badge" aria-hidden="true">
            {active}
          </span>
        ) : null}
      </button>
    </div>
  );
}

/** Horizontal sliders glyph (Figma filter button). */
export function SlidersIcon({ size = 20 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d="M4 7h10M18 7h2M4 17h2M10 17h10" />
      <circle cx="16" cy="7" r="2" />
      <circle cx="8" cy="17" r="2" />
    </svg>
  );
}

/** Quick filter chips (Figma "filtry"): all chains → /filtry, Działa teraz, Puszki, Szkło. */
export function MapFilterChips({ wrap }: { wrap?: boolean }) {
  const navigate = useNavigate();
  const [filters, setFilters] = useMapFilters();
  const shown = CHAINS.length - filters.hiddenChains.length;
  const allChains = filters.hiddenChains.length === 0;
  return (
    <div className={wrap ? "mw-chips mw-chips--wrap" : "chips mw-chips"} role="group" aria-label="Filtry">
      <Chip
        className="mw-chip"
        label={allChains ? `Wszystkie sieci (${CHAINS.length})` : `Sieci: ${shown} z ${CHAINS.length}`}
        selected={allChains}
        aria-label={
          allChains
            ? `Wszystkie sieci (${CHAINS.length}). Wybierz sieci`
            : `Sieci: ${shown} z ${CHAINS.length}. Wybierz sieci`
        }
        onClick={() => navigate("/filtry")}
      />
      {(
        [
          ["works_now", "Działa teraz"],
          ["can", "Puszki"],
          ["glass", "Szkło"],
        ] as const
      ).map(([key, label]) => (
        <Chip
          key={key}
          className="mw-chip"
          label={label}
          selected={filters.keys.includes(key)}
          onClick={() => setFilters((s) => toggleKey(s, key))}
        />
      ))}
    </div>
  );
}

export type NearbySort = "distance" | "working";

/** "14 automatów · 6 sieci · 9 działa" */
export function countsLabel(c: NearbyCounts): string {
  return [
    `${c.machines} ${plural(c.machines, "automat", "automaty", "automatów")}`,
    `${c.chains} ${plural(c.chains, "sieć", "sieci", "sieci")}`,
    `${c.working} działa`,
  ].join(" · ");
}

export function NearbyHeader({
  counts,
  sort,
  onSort,
  id,
}: {
  counts: NearbyCounts;
  sort: NearbySort;
  onSort: (s: NearbySort) => void;
  id?: string;
}) {
  return (
    <div className="mw-head">
      <div>
        <h2 className="mw-head__title" id={id}>
          W pobliżu
        </h2>
        <p className="mw-head__meta">{countsLabel(counts)}</p>
      </div>
      <button
        type="button"
        className="mw-head__sort"
        aria-label={`Sortowanie: ${sort === "distance" ? "najbliżej" : "najpierw działające"}. Zmień`}
        onClick={() => onSort(sort === "distance" ? "working" : "distance")}
      >
        {sort === "distance" ? "Najbliżej" : "Działające"}
      </button>
    </div>
  );
}

export function sortStores(stores: readonly StoreSummary[], sort: NearbySort, feed: FeedIndex) {
  const dist = (s: StoreSummary) => s.distanceM ?? Infinity;
  const rank = (s: StoreSummary) => (storeStatus(s, feed).status === "WORKING" ? 0 : 1);
  return [...stores].sort((a, b) =>
    sort === "working" ? rank(a) - rank(b) || dist(a) - dist(b) : dist(a) - dist(b),
  );
}

export function NearbyRows({
  stores,
  feed,
  selectedId,
  onPick,
}: {
  stores: readonly StoreSummary[];
  feed: FeedIndex;
  selectedId?: string;
  onPick: (s: StoreSummary) => void;
}) {
  return (
    <div className="mw-rows">
      {stores.map((s) => (
        <StoreRow key={s.id} store={s} feed={feed} selected={s.id === selectedId} onClick={() => onPick(s)} />
      ))}
    </div>
  );
}

/** Legend pill "● działa ● pełny ● awaria". */
export function MapLegend({ className }: { className?: string }) {
  return (
    <ul className={`mw-legend${className ? ` ${className}` : ""}`} aria-label="Legenda mapy">
      <li>
        <span className="mw-legend__dot mw-legend__dot--ok" aria-hidden="true" />
        działa
      </li>
      <li>
        <span className="mw-legend__dot mw-legend__dot--full" aria-hidden="true" />
        pełny
      </li>
      <li>
        <span className="mw-legend__dot mw-legend__dot--broken" aria-hidden="true" />
        awaria
      </li>
    </ul>
  );
}

export function locationHint(fixed: boolean, permission: string): string | null {
  if (fixed) return null;
  return permission === "denied"
    ? "Brak dostępu do lokalizacji — pokazujemy automaty w okolicy środka mapy."
    : "Pokazujemy automaty w okolicy środka mapy. Dotknij ◎, aby znaleźć najbliższe.";
}
