import type { MachineStatus, StoreSummary } from "@bottlemap/contracts";
import type { LatLng } from "@bottlemap/domain";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { ModuleContext } from "../../context";
import { audienceOf, requireClient } from "../../http/auth";
import { ApiError, notFound } from "../../http/errors";
import type { CatalogReadModel } from "./read-model";
import type { CatalogRepository } from "./repository";
import { matchesFilters, parseFilters, toDetail, toSummary, type StoreFilter } from "./summaries";
import { TILE_CACHE_CONTROL, isValidTile, tileCacheKey } from "./tiles";
import type { BBox, CachedStore } from "./types";

const FILTERS = {
  type: "string",
  pattern: "^(works_now|can|glass|open_24h)(,(works_now|can|glass|open_24h))*$",
};
const LIMIT = { type: "integer", minimum: 1, maximum: 200, default: 20 };
const LAT = { type: "number", minimum: -90, maximum: 90 };
const LNG = { type: "number", minimum: -180, maximum: 180 };

/** Radius for nearby queries; the list is about walking distance, but sparse areas still get results. */
const NEARBY_RADIUS_M = 50_000;
const LIST_CACHE_CONTROL = "public, max-age=15, stale-while-revalidate=30";

export const shapeFor =
  (ctx: ModuleContext, request: FastifyRequest) =>
  (status: MachineStatus): MachineStatus =>
    ctx.services.redistribution?.filterStatus(status, audienceOf(request)) ?? status;

async function statusesFor(ctx: ModuleContext, stores: Iterable<CachedStore>) {
  const ids = [...stores].flatMap((s) => s.machines.map((m) => m.id));
  if (ids.length === 0 || !ctx.services.status) return new Map<string, MachineStatus>();
  return ctx.services.status.getMany(ids);
}

export function parseBBox(value: string): BBox | null {
  const parts = value.split(",").map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n))) return null;
  const [minLng, minLat, maxLng, maxLat] = parts as BBox;
  if (minLng >= maxLng || minLat >= maxLat) return null;
  return [minLng, minLat, maxLng, maxLat];
}

export function registerCatalogRoutes(
  app: FastifyInstance,
  ctx: ModuleContext,
  model: CatalogReadModel,
  repo: CatalogRepository,
): void {
  /** Builds summaries for ordered store ids, applies filters and the limit. */
  async function summaries(
    request: FastifyRequest,
    ordered: { id: string; distanceM?: number }[],
    filters: StoreFilter[],
    limit: number,
    origin?: LatLng,
  ): Promise<StoreSummary[]> {
    const stores = await model.getStores(ordered.map((o) => o.id));
    const statuses = await statusesFor(ctx, stores.values());
    const now = ctx.now();
    const shape = shapeFor(ctx, request);
    const out: StoreSummary[] = [];
    for (const o of ordered) {
      const store = stores.get(o.id);
      if (!store) continue;
      const summary = toSummary(store, { now, statuses, shape, origin, distanceM: o.distanceM });
      if (matchesFilters(summary, filters)) out.push(summary);
      if (out.length >= limit) break;
    }
    return out;
  }

  app.get<{
    Querystring: { bbox?: string; filters?: string; q?: string; lat?: number; lng?: number; limit: number };
  }>(
    "/v1/stores",
    {
      preHandler: requireClient,
      schema: {
        querystring: {
          type: "object",
          properties: {
            bbox: { type: "string", pattern: "^-?[0-9.]+,-?[0-9.]+,-?[0-9.]+,-?[0-9.]+$" },
            filters: FILTERS,
            q: { type: "string", minLength: 2, maxLength: 100 },
            lat: LAT,
            lng: LNG,
            limit: LIMIT,
          },
        },
      },
    },
    async (request, reply) => {
      const { bbox, q, lat, lng, limit } = request.query;
      const filters = parseFilters(request.query.filters);
      const origin = lat !== undefined && lng !== undefined ? { lat, lng } : undefined;
      const candidates = Math.min(1000, limit * 5);
      let ordered: { id: string }[];
      if (q) {
        ordered = (await repo.searchStores(q.trim(), origin ?? null, candidates)).map((id) => ({ id }));
        if (bbox) {
          const box = parseBBox(bbox);
          if (!box) throw new ApiError(400, "VALIDATION_ERROR", "Invalid bbox");
          const inside = new Set(await model.geo.within(box, 10_000));
          ordered = ordered.filter((o) => inside.has(o.id));
        }
      } else if (bbox) {
        const box = parseBBox(bbox);
        if (!box) throw new ApiError(400, "VALIDATION_ERROR", "Invalid bbox");
        ordered = (await model.geo.within(box, filters.length > 0 ? candidates : limit)).map((id) => ({
          id,
        }));
      } else {
        throw new ApiError(400, "VALIDATION_ERROR", "Either bbox or q is required");
      }
      reply.header("Cache-Control", LIST_CACHE_CONTROL);
      return { items: await summaries(request, ordered, filters, limit, origin) };
    },
  );

  app.get<{ Querystring: { lat: number; lng: number; filters?: string; limit: number } }>(
    "/v1/stores/nearby",
    {
      preHandler: requireClient,
      schema: {
        querystring: {
          type: "object",
          required: ["lat", "lng"],
          properties: { lat: LAT, lng: LNG, filters: FILTERS, limit: LIMIT },
        },
      },
    },
    async (request, reply) => {
      const { lat, lng, limit } = request.query;
      const filters = parseFilters(request.query.filters);
      const center = { lat, lng };
      let want = filters.length > 0 ? Math.max(limit * 3, 30) : limit;
      let items: StoreSummary[] = [];
      const coldIndex = (await model.geo.size()) === 0;
      for (let attempt = 0; attempt < 4; attempt++) {
        const hits = coldIndex
          ? await repo.nearbyStores(center, want)
          : await model.geo.nearby(center, NEARBY_RADIUS_M, want);
        items = await summaries(request, hits, filters, limit, center);
        if (items.length >= limit || hits.length < want) break;
        want *= 4;
      }
      reply.header("Cache-Control", "private, max-age=15");
      return { items };
    },
  );

  app.get<{ Params: { storeId: string } }>(
    "/v1/stores/:storeId",
    { preHandler: requireClient },
    async (request, reply) => {
      const store = await model.getStore(request.params.storeId);
      if (!store) throw notFound("Store");
      const statuses = await statusesFor(ctx, [store]);
      reply.header("Cache-Control", LIST_CACHE_CONTROL);
      return toDetail(store, { now: ctx.now(), statuses, shape: shapeFor(ctx, request) });
    },
  );

  // Store points as Mapbox Vector Tiles (design D10). Public and CDN-cached: points change rarely and
  // carry no status; the cache key includes a version bumped by catalog events.
  app.get<{ Params: { z: string; x: string; y: string } }>(
    "/tiles/stores/:z/:x/:y.mvt",
    async (request, reply) => {
      const [z, x, y] = [request.params.z, request.params.x, request.params.y].map(Number) as [
        number,
        number,
        number,
      ];
      if (!isValidTile(z, x, y)) throw new ApiError(400, "VALIDATION_ERROR", "Invalid tile coordinates");
      const version = await model.tileVersion();
      const etag = `"stores-v${version}"`;
      reply.header("Cache-Control", TILE_CACHE_CONTROL).header("ETag", etag);
      if (request.headers["if-none-match"] === etag) return reply.status(304).send();
      const key = tileCacheKey(version, z, x, y);
      let tile = await ctx.redis.getBuffer(key);
      if (!tile) {
        tile = await repo.tile(z, x, y);
        await ctx.redis.set(key, tile, "EX", 86_400);
      }
      return reply.type("application/vnd.mapbox-vector-tile").send(tile);
    },
  );
}
