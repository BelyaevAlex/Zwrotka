import type { LatLng, StoreSummary } from "@bottlemap/contracts";
import { IconButton } from "@bottlemap/ui-app";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { useStore } from "../api/queries";
import { config } from "../config";
import { storeStatus } from "../lib/statusFeed";
import { chainLabel } from "../lib/storeChain";
import { Empty, ErrorState, Loading } from "./States";
import {
  MapFilterChips,
  MapLegend,
  MapSearchBar,
  NearbyHeader,
  NearbyRows,
  locationHint,
  sortStores,
  type NearbySort,
} from "./MapParts";
import { StoreMap, type MapSelection, type StoreMapHandle } from "./StoreMap";
import { storeWalkMin } from "./StoreRow";
import { rememberMapView, rememberedMapView, useMapData } from "./useMapData";
import "../screens/map-workspace.css";

export type MapData = ReturnType<typeof useMapData>;

export interface MapWorkspaceProps {
  /** List column content; defaults to the "W pobliżu" list. */
  panel?: (data: MapData) => ReactNode;
  /** Floating content over the map (store card). */
  overlay?: ReactNode;
  /** Modal content (rendered after the workspace). */
  modal?: ReactNode;
  /** Store selected by the route (/store/:id, /report/…?store=). */
  selectedId?: string;
}

/**
 * Laptop map workspace (Figma "Laptop · 01 Mapa"): list column + map with status pins,
 * selected-store callout, legend and locate button. Lives inside `.app-main`.
 */
export function MapWorkspace({ panel, overlay, modal, selectedId }: MapWorkspaceProps) {
  const data = useMapData();
  const { fix, request, stores, feed, filters, extraFilters, setMapCenter } = data;
  const navigate = useNavigate();
  const map = useRef<StoreMapHandle>(null);
  const mapEl = useRef<HTMLElement>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const activeId = selectedId ?? picked ?? stores[0]?.id;

  const inList = activeId ? stores.find((s) => s.id === activeId) : undefined;
  const fetched = useStore(activeId && !inList ? activeId : undefined);
  const target: StoreSummary | undefined = inList ?? fetched.data;

  const selection: MapSelection | null = useMemo(
    () =>
      target
        ? {
            storeId: target.id,
            location: target.location,
            walkMin: storeWalkMin(target),
            chain: chainLabel(target),
            status: storeStatus(target, feed).status,
          }
        : null,
    [target, feed],
  );

  // Bring a route-selected store into view.
  const flown = useRef<string | null>(null);
  useEffect(() => {
    if (!selectedId || !target || flown.current === selectedId) return;
    flown.current = selectedId;
    // The store card covers the right part of the map: keep the store left of it.
    const shift = overlay ? -Math.min(220, (mapEl.current?.clientWidth ?? 0) / 4) : 0;
    map.current?.flyTo(target.location, Math.max(map.current.zoom() ?? 15, 15), [shift, 0]);
  }, [selectedId, target]);

  const pick = (s: StoreSummary) => {
    setPicked(s.id);
    map.current?.flyTo(s.location, 16);
    navigate(`/store/${s.id}`);
  };

  const locate = async () => {
    const f = fix ?? (await request());
    if (f) map.current?.flyTo(f.location, 15);
  };

  const view = rememberedMapView();
  const initialCenter: LatLng = view?.center ?? fix?.location ?? config.defaultCenter;

  return (
    <div className="mw">
      <aside className="mw-panel" aria-label="Automaty w pobliżu">
        {panel ? panel(data) : <NearbyPanel data={data} selectedId={target?.id} onPick={pick} />}
      </aside>
      <section className="mw-map" aria-label="Mapa" ref={mapEl}>
        <StoreMap
          ref={map}
          initialCenter={initialCenter}
          initialZoom={view?.zoom}
          feed={feed}
          filters={filters.keys}
          extraFilters={extraFilters}
          selected={selection}
          user={fix?.location ?? null}
          onSelect={(id) => {
            setPicked(id);
            navigate(`/store/${id}`);
          }}
          onMoveEnd={(c, z) => {
            rememberMapView(c, z);
            if (!fix) setMapCenter(c);
          }}
        />
        <MapLegend className="mw-map__legend" />
        <IconButton
          className="mw-map__locate"
          icon="locate"
          label="Pokaż moją lokalizację"
          size={48}
          onClick={() => void locate()}
        />
        {overlay}
      </section>
      {modal}
    </div>
  );
}

function NearbyPanel({
  data,
  selectedId,
  onPick,
}: {
  data: MapData;
  selectedId?: string;
  onPick: (s: StoreSummary) => void;
}) {
  const [sort, setSort] = useState<NearbySort>("distance");
  const { nearby, stores, feed, counts, fix, permission } = data;
  const sorted = useMemo(() => sortStores(stores, sort, feed), [stores, sort, feed]);
  const hint = locationHint(!!fix, permission);
  return (
    <div className="mw-panel__inner">
      <MapSearchBar />
      <MapFilterChips wrap />
      <NearbyHeader counts={counts} sort={sort} onSort={setSort} />
      {hint ? <p className="mw-hint">{hint}</p> : null}
      {nearby.isLoading && !nearby.data ? (
        <Loading />
      ) : nearby.isError && !nearby.data ? (
        <ErrorState onRetry={() => void nearby.refetch()} />
      ) : sorted.length === 0 ? (
        <Empty message="Brak automatów spełniających wybrane filtry w pobliżu." />
      ) : (
        <NearbyRows stores={sorted} feed={feed} selectedId={selectedId} onPick={onPick} />
      )}
    </div>
  );
}
