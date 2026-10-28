import type { ContainerType, LatLng, OpeningHours } from "@bottlemap/domain";

/** Internal store as produced by ingest (no upstream shapes). */
export interface StoreInput {
  externalId: string;
  name: string;
  address: string;
  city: string;
  district: string | null;
  location: LatLng;
  openingHours: OpeningHours;
  /** Where the location comes from; defaults to "zabka". */
  source?: CatalogSource;
  /** Brand or operator of the shop (e.g. "Lidl"); null when unknown. */
  chain?: string | null;
  /** False when the source has no usable opening hours; defaults to true. */
  hoursKnown?: boolean;
}

export type CatalogSource = "zabka" | "osm";

export interface MachineInput {
  externalId: string;
  storeExternalId: string;
  accepts: ContainerType[];
}

/** Read-model record for one active store, cached in Redis (`catalog:stores`). */
export interface CachedStore {
  id: string;
  name: string;
  address: string;
  city: string;
  district: string | null;
  location: LatLng;
  openingHours: OpeningHours;
  open24h: boolean;
  /** Brand/operator as stored (`stores.chain`); missing or null when unknown. */
  chain?: string | null;
  /** Missing means true (older cache entries and Żabka stores). */
  hoursKnown?: boolean;
  machines: { id: string; accepts: ContainerType[] }[];
}

/** minLng, minLat, maxLng, maxLat */
export type BBox = [number, number, number, number];
