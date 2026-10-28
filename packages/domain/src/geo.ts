import type { LatLng } from "./models";

const EARTH_RADIUS_M = 6_371_000;
const WALK_SPEED_M_PER_MIN = 80; // ~4.8 km/h
const STREET_DETOUR_FACTOR = 1.25; // straight line → street network

const rad = (deg: number) => (deg * Math.PI) / 180;

export function distanceM(a: LatLng, b: LatLng): number {
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(h));
}

/** Estimated walking time in whole minutes (at least 1). */
export function walkMinutes(straightLineM: number): number {
  return Math.max(1, Math.round((straightLineM * STREET_DETOUR_FACTOR) / WALK_SPEED_M_PER_MIN));
}

/** Rounds coordinates to 3 decimals (~100 m) for storage after validation. */
export function coarsen(p: LatLng): LatLng {
  return { lat: Math.round(p.lat * 1000) / 1000, lng: Math.round(p.lng * 1000) / 1000 };
}
