import { distanceM, type LatLng } from "@bottlemap/domain";
import type { Redis } from "ioredis";
import type { ModuleContext } from "../../context";
import type { CatalogRepository } from "./repository";
import type { BBox, CachedStore } from "./types";

export const KEYS = {
  stores: "catalog:stores",
  machines: "catalog:machines",
  geo: "catalog:geo",
  tileVersion: "tiles:stores:version",
} as const;

export interface GeoHit {
  id: string;
  distanceM: number;
}

/** Spatial index of active stores (Redis GEO in production). */
export interface GeoIndex {
  replaceAll(points: { id: string; location: LatLng }[]): Promise<void>;
  add(id: string, location: LatLng): Promise<void>;
  remove(id: string): Promise<void>;
  /** Nearest first. */
  nearby(center: LatLng, radiusM: number, count: number): Promise<GeoHit[]>;
  /** Ids inside the box, nearest to the box centre first. */
  within(bbox: BBox, count: number): Promise<string[]>;
  size(): Promise<number>;
}

export class RedisGeoIndex implements GeoIndex {
  constructor(
    private readonly redis: Redis,
    private readonly key: string = KEYS.geo,
  ) {}

  async replaceAll(points: { id: string; location: LatLng }[]): Promise<void> {
    if (points.length === 0) {
      await this.redis.del(this.key);
      return;
    }
    const tmp = `${this.key}:building:${process.pid}:${Date.now()}`;
    for (let i = 0; i < points.length; i += 1000) {
      const args = points.slice(i, i + 1000).flatMap((p) => [p.location.lng, p.location.lat, p.id]);
      await this.redis.call("GEOADD", tmp, ...args);
    }
    await this.redis.rename(tmp, this.key);
  }

  async add(id: string, p: LatLng): Promise<void> {
    await this.redis.call("GEOADD", this.key, p.lng, p.lat, id);
  }

  async remove(id: string): Promise<void> {
    await this.redis.zrem(this.key, id);
  }

  async nearby(center: LatLng, radiusM: number, count: number): Promise<GeoHit[]> {
    const res = (await this.redis.call(
      "GEOSEARCH",
      this.key,
      "FROMLONLAT",
      center.lng,
      center.lat,
      "BYRADIUS",
      radiusM,
      "m",
      "ASC",
      "COUNT",
      count,
      "WITHDIST",
    )) as [string, string][];
    return res.map(([id, d]) => ({ id, distanceM: Number(d) }));
  }

  async within([minLng, minLat, maxLng, maxLat]: BBox, count: number): Promise<string[]> {
    const center = { lat: (minLat + maxLat) / 2, lng: (minLng + maxLng) / 2 };
    const width = distanceM({ lat: center.lat, lng: minLng }, { lat: center.lat, lng: maxLng });
    const height = distanceM({ lat: minLat, lng: center.lng }, { lat: maxLat, lng: center.lng });
    const res = (await this.redis.call(
      "GEOSEARCH",
      this.key,
      "FROMLONLAT",
      center.lng,
      center.lat,
      "BYBOX",
      Math.max(1, width * 1.01),
      Math.max(1, height * 1.01),
      "m",
      "ASC",
      "COUNT",
      count,
      "WITHCOORD",
    )) as [string, [string, string]][];
    return res
      .filter(([, [lng, lat]]) => {
        const x = Number(lng);
        const y = Number(lat);
        return x >= minLng && x <= maxLng && y >= minLat && y <= maxLat;
      })
      .map(([id]) => id);
  }

  async size(): Promise<number> {
    return this.redis.zcard(this.key);
  }
}

/** In-process index with the same semantics, for tests (ioredis-mock has no GEO commands). */
export class MemoryGeoIndex implements GeoIndex {
  private readonly points = new Map<string, LatLng>();

  async replaceAll(points: { id: string; location: LatLng }[]): Promise<void> {
    this.points.clear();
    for (const p of points) this.points.set(p.id, p.location);
  }

  async add(id: string, location: LatLng): Promise<void> {
    this.points.set(id, location);
  }

  async remove(id: string): Promise<void> {
    this.points.delete(id);
  }

  async nearby(center: LatLng, radiusM: number, count: number): Promise<GeoHit[]> {
    return [...this.points]
      .map(([id, p]) => ({ id, distanceM: distanceM(center, p) }))
      .filter((h) => h.distanceM <= radiusM)
      .sort((a, b) => a.distanceM - b.distanceM)
      .slice(0, count);
  }

  async within([minLng, minLat, maxLng, maxLat]: BBox, count: number): Promise<string[]> {
    const center = { lat: (minLat + maxLat) / 2, lng: (minLng + maxLng) / 2 };
    return [...this.points]
      .filter(([, p]) => p.lng >= minLng && p.lng <= maxLng && p.lat >= minLat && p.lat <= maxLat)
      .sort(([, a], [, b]) => distanceM(center, a) - distanceM(center, b))
      .slice(0, count)
      .map(([id]) => id);
  }

  async size(): Promise<number> {
    return this.points.size;
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (id: string) => UUID.test(id);

/**
 * Redis read model of the active catalog (design D4/D10): the read path does not touch Postgres
 * except to backfill a cold cache. Kept fresh by the `catalog.*` consumer and an hourly rebuild.
 */
export class CatalogReadModel {
  constructor(
    private readonly redis: Redis,
    readonly geo: GeoIndex,
    private readonly repo: CatalogRepository,
  ) {}

  async getStores(ids: string[]): Promise<Map<string, CachedStore>> {
    const out = new Map<string, CachedStore>();
    const wanted = [...new Set(ids)].filter(isUuid);
    if (wanted.length === 0) return out;
    const raw = await this.redis.hmget(KEYS.stores, ...wanted);
    const misses: string[] = [];
    wanted.forEach((id, i) => {
      const v = raw[i];
      if (v) out.set(id, JSON.parse(v) as CachedStore);
      else misses.push(id);
    });
    if (misses.length > 0) {
      const loaded = await this.repo.storesByIds(misses);
      if (loaded.length > 0) await this.write(loaded);
      for (const s of loaded) out.set(s.id, s);
    }
    return out;
  }

  async getStore(id: string): Promise<CachedStore | null> {
    return (await this.getStores([id])).get(id) ?? null;
  }

  async storeIdForMachine(machineId: string): Promise<string | null> {
    if (!isUuid(machineId)) return null;
    const cached = await this.redis.hget(KEYS.machines, machineId);
    if (cached) return cached;
    const storeId = await this.repo.machineStoreId(machineId);
    if (storeId) await this.redis.hset(KEYS.machines, machineId, storeId);
    return storeId;
  }

  /** Re-reads stores from Postgres; inactive or missing ones are dropped from the read model. */
  async refreshStores(ids: string[]): Promise<void> {
    const loaded = await this.repo.storesByIds(ids.filter(isUuid));
    const found = new Set(loaded.map((s) => s.id));
    if (loaded.length > 0) await this.write(loaded);
    for (const id of ids) if (!found.has(id)) await this.removeStore(id);
  }

  /** Full rebuild from Postgres. */
  async rebuild(): Promise<number> {
    const stores = await this.repo.listActiveStores();
    await this.write(stores, false);
    await this.geo.replaceAll(stores.map((s) => ({ id: s.id, location: s.location })));
    const keep = new Set(stores.map((s) => s.id));
    const stale = (await this.redis.hkeys(KEYS.stores)).filter((id) => !keep.has(id));
    if (stale.length > 0) await this.redis.hdel(KEYS.stores, ...stale);
    return stores.length;
  }

  async bumpTileVersion(): Promise<number> {
    return this.redis.incr(KEYS.tileVersion);
  }

  async tileVersion(): Promise<string> {
    return (await this.redis.get(KEYS.tileVersion)) ?? "0";
  }

  private async removeStore(id: string): Promise<void> {
    const raw = await this.redis.hget(KEYS.stores, id);
    if (raw) {
      const machineIds = (JSON.parse(raw) as CachedStore).machines.map((m) => m.id);
      if (machineIds.length > 0) await this.redis.hdel(KEYS.machines, ...machineIds);
    }
    await this.redis.hdel(KEYS.stores, id);
    await this.geo.remove(id);
  }

  private async write(stores: CachedStore[], indexGeo = true): Promise<void> {
    for (let i = 0; i < stores.length; i += 500) {
      const batch = stores.slice(i, i + 500);
      const pipeline = this.redis.pipeline();
      pipeline.hset(KEYS.stores, Object.fromEntries(batch.map((s) => [s.id, JSON.stringify(s)])));
      const machines = batch.flatMap((s) => s.machines.map((m) => [m.id, s.id] as const));
      if (machines.length > 0) pipeline.hset(KEYS.machines, Object.fromEntries(machines));
      await pipeline.exec();
      if (indexGeo) for (const s of batch) await this.geo.add(s.id, s.location);
    }
  }
}

/** Read models per runtime, so `status` can resolve tile → machines without duplicating state. */
const registry = new WeakMap<ModuleContext, CatalogReadModel>();
export const registerReadModel = (ctx: ModuleContext, model: CatalogReadModel) => registry.set(ctx, model);
export const readModelOf = (ctx: ModuleContext): CatalogReadModel | undefined => registry.get(ctx);
