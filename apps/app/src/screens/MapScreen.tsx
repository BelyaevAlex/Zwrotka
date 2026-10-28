import type { LatLng, StoreSummary } from "@bottlemap/contracts";
import { BottomSheet, IconButton, resolveSnap, type SheetSnap } from "@bottlemap/ui-app";
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useLocation as useRouterLocation, useSearchParams } from "react-router-dom";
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
import {
  FavouriteButton,
  StoreActions,
  StoreChainLine,
  StoreDetailsBody,
  StoreDetailsPending,
  storeMeta,
  useStoreDetails,
} from "../components/StoreDetails";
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

/** Store opened from the list or map pushes `?store=`; `fromMap` lets "back" pop that entry. */
interface MapLocationState {
  fromMap?: boolean;
}

function PhoneMap() {
  const navigate = useNavigate();
  const routerLocation = useRouterLocation();
  const [params] = useSearchParams();
  const openId = params.get("store") ?? undefined;
  const map = useRef<StoreMapHandle>(null);
  const screenRef = useRef<HTMLDivElement>(null);
  const topRef = useRef<HTMLDivElement>(null);
  const { fix, permission, request, feed, filters, extraFilters, nearby, stores, counts, setMapCenter } =
    useMapData();
  const details = useStoreDetails(openId);
  const [snap, setSnap] = useState<SheetSnap>("half");
  const [sort, setSort] = useState<NearbySort>("distance");
  const sorted = useMemo(() => sortStores(stores, sort, feed), [stores, sort, feed]);
  const opened = details.store.data;

  // Pin: the opened store, otherwise the nearest one in the list.
  const target: StoreSummary | undefined = opened ?? sorted[0];
  const selection: MapSelection | null = target
    ? {
        storeId: target.id,
        location: target.location,
        walkMin: opened ? details.walkMin : storeWalkMin(target),
        chain: chainLabel(target),
        status: opened ? details.display : storeStatus(target, feed).status,
      }
    : null;

  /**
   * Flies so `p` lands in the middle of the map area that stays visible: between the top bar
   * (search + filter chips) and the sheet at `snap`, not in the middle of the whole map behind it.
   */
  const flyToVisible = (p: LatLng, zoom: number, snap: SheetSnap) => {
    const height = screenRef.current?.clientHeight || window.innerHeight;
    const sheet = resolveSnap(SNAP_POINTS[snap], height);
    const top = topRef.current ? topRef.current.offsetTop + topRef.current.offsetHeight : 0;
    map.current?.flyTo(p, zoom, [0, Math.round((top - sheet) / 2)]);
  };

  /** List or map pick: stay on the map, fly to the store and show its details in the sheet. */
  const openStore = (id: string, location?: LatLng) => {
    const state: MapLocationState = { fromMap: true };
    // Switching from one opened store to another replaces the entry, so "back" returns to the list.
    navigate({ pathname: "/mapa", search: `?store=${encodeURIComponent(id)}` }, { state, replace: !!openId });
    setSnap("half");
    if (location) flyToVisible(location, 16, "half");
  };

  const closeStore = () => {
    if ((routerLocation.state as MapLocationState | null)?.fromMap) navigate(-1);
    else navigate("/mapa", { replace: true });
    setSnap("half");
  };

  // Deep links (`/mapa?store=…`, `/store/:id`): fly to the store once its data arrives.
  const flownTo = useRef<string | null>(null);
  useEffect(() => {
    if (!opened || flownTo.current === opened.id) return;
    flownTo.current = opened.id;
    flyToVisible(opened.location, 16, "half");
  }, [opened]);
  useEffect(() => {
    if (!openId) flownTo.current = null;
  }, [openId]);

  const locate = async () => {
    setSnap("collapsed");
    const f = fix ?? (await request());
    if (f) flyToVisible(f.location, 15, "collapsed");
  };

  const view = rememberedMapView();
  const hint = locationHint(!!fix, permission);

  const listHeader = <NearbyHeader counts={counts} sort={sort} onSort={setSort} />;
  const detailsHeader = (
    <div className="mw-detail-head">
      <div className="mw-detail-head__bar">
        <IconButton icon="chevronLeft" label="Wróć do listy" size={40} onClick={closeStore} />
        {opened ? <StoreChainLine store={opened} /> : <span />}
        {opened ? (
          <span className="mw-detail-head__tools">
            <FavouriteButton model={details} size={40} />
            <IconButton icon="share" label="Udostępnij" size={40} onClick={() => void details.share()} />
          </span>
        ) : null}
      </div>
      {opened ? (
        <>
          <h2 className="sd__title mw-detail-head__title">{opened.name}</h2>
          <p className="sd__meta">{storeMeta(details)}</p>
          <div className="mw-sheet__actions mw-detail-head__actions">
            <StoreActions model={details} />
          </div>
        </>
      ) : null}
    </div>
  );

  return (
    <div className="map-screen" ref={screenRef}>
      <StoreMap
        ref={map}
        initialCenter={view?.center ?? fix?.location ?? config.defaultCenter}
        initialZoom={view?.zoom}
        feed={feed}
        filters={filters.keys}
        extraFilters={extraFilters}
        selected={selection}
        user={fix?.location ?? null}
        onSelect={(id, location) => openStore(id, location)}
        onUserInteract={() => setSnap("collapsed")}
        onMoveEnd={(c, z) => {
          rememberMapView(c, z);
          if (!fix) setMapCenter(c);
        }}
      />

      <div className="map-top mw-phone-top" ref={topRef}>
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
        label={opened ? `Szczegóły: ${opened.name}` : "Automaty w pobliżu"}
        snap={snap}
        onSnapChange={setSnap}
        snapPoints={SNAP_POINTS}
        header={openId ? detailsHeader : listHeader}
      >
        {openId ? (
          <div className="mw-sheet">
            {opened ? (
              <StoreDetailsBody model={details} showTitle={false} onOpenStore={(id) => openStore(id)} />
            ) : (
              <StoreDetailsPending model={details} onBack={closeStore} />
            )}
            <div style={{ height: 96 }} aria-hidden="true" />
          </div>
        ) : (
          <div className="mw-sheet">
            {hint ? <p className="mw-hint">{hint}</p> : null}

            {nearby.isLoading && !nearby.data ? (
              <Loading />
            ) : nearby.isError && !nearby.data ? (
              <ErrorState onRetry={() => void nearby.refetch()} />
            ) : sorted.length === 0 ? (
              <Empty message="Brak automatów spełniających wybrane filtry w pobliżu." />
            ) : (
              <NearbyRows
                stores={sorted}
                feed={feed}
                selectedId={target?.id}
                onPick={(st) => openStore(st.id, st.location)}
              />
            )}
            <div style={{ height: 96 }} aria-hidden="true" />
          </div>
        )}
      </BottomSheet>
    </div>
  );
}
