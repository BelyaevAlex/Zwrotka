import type { LatLng } from "@bottlemap/domain";
import type { Sql } from "../../db";
import type { CachedStore } from "./types";

/** Read-side SQL owned by the catalog (kept small so the logic around it is unit-testable). */
export interface CatalogRepository {
  storesByIds(ids: string[]): Promise<CachedStore[]>;
  listActiveStores(): Promise<CachedStore[]>;
  machineStoreId(machineId: string): Promise<string | null>;
  /** Store ids matching street/address text, by relevance then by distance from `near`. */
  searchStores(q: string, near: LatLng | null, limit: number): Promise<string[]>;
  /** PostGIS fallback when the Redis GEO index is empty (cold start). */
  nearbyStores(center: LatLng, limit: number): Promise<{ id: string; distanceM: number }[]>;
  /** Mapbox Vector Tile of active stores (layer "stores"). */
  tile(z: number, x: number, y: number): Promise<Buffer>;
}

interface StoreRow {
  id: string;
  name: string;
  address: string;
  city: string;
  district: string | null;
  lat: number;
  lng: number;
  openingHours: CachedStore["openingHours"];
  open24h: boolean;
  hoursKnown: boolean;
  source: string | null;
  chain: string | null;
  machines: CachedStore["machines"];
}

const toCached = (r: StoreRow): CachedStore => ({
  id: r.id,
  name: r.name,
  address: r.address,
  city: r.city,
  district: r.district,
  location: { lat: r.lat, lng: r.lng },
  openingHours: r.openingHours,
  open24h: r.open24h,
  ...(r.hoursKnown === false ? { hoursKnown: false } : {}),
  // Stores from the Żabka partner feed predate the chain column.
  chain: r.chain ?? (r.source === "zabka" ? "Żabka" : null),
  machines: r.machines,
});

/** Escapes LIKE wildcards in user input. */
export const likeEscape = (q: string) => q.replace(/[\\%_]/g, (c) => `\\${c}`);

export function sqlCatalogRepository(sql: Sql): CatalogRepository {
  const select = (where: ReturnType<Sql>) => sql<StoreRow[]>`
    select s.id, s.name, s.address, s.city, s.district,
      ST_Y(s.location::geometry) as lat, ST_X(s.location::geometry) as lng,
      s.opening_hours, s.open_24h, s.hours_known, s.source, s.chain,
      coalesce((
        select json_agg(json_build_object('id', m.id, 'accepts', m.accepts) order by m.id)
        from machines m where m.store_id = s.id and m.active
      ), '[]'::json) as machines
    from stores s
    where s.active and ${where}`;

  return {
    async storesByIds(ids) {
      if (ids.length === 0) return [];
      return (await select(sql`s.id = any(${ids}::uuid[])`)).map(toCached);
    },

    async listActiveStores() {
      return (await select(sql`true`)).map(toCached);
    },

    async machineStoreId(machineId) {
      const [row] = await sql<{ storeId: string }[]>`
        select store_id from machines where id = ${machineId} and active`;
      return row?.storeId ?? null;
    },

    async searchStores(q, near, limit) {
      const text = sql`(s.address || ' ' || s.city)`;
      const distance = near
        ? sql`ST_Distance(s.location, ST_SetSRID(ST_MakePoint(${near.lng}, ${near.lat}), 4326)::geography)`
        : sql`0`;
      const rows = await sql<{ id: string }[]>`
        select s.id from stores s
        where s.active and ${text} ilike ${"%" + likeEscape(q) + "%"}
        order by round(word_similarity(${q}, ${text})::numeric, 1) desc, ${distance} asc, s.address asc
        limit ${limit}`;
      return rows.map((r) => r.id);
    },

    async nearbyStores(center, limit) {
      const point = sql`ST_SetSRID(ST_MakePoint(${center.lng}, ${center.lat}), 4326)::geography`;
      return sql<{ id: string; distanceM: number }[]>`
        select s.id, ST_Distance(s.location, ${point}) as distance_m
        from stores s where s.active
        order by s.location <-> ${point}
        limit ${limit}`;
    },

    async tile(z, x, y) {
      const [row] = await sql<{ tile: Buffer | null }[]>`
        with bounds as (select ST_TileEnvelope(${z}, ${x}, ${y}) as geom),
        features as (
          select
            ST_AsMVTGeom(ST_Transform(s.location::geometry, 3857), bounds.geom, 4096, 64, true) as geom,
            -- Property names are the client contract for the "stores" layer (apps/app map layer and filters).
            s.id::text as "storeId", s.address, s.open_24h as "open24h",
            (select m.id::text from machines m where m.store_id = s.id and m.active
             order by m.id limit 1) as "machineId",
            coalesce((select string_agg(m.id::text, ',' order by m.id)
                      from machines m where m.store_id = s.id and m.active), '') as "machineIds",
            coalesce((select string_agg(distinct a, ',')
                      from machines m, unnest(m.accepts) a where m.store_id = s.id and m.active), '') as accepts
          from stores s, bounds
          where s.active and s.location::geometry && ST_Transform(bounds.geom, 4326)
        )
        select ST_AsMVT(features.*, 'stores', 4096, 'geom') as tile from features`;
      return row?.tile ?? Buffer.alloc(0);
    },
  };
}
