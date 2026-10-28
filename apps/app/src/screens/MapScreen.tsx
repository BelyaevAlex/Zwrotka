import type { LatLng, StoreSummary } from "@bottlemap/contracts";
import { BottomSheet, Button, IconButton, type SheetSnap } from "@bottlemap/ui-app";
import { useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useStore } from "../api/queries";
import { directionsHref } from "../components/directions";
import {
  MapFilterChips,
  MapLegend,
  MapSearchBar,
  NearbyHeader,
  NearbyRows,
  locationHint,
  sortStores,
  type NearbySort,
} from "../components/MapParts";
import { MapWorkspace } from "../components/MapWorkspace";
import { Empty, ErrorState, Loading } from "../components/States";
import { StoreMap, type MapSelection, type StoreMapHandle } from "../components/StoreMap";
import { storeWalkMin } from "../components/StoreRow";
import { rememberMapView, rememberedMapView, useMapData } from "../components/useMapData";
import { config } from "../config";
import { useIsDesktop } from "../hooks/useMediaQuery";
import { storeStatus } from "../lib/statusFeed";
import { chainLabel } from "../lib/storeChain";
import "./map-workspace.css";

const SNAP_POINTS = { collapsed: 230, half: 0.5, full: 0.9 };

/** Map: laptop workspace (list column + map) or the phone full-screen map with a bottom sheet. */
export default function MapScreen() {
  const desktop = useIsDesktop();
  return desktop ? <MapWorkspace /> : <PhoneMap />;
}

function PhoneMap() {
  const navigate = useNavigate();
  const map = useRef<StoreMapHandle>(null);
  const { fix, permission, request, feed, filters, extraFilters, nearby, stores, counts, setMapCenter } =
    useMapData();
  const [selectedId, setSelectedId] = useState<{ id: string; location: LatLng } | null>(null);
  const [snap, setSnap] = useState<SheetSnap>("half");
  const [sort, setSort] = useState<NearbySort>("distance");
  const sorted = useMemo(() => sortStores(stores, sort, feed), [stores, sort, feed]);

  // A store tapped on the map may lie outside the nearest-10 list: fetch it and pin it on top.
  const inList = selectedId ? sorted.find((s) => s.id === selectedId.id) : undefined;
  const tapped = useStore(selectedId && !inList ? selectedId.id : undefined);
  const pinned = selectedId && !inList ? tapped.data : undefined;
  const rows = useMemo(() => (pinned ? [pinned, ...sorted] : sorted), [pinned, sorted]);
  const target: StoreSummary | undefined = inList ?? pinned ?? sorted[0];

  const selection: MapSelection | null = target
    ? {
        storeId: target.id,
        location: target.location,
        walkMin: storeWalkMin(target),
        chain: chainLabel(target),
        status: storeStatus(target, feed).status,
      }
    : selectedId
      ? { storeId: selectedId.id, location: selectedId.location }
      : null;

  const select = (s: StoreSummary) => {
    setSelectedId({ id: s.id, location: s.location });
    map.current?.flyTo(s.location, 16);
  };

  const locate = async () => {
    const f = fix ?? (await request());
    if (f) map.current?.flyTo(f.location, 15);
  };

  const view = rememberedMapView();
  const hint = locationHint(!!fix, permission);

  return (
    <div className="map-screen">
      <StoreMap
        ref={map}
        initialCenter={view?.center ?? fix?.location ?? config.defaultCenter}
        initialZoom={view?.zoom}
        feed={feed}
        filters={filters.keys}
        extraFilters={extraFilters}
        selected={selection}
        user={fix?.location ?? null}
        onSelect={(id, location) => {
          setSelectedId({ id, location });
          if (snap === "collapsed") setSnap("half");
        }}
        onMoveEnd={(c, z) => {
          rememberMapView(c, z);
          if (!fix) setMapCenter(c);
        }}
      />

      <div className="map-top mw-phone-top">
        <MapSearchBar />
        <MapFilterChips />
      </div>

      <div className="map-floating bm-sheet-follower">
        <div className="mw-phone-floating">
          <MapLegend />
          <IconButton
            className="mw-map__locate"
            icon="locate"
            label="Pokaż moją lokalizację"
            size={48}
            onClick={() => void locate()}
          />
        </div>
      </div>

      <BottomSheet
        label="Automaty w pobliżu"
        snap={snap}
        onSnapChange={setSnap}
        snapPoints={SNAP_POINTS}
        header={<NearbyHeader counts={counts} sort={sort} onSort={setSort} />}
      >
        <div className="mw-sheet">
          {hint ? <p className="mw-hint">{hint}</p> : null}

          {nearby.isLoading && !nearby.data ? (
            <Loading />
          ) : nearby.isError && !nearby.data ? (
            <ErrorState onRetry={() => void nearby.refetch()} />
          ) : rows.length === 0 ? (
            <Empty message="Brak automatów spełniających wybrane filtry w pobliżu." />
          ) : (
            <NearbyRows
              stores={rows}
              feed={feed}
              selectedId={target?.id}
              onPick={(s) => (s.id === target?.id ? navigate(`/store/${s.id}`) : select(s))}
            />
          )}

          {target ? (
            <div className="mw-sheet__actions">
              <Button
                className="zw-btn zw-btn--soft"
                variant="secondary"
                icon="navigate"
                href={directionsHref(target.location)}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`Prowadź do automatu: ${target.name} (trasa piesza)`}
              >
                Prowadź
              </Button>
              <Button className="zw-btn zw-btn--grow" onClick={() => navigate(`/store/${target.id}`)}>
                Szczegóły automatu
              </Button>
            </div>
          ) : null}
          <div style={{ height: 96 }} aria-hidden="true" />
        </div>
      </BottomSheet>
    </div>
  );
}
