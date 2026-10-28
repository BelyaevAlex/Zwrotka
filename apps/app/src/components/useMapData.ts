import type { LatLng, StoreSummary } from "@bottlemap/contracts";
import { distanceM, walkMinutes } from "@bottlemap/domain";
import { useMemo, useState } from "react";
import { useNearbyStores } from "../api/queries";
import { useStatusFeed } from "../api/statusFeed";
import { config } from "../config";
import type { MapExtraFilters } from "../lib/filters";
import { applyMapFilters, nearbyCounts, useMapFilters } from "../lib/mapFilters";
import { useLocation } from "../location/LocationProvider";

/** Last map view, kept across the workspace routes (/mapa, /store, /report, /filtry). */
let lastView: { center: LatLng; zoom: number } | null = null;

export function rememberMapView(center: LatLng, zoom: number) {
  lastView = { center, zoom };
}

export function rememberedMapView() {
  return lastView;
}

/**
 * Nearby stores around the user (or the map centre when not located), filtered with the shared
 * map filters; plus the counts for the "W pobliżu" header.
 */
export function useMapData() {
  const location = useLocation();
  const { fix } = location;
  const [filters, setFilters] = useMapFilters();
  const [mapCenter, setMapCenter] = useState<LatLng | null>(() => lastView?.center ?? null);
  const center = fix?.location ?? mapCenter ?? config.defaultCenter;
  const { feed } = useStatusFeed();
  const nearby = useNearbyStores(center, filters.keys);

  // The list is fetched on a ~250 m grid; distances are recomputed from the real centre (the
  // user or the map), so "140 m · 2 min" stays exact while small moves cost no request.
  const located = useMemo(
    () =>
      (nearby.data ?? [])
        .map((s) => {
          const d = distanceM(center, s.location);
          return { ...s, distanceM: Math.round(d), walkMin: walkMinutes(d) };
        })
        .sort((a, b) => a.distanceM - b.distanceM),
    [nearby.data, center],
  );
  // The polled feed is fresher than the list: re-apply the filters client-side.
  const stores = useMemo(() => applyMapFilters(located, filters, feed), [located, filters, feed]);
  const counts = useMemo(() => nearbyCounts(stores, feed), [stores, feed]);

  // Client-side rules the map can express; stores hidden by other local rules are excluded by id.
  const extraFilters = useMemo<MapExtraFilters>(() => {
    const visible = new Set(stores.map((s) => s.id));
    const queueIds: string[] = [];
    if (filters.noQueue) for (const [id, s] of feed) if (s.queue) queueIds.push(id);
    return {
      pet: filters.pet,
      queueIds,
      hiddenChains: filters.hiddenChains,
      hiddenStoreIds: (nearby.data ?? []).filter((s: StoreSummary) => !visible.has(s.id)).map((s) => s.id),
    };
  }, [filters, feed, stores, nearby.data]);

  return {
    ...location,
    feed,
    filters,
    setFilters,
    nearby,
    stores,
    counts,
    extraFilters,
    center,
    setMapCenter,
  };
}
