import type { DisplayStatus, LatLng } from "@bottlemap/contracts";
import { Icon, useTheme } from "@bottlemap/ui-app";
import {
  addProtocol,
  Map as MapLibreMap,
  Marker,
  type FilterSpecification,
  type MapLayerMouseEvent,
} from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { Protocol } from "pmtiles";
import { chainMark } from "../lib/chains";
import { getDemoStoresGeoJson } from "../demo/registry";
import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { config } from "../config";
import { mapFilterExpression, type FilterKey } from "../lib/filters";
import { featureStateUpdates, type StoreTileProps } from "../lib/mapState";
import { workingMachineIds, type FeedIndex } from "../lib/statusFeed";
import "./StoreMap.css";

export const STORE_SOURCE = "stores";
export const STORE_LAYER = "store-points";

let pmtilesRegistered = false;
function registerPmtiles() {
  if (pmtilesRegistered) return;
  pmtilesRegistered = true;
  // Production basemap: Protomaps PMTiles on the CDN (design P4).
  addProtocol("pmtiles", new Protocol().tile);
}

export interface MapSelection {
  storeId: string;
  location: LatLng;
  walkMin?: number;
  chain?: string | null;
  chainKey?: string | null;
}

export interface StoreMapHandle {
  flyTo: (p: LatLng, zoom?: number) => void;
  center: () => LatLng | null;
}

export interface StoreMapProps {
  initialCenter: LatLng;
  feed: FeedIndex;
  filters: readonly FilterKey[];
  selected: MapSelection | null;
  user?: LatLng | null;
  onSelect?: (storeId: string, location: LatLng) => void;
  onMoveEnd?: (center: LatLng) => void;
  /** Non-interactive preview (details screen header). */
  preview?: boolean;
}

function cssVar(name: string, fallback: string): string {
  if (typeof document === "undefined") return fallback;
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v || fallback;
}

function statusColors(): Record<DisplayStatus, string> & { stroke: string } {
  return {
    WORKING: cssVar("--bm-success", "#14a44d"),
    FULL: cssVar("--bm-warning", "#f5a524"),
    BROKEN: cssVar("--bm-danger", "#e5484d"),
    UNKNOWN: cssVar("--bm-subtle", "#9aa09a"),
    stroke: cssVar("--bm-surface", "#ffffff"),
  };
}

/** Adds the store vector source and circle layer (again after every style switch). */
function addStoreLayers(map: MapLibreMap) {
  if (!map.getSource(STORE_SOURCE)) {
    const demo = getDemoStoresGeoJson();
    map.addSource(
      STORE_SOURCE,
      demo
        ? // Demo mode: the same feature properties, served from memory instead of /tiles.
          { type: "geojson", data: demo as never, promoteId: "storeId" }
        : {
            type: "vector",
            tiles: [config.storeTilesUrl],
            minzoom: 6,
            maxzoom: 14,
            // feature-state is keyed by storeId, so the polled feed recolours markers without reloading tiles.
            promoteId: "storeId",
          },
    );
  }
  if (!map.getLayer(STORE_LAYER)) {
    const c = statusColors();
    map.addLayer({
      id: STORE_LAYER,
      type: "circle",
      source: STORE_SOURCE,
      ...(getDemoStoresGeoJson() ? {} : { "source-layer": "stores" }),
      paint: {
        "circle-color": [
          "match",
          ["coalesce", ["feature-state", "status"], "UNKNOWN"],
          "WORKING",
          c.WORKING,
          "FULL",
          c.FULL,
          "BROKEN",
          c.BROKEN,
          c.UNKNOWN,
        ],
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 8, 3, 14, 7, 17, 10],
        "circle-stroke-color": c.stroke,
        "circle-stroke-width": 2,
      },
    });
  }
}

/**
 * MapLibre GL JS map: basemap style (light/dark) + store points from the CDN vector tiles,
 * coloured through feature-state joined from the polled status feed (spec pwa-client "Map in the browser").
 */
export const StoreMap = forwardRef<StoreMapHandle, StoreMapProps>(function StoreMap(
  { initialCenter, feed, filters, selected, user, onSelect, onMoveEnd, preview },
  ref,
) {
  const { resolved: theme } = useTheme();
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const applied = useRef(new Map<string, DisplayStatus>());
  const [mapFailed, setMapFailed] = useState(false);
  const feedRef = useRef(feed);
  feedRef.current = feed;
  const filterRef = useRef<FilterSpecification | null>(null);
  const handlers = useRef({ onSelect, onMoveEnd });
  handlers.current = { onSelect, onMoveEnd };

  const pinEl = useMemo(() => document.createElement("div"), []);
  const userEl = useMemo(() => {
    const el = document.createElement("div");
    el.className = "user-dot";
    el.setAttribute("aria-label", "Twoja lokalizacja");
    return el;
  }, []);

  useImperativeHandle(ref, () => ({
    flyTo: (p, zoom = 15) => mapRef.current?.flyTo({ center: [p.lng, p.lat], zoom, duration: 600 }),
    center: () => {
      const c = mapRef.current?.getCenter();
      return c ? { lat: c.lat, lng: c.lng } : null;
    },
  }));

  const syncFeatureState = () => {
    const map = mapRef.current;
    if (!map || !map.getSource(STORE_SOURCE)) return;
    const sourceLayer = getDemoStoresGeoJson() ? undefined : "stores";
    const features = map.querySourceFeatures(STORE_SOURCE, sourceLayer ? { sourceLayer } : {});
    const updates = featureStateUpdates(
      features as { properties: StoreTileProps }[],
      feedRef.current,
      applied.current,
    );
    for (const u of updates) {
      map.setFeatureState({ source: STORE_SOURCE, sourceLayer, id: u.id }, { status: u.status });
    }
  };

  // Create the map once.
  useEffect(() => {
    if (!container.current) return;
    registerPmtiles();
    let map: MapLibreMap;
    try {
      map = new MapLibreMap({
        container: container.current,
        style: config.mapStyleUrl(theme),
        center: [initialCenter.lng, initialCenter.lat],
        zoom: preview ? 16 : config.initialZoom,
        interactive: !preview,
        attributionControl: { compact: true },
        pitchWithRotate: false,
        dragRotate: false,
      });
    } catch (err) {
      // No WebGL (old device, disabled GPU): keep the rest of the app usable without the map.
      console.error("Map unavailable", err);
      setMapFailed(true);
      return;
    }
    mapRef.current = map;

    map.on("style.load", () => {
      addStoreLayers(map);
      applied.current.clear();
      if (filterRef.current) map.setFilter(STORE_LAYER, filterRef.current);
      syncFeatureState();
    });
    map.on("sourcedata", (e) => {
      if (e.sourceId === STORE_SOURCE && e.isSourceLoaded) syncFeatureState();
    });
    map.on("moveend", () => {
      const c = map.getCenter();
      handlers.current.onMoveEnd?.({ lat: c.lat, lng: c.lng });
    });
    if (!preview) {
      map.on("click", STORE_LAYER, (e: MapLayerMouseEvent) => {
        const f = e.features?.[0];
        const props = (f?.properties ?? {}) as StoreTileProps;
        if (!f || props.storeId == null || f.geometry.type !== "Point") return;
        const [lng, lat] = f.geometry.coordinates as [number, number];
        handlers.current.onSelect?.(String(props.storeId), { lat, lng });
      });
      map.on("mouseenter", STORE_LAYER, () => (map.getCanvas().style.cursor = "pointer"));
      map.on("mouseleave", STORE_LAYER, () => (map.getCanvas().style.cursor = ""));
    }
    return () => {
      map.remove();
      mapRef.current = null;
    };
    // The map is created once; later prop changes are applied by the effects below.
  }, []);

  // Light/dark basemap follows the theme.
  const firstTheme = useRef(true);
  useEffect(() => {
    if (firstTheme.current) {
      firstTheme.current = false;
      return;
    }
    mapRef.current?.setStyle(config.mapStyleUrl(theme));
  }, [theme]);

  // Feed changes recolour markers through feature-state.
  useEffect(() => {
    syncFeatureState();
  }, [feed]);

  // Filters: accepts / open24h by tile properties; "Działa teraz" by the feed's working machines.
  useEffect(() => {
    const expr = mapFilterExpression(filters, filters.includes("works_now") ? workingMachineIds(feed) : []);
    filterRef.current = (expr as unknown as FilterSpecification | undefined) ?? null;
    const map = mapRef.current;
    if (map?.getLayer(STORE_LAYER)) map.setFilter(STORE_LAYER, filterRef.current);
  }, [filters, feed]);

  // Selected store callout.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !selected) return;
    const marker = new Marker({ element: pinEl, anchor: "bottom", offset: [0, -6] })
      .setLngLat([selected.location.lng, selected.location.lat])
      .addTo(map);
    return () => {
      marker.remove();
    };
  }, [selected?.storeId, selected?.location.lat, selected?.location.lng, pinEl, selected]);

  // User position.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !user) return;
    const marker = new Marker({ element: userEl }).setLngLat([user.lng, user.lat]).addTo(map);
    return () => {
      marker.remove();
    };
  }, [user?.lat, user?.lng, userEl, user]);

  return (
    <>
      <div
        ref={container}
        className="store-map"
        role="region"
        aria-label={preview ? "Mapa z lokalizacją sklepu" : "Mapa automatów"}
        data-testid="store-map"
      >
        {mapFailed ? (
          <div className="store-map__fallback" role="status">
            Mapa jest niedostępna na tym urządzeniu (brak WebGL). Lista automatów działa normalnie.
          </div>
        ) : null}
      </div>
      {selected
        ? createPortal(
            <div className="store-pin" aria-hidden="true">
              {chainMark(selected.chain, selected.chainKey).short}
              {selected.walkMin != null ? (
                <span className="store-pin__walk">
                  <Icon name="zap" size={11} />
                  {selected.walkMin} min
                </span>
              ) : null}
            </div>,
            pinEl,
          )
        : null}
    </>
  );
});
