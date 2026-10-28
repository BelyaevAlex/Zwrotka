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
}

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
  machines: { id: string; accepts: ContainerType[] }[];
}

/** minLng, minLat, maxLng, maxLat */
export type BBox = [number, number, number, number];
