import type { BBox } from "./types";

export const MAX_TILE_ZOOM = 18;

/** Cache headers for store tiles: they change rarely, so the CDN keeps them long (design D10). */
export const TILE_CACHE_CONTROL = "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800";

export function isValidTile(z: number, x: number, y: number): boolean {
  if (![z, x, y].every(Number.isInteger) || z < 0 || z > MAX_TILE_ZOOM) return false;
  const n = 2 ** z;
  return x >= 0 && x < n && y >= 0 && y < n;
}

/** Parses "z/x/y" (status-feed `tile` parameter). */
export function parseTile(value: string): [number, number, number] | null {
  const parts = value.split("/").map(Number);
  if (parts.length !== 3) return null;
  const [z, x, y] = parts as [number, number, number];
  return isValidTile(z, x, y) ? [z, x, y] : null;
}

/** Web-mercator (XYZ) tile bounds in WGS84. */
export function tileBBox(z: number, x: number, y: number): BBox {
  const n = 2 ** z;
  const lng = (xx: number) => (xx / n) * 360 - 180;
  const lat = (yy: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * yy) / n))) * 180) / Math.PI;
  return [lng(x), lat(y + 1), lng(x + 1), lat(y)];
}

export const tileCacheKey = (version: string, z: number, x: number, y: number) =>
  `tiles:stores:${version}:${z}/${x}/${y}`;
