import type { MachineHistory, MachineStatus } from "@bottlemap/contracts";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { ModuleContext } from "../../context";
import { audienceOf, requireClient, requireUser } from "../../http/auth";
import { ApiError, notFound } from "../../http/errors";
import { parseTile, readModelOf, tileBBox } from "../catalog";
import { buildFeed, feedCacheControl } from "./feed";
import { buildHistory, historyWindow } from "./history";
import { streamStatuses, type LiveHub } from "./live";
import type { StatusRepository } from "./repository";
import { STATUS_KEYS, type StatusStore } from "./store";

const HISTORY_CACHE_S = 60;
const STATUS_CACHE_CONTROL = "public, max-age=10, stale-while-revalidate=20";

const shapeFor =
  (ctx: ModuleContext, request: FastifyRequest) =>
  (status: MachineStatus): MachineStatus =>
    ctx.services.redistribution?.filterStatus(status, audienceOf(request)) ?? status;

const unknownStatus = (machineId: string, now: Date): MachineStatus => ({
  machineId,
  status: "UNKNOWN",
  confidence: 0,
  queue: false,
  sources: [],
  computedAt: now.toISOString(),
});

export function registerStatusRoutes(
  app: FastifyInstance,
  ctx: ModuleContext,
  store: StatusStore,
  repo: StatusRepository,
  hub: LiveHub,
): void {
  /** Current status, UNKNOWN for a catalogued machine without one, or 404. */
  async function currentStatus(machineId: string): Promise<MachineStatus> {
    const stored = await store.get(machineId);
    if (stored) return stored.status;
    const machine = await ctx.services.catalog?.getMachine(machineId);
    if (!machine) throw notFound("Machine");
    return unknownStatus(machineId, ctx.now());
  }

  app.get<{ Querystring: { tile?: string } }>(
    "/v1/status-feed",
    {
      preHandler: requireClient,
      schema: {
        querystring: {
          type: "object",
          properties: { tile: { type: "string", pattern: "^[0-9]+/[0-9]+/[0-9]+$" } },
        },
      },
    },
    async (request, reply) => {
      let machineIds: string[] | undefined;
      if (request.query.tile) {
        const tile = parseTile(request.query.tile);
        if (!tile) throw new ApiError(400, "VALIDATION_ERROR", "Invalid tile");
        const model = readModelOf(ctx);
        const storeIds = model ? await model.geo.within(tileBBox(...tile), 100_000) : [];
        const byStore = (await ctx.services.catalog?.machineIdsForStores(storeIds)) ?? new Map();
        machineIds = [...byStore.values()].flat();
      }
      const feed = await buildFeed(ctx.redis, store, ctx.now(), machineIds);
      reply.header("ETag", feed.etag).header("Cache-Control", feedCacheControl(ctx.config.STATUS_FEED_TTL_S));
      const inm = request.headers["if-none-match"];
      if (inm && inm.split(",").some((t) => t.trim().replace(/^W\//, "") === feed.etag)) {
        return reply.status(304).send();
      }
      return feed.body;
    },
  );

  app.get<{ Params: { machineId: string } }>(
    "/v1/machines/:machineId/status",
    { preHandler: requireClient },
    async (request, reply) => {
      const status = await currentStatus(request.params.machineId);
      reply.header("Cache-Control", STATUS_CACHE_CONTROL);
      return shapeFor(ctx, request)(status);
    },
  );

  app.get<{ Params: { machineId: string }; Querystring: { window: "24h" } }>(
    "/v1/machines/:machineId/history",
    {
      preHandler: requireClient,
      schema: {
        querystring: {
          type: "object",
          properties: { window: { type: "string", enum: ["24h"], default: "24h" } },
        },
      },
    },
    async (request, reply) => {
      const { machineId } = request.params;
      reply.header("Cache-Control", `public, max-age=${HISTORY_CACHE_S}`);
      const cached = await ctx.redis.get(STATUS_KEYS.history(machineId));
      if (cached) return JSON.parse(cached) as MachineHistory;
      await currentStatus(machineId); // 404 for unknown machines
      const now = ctx.now();
      const { from, to } = historyWindow(now);
      const [hourly, counts, before] = await Promise.all([
        repo.hourly(machineId, from, to),
        repo.reportCounts(machineId, from, to),
        repo.statusBefore(machineId, from),
      ]);
      const history = buildHistory(machineId, now, hourly, counts, before);
      await ctx.redis.set(STATUS_KEYS.history(machineId), JSON.stringify(history), "EX", HISTORY_CACHE_S);
      return history;
    },
  );

  app.get<{ Params: { machineId: string } }>(
    "/v1/machines/:machineId/events",
    { preHandler: requireClient },
    async (request, reply) => {
      const status = await currentStatus(request.params.machineId);
      await streamStatuses(request, reply, hub, [status.machineId], [status], shapeFor(ctx, request));
    },
  );

  app.get("/v1/me/events", { preHandler: requireUser }, async (request, reply) => {
    const machineIds = await repo.favouriteMachineIds(request.user!.id);
    const initial = [...(await store.getMany(machineIds)).values()];
    await streamStatuses(request, reply, hub, machineIds, initial, shapeFor(ctx, request));
  });
}
