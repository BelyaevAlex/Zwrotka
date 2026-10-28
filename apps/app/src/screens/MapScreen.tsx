import type { LatLng, StoreSummary } from "@bottlemap/contracts";
import { BottomSheet, Button, Chip, Icon, IconButton, PointsPill, type SheetSnap } from "@bottlemap/ui-app";
import { useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useNearbyStores, usePoints, useStore } from "../api/queries";
import { useStatusFeed } from "../api/statusFeed";
import { directionsHref } from "../components/directions";
import { Empty, ErrorState, Loading } from "../components/States";
import { StoreMap, type MapSelection, type StoreMapHandle } from "../components/StoreMap";
import { StoreRow, storeWalkMin } from "../components/StoreRow";
import { config } from "../config";
import { FILTERS, matchesFilters, toggleFilter, type FilterKey } from "../lib/filters";
import { formatPoints } from "../lib/format";
import { useLocation } from "../location/LocationProvider";
import { readDefaultFilter } from "../preferences";

const SNAP_POINTS = { collapsed: 230, half: 0.5, full: 0.9 };

function toSelection(s: StoreSummary): MapSelection {
  return {
    storeId: s.id,
    location: s.location,
    walkMin: storeWalkMin(s),
    chain: s.chain,
    chainKey: s.chainKey,
  };
}

export default function MapScreen() {
  const navigate = useNavigate();
  const map = useRef<StoreMapHandle>(null);
  const { fix, permission, request } = useLocation();
  const [filters, setFilters] = useState<FilterKey[]>(() => {
    const d = readDefaultFilter();
    return d ? [d] : [];
  });
  const [selectedId, setSelectedId] = useState<{ id: string; location: LatLng } | null>(null);
  const [mapCenter, setMapCenter] = useState<LatLng | null>(null);
  const [snap, setSnap] = useState<SheetSnap>("half");

  // Nearest list: around the user when located, otherwise around the map centre (spec "Location denied").
  const center = fix?.location ?? mapCenter ?? config.defaultCenter;
  const { feed } = useStatusFeed();
  const nearby = useNearbyStores(center, filters);
  const points = usePoints();

  // The polled feed is fresher than the list: re-apply the filters client-side.
  const stores = useMemo(
    () => (nearby.data ?? []).filter((s) => matchesFilters(s, filters, feed)),
    [nearby.data, filters, feed],
  );

  // A store tapped on the map may lie outside the nearest-10 list: fetch it and pin it on top.
  const inList = selectedId ? stores.find((s) => s.id === selectedId.id) : undefined;
  const tapped = useStore(selectedId && !inList ? selectedId.id : undefined);
  const pinned = selectedId && !inList ? tapped.data : undefined;
  const rows = useMemo(() => (pinned ? [pinned, ...stores] : stores), [pinned, stores]);
  const target: StoreSummary | undefined = inList ?? pinned ?? stores[0];

  const selection: MapSelection | null = target
    ? toSelection(target)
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

  return (
    <div className="map-screen">
      <StoreMap
        ref={map}
        initialCenter={fix?.location ?? config.defaultCenter}
        feed={feed}
        filters={filters}
        selected={selection}
        user={fix?.location ?? null}
        onSelect={(id, location) => {
          setSelectedId({ id, location });
          if (snap === "collapsed") setSnap("half");
        }}
        onMoveEnd={(c) => {
          if (!fix) setMapCenter(c);
        }}
      />

      <div className="map-top">
        <IconButton icon="menu" label="Konto i ustawienia" onClick={() => navigate("/account")} />
        <PointsPill
          label={points.data ? formatPoints(points.data.balance) : "— pkt"}
          aria-label={points.data ? `Twoje punkty: ${formatPoints(points.data.balance)}. Nagrody` : "Nagrody"}
          onClick={() => navigate("/rewards")}
        />
      </div>

      <div className="map-floating bm-sheet-follower">
        <IconButton
          className="map-locate"
          icon="locate"
          label="Pokaż moją lokalizację"
          onClick={() => void locate()}
        />
        <div className="chips" role="group" aria-label="Filtry">
          {FILTERS.map((f) => (
            <Chip
              key={f.key}
              label={f.label}
              icon={f.key === "works_now" ? undefined : f.icon}
              selected={filters.includes(f.key)}
              onClick={() => setFilters((prev) => toggleFilter(prev, f.key))}
            />
          ))}
        </div>
      </div>

      <BottomSheet
        label="Automaty w pobliżu"
        snap={snap}
        onSnapChange={setSnap}
        snapPoints={SNAP_POINTS}
        header={
          <button type="button" className="pill-button" onClick={() => navigate("/search")}>
            <Icon name="search" size={18} />
            Dokąd z butelkami?
          </button>
        }
      >
        <div className="stack" style={{ gap: 6 }}>
          {!fix ? (
            <p className="muted small" style={{ margin: "0 0 4px" }}>
              {permission === "denied"
                ? "Brak dostępu do lokalizacji — pokazujemy automaty w okolicy środka mapy."
                : "Pokazujemy automaty w okolicy środka mapy. Dotknij ◎, aby znaleźć najbliższe."}
            </p>
          ) : null}

          {nearby.isLoading && !nearby.data ? (
            <Loading />
          ) : nearby.isError && !nearby.data ? (
            <ErrorState onRetry={() => void nearby.refetch()} />
          ) : rows.length === 0 ? (
            <Empty message="Brak automatów spełniających wybrane filtry w pobliżu." />
          ) : (
            rows.map((s) => (
              <StoreRow
                key={s.id}
                store={s}
                feed={feed}
                selected={s.id === target?.id}
                onClick={() => (s.id === target?.id ? navigate(`/store/${s.id}`) : select(s))}
              />
            ))
          )}

          {target ? (
            <div className="stack" style={{ marginTop: 8 }}>
              <Button
                block
                icon="navigate"
                href={directionsHref(target.location)}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`Prowadź do automatu: ${target.name} (trasa piesza)`}
              >
                Prowadź do automatu
              </Button>
              <Button block variant="ghost" size="sm" onClick={() => navigate(`/store/${target.id}`)}>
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
