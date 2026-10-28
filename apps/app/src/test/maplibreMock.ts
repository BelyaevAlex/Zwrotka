import { vi } from "vitest";

/** Minimal maplibre-gl stand-in for jsdom (no WebGL). Records calls for assertions. */
export const mapInstances: FakeMap[] = [];

export class FakeMap {
  handlers = new Map<string, ((e: unknown) => void)[]>();
  sources = new Map<string, unknown>();
  layers = new Map<string, unknown>();
  featureStates: { id: string; state: unknown }[] = [];
  filters: unknown[] = [];
  features: { properties: Record<string, unknown> }[] = [];
  options: Record<string, unknown>;
  constructor(options: Record<string, unknown>) {
    this.options = options;
    mapInstances.push(this);
  }
  on(type: string, layerOrFn: unknown, fn?: (e: unknown) => void) {
    const key = typeof layerOrFn === "string" ? `${type}:${layerOrFn}` : type;
    const cb = (fn ?? layerOrFn) as (e: unknown) => void;
    this.handlers.set(key, [...(this.handlers.get(key) ?? []), cb]);
    return this;
  }
  fire(key: string, e: unknown = {}) {
    for (const cb of this.handlers.get(key) ?? []) cb(e);
  }
  addSource(id: string, s: unknown) {
    this.sources.set(id, s);
  }
  getSource(id: string) {
    return this.sources.get(id);
  }
  addLayer(l: { id: string }) {
    this.layers.set(l.id, l);
  }
  getLayer(id: string) {
    return this.layers.get(id);
  }
  setFilter(_id: string, f: unknown) {
    this.filters.push(f);
  }
  querySourceFeatures() {
    return this.features;
  }
  /** Features "under" a click; tests set it to simulate tapping a store. */
  renderedFeatures: unknown[] = [];
  queryRenderedFeatures() {
    return this.renderedFeatures;
  }
  setFeatureState(target: { id: string }, state: unknown) {
    this.featureStates.push({ id: target.id, state });
  }
  flyTo = vi.fn();
  setStyle = vi.fn();
  getCenter() {
    return { lat: 51.76, lng: 19.46 };
  }
  getCanvas() {
    return document.createElement("canvas");
  }
  remove() {}
}

export class FakeMarker {
  constructor(public opts: unknown) {}
  setLngLat() {
    return this;
  }
  /** Puts the marker element in the document so tests can find and click it. */
  addTo() {
    const el = (this.opts as { element?: HTMLElement } | undefined)?.element;
    if (el && !el.isConnected) document.body.appendChild(el);
    return this;
  }
  remove() {
    (this.opts as { element?: HTMLElement } | undefined)?.element?.remove();
  }
}

export const maplibreModule = {
  Map: FakeMap,
  Marker: FakeMarker,
  addProtocol: vi.fn(),
};
