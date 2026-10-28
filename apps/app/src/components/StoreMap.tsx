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
import { getDemoStoresGeoJson } from "../demo/registry";
import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { config } from "../config";
import { chainLetter, chainTileStyle } from "../lib/chains";
import { mapFilterExpression, type FilterKey, type MapExtraFilters } from "../lib/filters";
import { statusLabel } from "../lib/status";
import { featureStateUpdates, type StoreTileProps } from "../lib/mapState";
import { workingMachineIds, type FeedIndex } from "../lib/statusFeed";
import "./StoreMap.css";

export const STORE_SOURCE = "stores";
export const STORE_LAYER = "store-points";
export const STORE_GLYPH_LAYER = "store-glyphs";
export const STORE_HEAT_LAYER = "store-heat";
const GLYPH_IMAGE = "bm-bottle-glyph";
/** Below this zoom the density heatmap stands in for individual pins (country → region). */
const PIN_MIN_ZOOM = 10;
/** Heat fades out as pins appear so the hand-off stays soft. */
const HEAT_MAX_ZOOM = 11;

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
  /** Chain shown in the callout ("L Lidl · Działa"). */
  chain?: string | null;
  status?: DisplayStatus;
}

export interface StoreMapHandle {
  /** `offset` (px) shifts the target from the centre, e.g. away from a card over the map. */
  flyTo: (p: LatLng, zoom?: number, offset?: [number, number]) => void;
  center: () => LatLng | null;
  zoom: () => number | null;
}

export interface StoreMapProps {
  initialCenter: LatLng;
  feed: FeedIndex;
  filters: readonly FilterKey[];
  /** Client-side filters the map can express (PET, queue, chains, hidden stores). */
  extraFilters?: MapExtraFilters;
  /** Initial zoom (defaults to 14, or 16 for the preview). */
  initialZoom?: number;
  selected: MapSelection | null;
  user?: LatLng | null;
  onSelect?: (storeId: string, location: LatLng) => void;
  onMoveEnd?: (center: LatLng, zoom: number) => void;
  /**
   * The user touched the map: dragged, zoomed or tapped a spot without a store. Not called for
   * programmatic moves such as `flyTo` (change map-sheet-store-details).
   */
  onUserInteract?: () => void;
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
    UNKNOWN: cssVar("--bm-idle", "#a1a1aa"),
    stroke: cssVar("--bm-surface", "#ffffff"),
  };
}

function storeSourceLayer(): { "source-layer": string } | Record<string, never> {
  return getDemoStoresGeoJson() ? {} : { "source-layer": "stores" };
}

/** Soft density blot when zoomed out past city level — other cities stay visible without pin clutter. */
function addHeatLayer(map: MapLibreMap) {
  if (map.getLayer(STORE_HEAT_LAYER)) return;
  const accent = cssVar("--bm-success", "#14a44d");
  map.addLayer({
    id: STORE_HEAT_LAYER,
    type: "heatmap",
    source: STORE_SOURCE,
    ...storeSourceLayer(),
    maxzoom: HEAT_MAX_ZOOM,
    paint: {
      "heatmap-weight": 1,
      "heatmap-intensity": ["interpolate", ["linear"], ["zoom"], 5, 0.35, 8, 0.7, 10, 1.1],
      "heatmap-radius": ["interpolate", ["linear"], ["zoom"], 5, 12, 8, 18, 10, 28],
      "heatmap-opacity": ["interpolate", ["linear"], ["zoom"], 9.2, 0.85, HEAT_MAX_ZOOM, 0],
      "heatmap-color": [
        "interpolate",
        ["linear"],
        ["heatmap-density"],
        0,
        "rgba(20,164,77,0)",
        0.15,
        "rgba(20,164,77,0.18)",
        0.4,
        "rgba(20,164,77,0.45)",
        0.7,
        accent,
        1,
        accent,
      ],
    },
  });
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
            minzoom: 5,
            maxzoom: 14,
            // feature-state is keyed by storeId, so the polled feed recolours markers without reloading tiles.
            promoteId: "storeId",
          },
    );
  }
  addHeatLayer(map);
  if (!map.getLayer(STORE_LAYER)) {
    const c = statusColors();
    map.addLayer({
      id: STORE_LAYER,
      type: "circle",
      source: STORE_SOURCE,
      ...storeSourceLayer(),
      minzoom: PIN_MIN_ZOOM,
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
        // Zwrotka pins: status-coloured discs with a white ring; the bottle glyph sits on top.
        "circle-radius": PIN_RADIUS_START,
        "circle-stroke-color": c.stroke,
        "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], PIN_MIN_ZOOM, 2, 14, 3],
        "circle-opacity": ["interpolate", ["linear"], ["zoom"], PIN_MIN_ZOOM, 0, 10.6, 1],
        "circle-stroke-opacity": ["interpolate", ["linear"], ["zoom"], PIN_MIN_ZOOM, 0, 10.6, 1],
      },
    });
  }
  addGlyphLayer(map);
  growPins(map);
}

/** Readable from city zoom — no need to push past ~14 for usable pins. */
const PIN_RADIUS = [
  "interpolate",
  ["linear"],
  ["zoom"],
  PIN_MIN_ZOOM,
  7,
  12,
  12,
  14,
  15,
  16,
  18,
] as const;
const PIN_RADIUS_START = [
  "interpolate",
  ["linear"],
  ["zoom"],
  PIN_MIN_ZOOM,
  2,
  12,
  3,
  14,
  4,
  16,
  5,
] as unknown as number;

/** Pins scale in once their layer is added (paint transition); skipped with reduced motion. */
function growPins(map: MapLibreMap) {
  if (typeof map.setPaintProperty !== "function") return;
  const reduce =
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  map.setPaintProperty(STORE_LAYER, "circle-radius-transition", { duration: reduce ? 0 : 360, delay: 0 });
  requestAnimationFrame(() => {
    if (map.getLayer(STORE_LAYER)) map.setPaintProperty(STORE_LAYER, "circle-radius", PIN_RADIUS as never);
    if (map.getLayer(STORE_GLYPH_LAYER)) {
      map.setPaintProperty(STORE_GLYPH_LAYER, "icon-opacity-transition", {
        duration: reduce ? 0 : 360,
        delay: 120,
      });
      map.setPaintProperty(STORE_GLYPH_LAYER, "icon-opacity", 1);
    }
  });
}

/** White bottle outline (the ui-app `bottle` icon path) rendered to an image for the pins. */
function bottleGlyph(): { width: number; height: number; data: Uint8ClampedArray } | null {
  if (typeof document === "undefined") return null;
  const ratio = 2;
  const css = 18;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = css * ratio;
  let ctx: CanvasRenderingContext2D | null = null;
  try {
    ctx = canvas.getContext("2d");
  } catch {
    return null;
  }
  if (!ctx || typeof Path2D === "undefined") return null;
  ctx.scale((css * ratio) / 24, (css * ratio) / 24);
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 2.2;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.stroke(
    new Path2D(
      "M8 2h8M9 2v2.8a4 4 0 0 1-.67 2.2l-.66 1A4 4 0 0 0 7 10.2V20a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2v-9.8a4 4 0 0 0-.67-2.2l-.66-1A4 4 0 0 1 15 4.8V2",
    ),
  );
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  return { width: img.width, height: img.height, data: img.data };
}

function addGlyphLayer(map: MapLibreMap) {
  // Older/mocked map objects without image support just keep the coloured discs.
  if (typeof map.addImage !== "function" || typeof map.hasImage !== "function") return;
  if (!map.hasImage(GLYPH_IMAGE)) {
    const glyph = bottleGlyph();
    if (!glyph) return;
    map.addImage(GLYPH_IMAGE, glyph, { pixelRatio: 2 });
  }
  if (!map.getLayer(STORE_GLYPH_LAYER)) {
    map.addLayer({
      id: STORE_GLYPH_LAYER,
      type: "symbol",
      source: STORE_SOURCE,
      ...storeSourceLayer(),
      minzoom: 12,
      layout: {
        "icon-image": GLYPH_IMAGE,
        "icon-size": ["interpolate", ["linear"], ["zoom"], 12, 0.55, 14, 0.9, 16, 1],
        "icon-allow-overlap": true,
        "icon-ignore-placement": true,
      },
      paint: { "icon-opacity": 0 },
    });
  }
}

function applyFilter(map: MapLibreMap, filter: FilterSpecification | null) {
  for (const layer of [STORE_HEAT_LAYER, STORE_LAYER, STORE_GLYPH_LAYER]) {
    if (map.getLayer(layer)) map.setFilter(layer, filter);
  }
}

/**
 * MapLibre GL JS map: basemap style (light/dark) + store points from the CDN vector tiles,
 * coloured through feature-state joined from the polled status feed (spec pwa-client "Map in the browser").
 */
export const StoreMap = forwardRef<StoreMapHandle, StoreMapProps>(function StoreMap(
  {
    initialCenter,
    initialZoom,
    feed,
    filters,
    extraFilters,
    selected,
    user,
    onSelect,
    onMoveEnd,
    onUserInteract,
    preview,
  },
  ref,
) {
  const { resolved: theme } = useTheme();
  const container = useRef<HTMLDivElement>(null);
  const [mapFailed, setMapFailed] = useState(false);
  const mapRef = useRef<MapLibreMap | null>(null);
  const applied = useRef(new Map<string, DisplayStatus>());
  const feedRef = useRef(feed);
  feedRef.current = feed;
  const filterRef = useRef<FilterSpecification | null>(null);
  const handlers = useRef({ onSelect, onMoveEnd, onUserInteract });
  handlers.current = { onSelect, onMoveEnd, onUserInteract };

  const pinEl = useMemo(() => document.createElement("div"), []);
  const userEl = useMemo(() => {
    const el = document.createElement("div");
    el.className = "user-dot";
    el.setAttribute("aria-label", "Twoja lokalizacja");
    return el;
  }, []);

  useImperativeHandle(ref, () => ({
    flyTo: (p, zoom = 15, offset) =>
      mapRef.current?.flyTo({ center: [p.lng, p.lat], zoom, duration: 600, ...(offset ? { offset } : {}) }),
    center: () => {
      const c = mapRef.current?.getCenter();
      return c ? { lat: c.lat, lng: c.lng } : null;
    },
    zoom: () => mapRef.current?.getZoom?.() ?? null,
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
        zoom: initialZoom ?? (preview ? 16 : config.initialZoom),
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
      if (filterRef.current) applyFilter(map, filterRef.current);
      syncFeatureState();
    });
    map.on("sourcedata", (e) => {
      if (e.sourceId === STORE_SOURCE && e.isSourceLoaded) syncFeatureState();
    });
    map.on("moveend", () => {
      const c = map.getCenter();
      handlers.current.onMoveEnd?.({ lat: c.lat, lng: c.lng }, map.getZoom?.() ?? 14);
    });
    if (!preview) {
      const onClick = (e: MapLayerMouseEvent) => {
        const f = e.features?.[0];
        const props = (f?.properties ?? {}) as StoreTileProps;
        if (!f || props.storeId == null || f.geometry.type !== "Point") return;
        const [lng, lat] = f.geometry.coordinates as [number, number];
        handlers.current.onSelect?.(String(props.storeId), { lat, lng });
      };
      // User-initiated moves carry the DOM event; our own flyTo/easeTo do not.
      const userMove = (e: { originalEvent?: unknown }) => {
        if (e.originalEvent) handlers.current.onUserInteract?.();
      };
      map.on("dragstart", userMove);
      map.on("zoomstart", userMove);
      map.on("click", (e: MapLayerMouseEvent) => {
        const layers = [STORE_LAYER, STORE_GLYPH_LAYER].filter((l) => map.getLayer(l));
        const hit = layers.length ? map.queryRenderedFeatures(e.point, { layers }) : [];
        if (hit.length === 0) handlers.current.onUserInteract?.();
      });
      for (const layer of [STORE_LAYER, STORE_GLYPH_LAYER]) {
        map.on("click", layer, onClick);
        map.on("mouseenter", layer, () => (map.getCanvas().style.cursor = "pointer"));
        map.on("mouseleave", layer, () => (map.getCanvas().style.cursor = ""));
      }
    }
    return () => {
      map.remove();
      mapRef.current = null;
    };
    // The map is created once; later prop changes are applied by the effects below.
  }, []);

  // Light/dark basemap follows the theme. Compared with the applied theme (not a first-run flag)
  // so React StrictMode's double effects don't reload the style; `diff: false` makes MapLibre
  // fire "style.load" again, which re-adds the store layers.
  const appliedTheme = useRef(theme);
  useEffect(() => {
    if (appliedTheme.current === theme) return;
    appliedTheme.current = theme;
    mapRef.current?.setStyle(config.mapStyleUrl(theme), { diff: false });
  }, [theme]);

  // Feed changes recolour markers through feature-state.
  useEffect(() => {
    syncFeatureState();
  }, [feed]);

  // Filters: accepts / open24h by tile properties; "Działa teraz" by the feed's working machines.
  const extraKey = JSON.stringify(extraFilters ?? {});
  useEffect(() => {
    const expr = mapFilterExpression(
      filters,
      filters.includes("works_now") ? workingMachineIds(feed) : [],
      extraFilters,
    );
    filterRef.current = (expr as unknown as FilterSpecification | undefined) ?? null;
    const map = mapRef.current;
    if (map) applyFilter(map, filterRef.current);
    // extraFilters is compared by value (extraKey).
  }, [filters, feed, extraKey]);

  // Selected store callout.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !selected) return;
    const marker = new Marker({ element: pinEl, anchor: "bottom", offset: [0, -24] })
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
            selected.walkMin != null || selected.chain !== undefined ? (
              <button
                type="button"
                className="store-pin"
                aria-label={`Pokaż na mapie: ${selected.chain || "Butelkomat"}${
                  selected.status ? `, ${statusLabel(selected.status)}` : ""
                }`}
                // Tapping the callout zooms to and opens that machine; it must not reach the map,
                // whose empty-spot tap would collapse the sheet.
                onPointerDown={(e) => e.stopPropagation()}
                onMouseDown={(e) => e.stopPropagation()}
                onTouchStart={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  if (!preview) handlers.current.onSelect?.(selected.storeId, selected.location);
                }}
              >
                <span className="store-pin__letter" style={chainTileStyle(selected.chain)}>
                  {selected.chain ? chainLetter(selected.chain) : <Icon name="bottle" size={15} />}
                </span>
                <span className="store-pin__label">
                  {selected.chain || "Butelkomat"}
                  {selected.status ? ` · ${statusLabel(selected.status)}` : ""}
                </span>
                {selected.walkMin != null ? (
                  <span className="store-pin__walk">
                    <Icon name="zap" size={13} fill="currentColor" />
                    {selected.walkMin} min
                  </span>
                ) : null}
              </button>
            ) : (
              <div className="store-pin store-pin--dot" aria-hidden="true" />
            ),
            pinEl,
          )
        : null}
    </>
  );
});
