import type { Prediction } from "@bottlemap/contracts";
import { HOUR, MINUTE, type DisplayStatus } from "@bottlemap/domain";
import type { Redis } from "ioredis";
import { need, type BottleMapModule, type ModuleContext } from "../../context";
import type { Consumer } from "../../events/consumer";
import type { EventEnvelope } from "../../events/types";
import { requireClient } from "../../http/auth";
import { notFound } from "../../http/errors";
import type { CatalogService, PredictionService, StatusService } from "../../services";
import { TRACKED_HORIZON_MIN, readCalibration, resolveOutcomes, trackedOutcome } from "./outcomes";
import { predictFromProfiles, profileReader, recomputeProfiles } from "./profiles";
import { pgPredictionRepo, type NewOutcome, type PredictionRepo } from "./repo";

export interface PredictionModuleDeps {
  repo?: (ctx: ModuleContext) => PredictionRepo;
}

interface ServiceDeps {
  redis: Redis;
  catalog: () => CatalogService;
  status: () => StatusService;
  now: () => Date;
}

/** `predict(machineId, horizonMin)` served from cached profiles only (spec: refill-prediction). */
export function createPredictionService(deps: ServiceDeps): PredictionService & {
  /** Null when the machine is unknown. `current` overrides the status lookup. */
  tryPredict(machineId: string, horizonMin: number, current?: DisplayStatus): Promise<Prediction | null>;
} {
  const tryPredict = async (machineId: string, horizonMin: number, current?: DisplayStatus) => {
    const loaded = await profileReader(deps.redis, deps.catalog).load(machineId);
    if (!loaded) return null;
    const status = current ?? (await deps.status().get(machineId))?.status ?? "UNKNOWN";
    return predictFromProfiles(machineId, horizonMin, status, loaded.machine, loaded.district, deps.now());
  };
  return {
    tryPredict,
    async predict(machineId, horizonMin) {
      const p = await tryPredict(machineId, horizonMin);
      if (!p) throw notFound("Machine");
      return p;
    },
  };
}

/** Records the tracked-horizon prediction of every profiled machine for later scoring. */
async function recordPredictions(
  repo: PredictionRepo,
  deps: ServiceDeps,
  machineIds: string[],
  now: Date,
): Promise<void> {
  const reader = profileReader(deps.redis, deps.catalog);
  for (let i = 0; i < machineIds.length; i += 500) {
    const batch = machineIds.slice(i, i + 500);
    const statuses = await deps.status().getMany(batch);
    const rows: NewOutcome[] = [];
    for (const id of batch) {
      const status = statuses.get(id)?.status;
      if (status !== "FULL" && status !== "WORKING") continue;
      const loaded = await reader.load(id);
      if (!loaded) continue;
      const p = predictFromProfiles(id, TRACKED_HORIZON_MIN, status, loaded.machine, loaded.district, now);
      const row = trackedOutcome(status, p, now);
      if (row) rows.push(row);
    }
    await repo.insertOutcomes(rows);
  }
}

export const lastPredictionKey = (machineId: string) => `prediction:last:${machineId}`;
/** Minimum probability change worth a `prediction.changed` event (webhooks, A6-filtered by public-api). */
export const CHANGE_THRESHOLD = 0.05;

const differs = (a: number | null, b: number | null) =>
  (a === null) !== (b === null) || (a !== null && b !== null && Math.abs(a - b) >= CHANGE_THRESHOLD);

/** On `status.changed`, re-evaluates the cached prediction and emits `prediction.changed` if it moved. */
export function predictionChangeConsumer(
  repo: PredictionRepo,
  redis: Redis,
  service: ReturnType<typeof createPredictionService>,
): Consumer {
  return {
    group: "prediction.changes",
    types: ["status.changed"],
    async handle(event: EventEnvelope) {
      const { machineId, status } = (event as EventEnvelope<"status.changed">).payload;
      const p = await service.tryPredict(machineId, TRACKED_HORIZON_MIN, status as DisplayStatus);
      if (!p) return;
      const raw = await redis.get(lastPredictionKey(machineId));
      const last = raw ? (JSON.parse(raw) as Pick<Prediction, "pAvailable" | "pEmptied">) : null;
      if (last && !differs(last.pAvailable, p.pAvailable) && !differs(last.pEmptied, p.pEmptied)) return;
      await repo.publishChanged({
        machineId,
        horizonMin: p.horizonMin,
        pAvailable: p.pAvailable,
        pEmptied: p.pEmptied,
      });
      await redis.set(
        lastPredictionKey(machineId),
        JSON.stringify({ pAvailable: p.pAvailable, pEmptied: p.pEmptied }),
        "EX",
        7 * 24 * 3600,
      );
    },
  };
}

/** Refill prediction (spec: refill-prediction). */
export function createPredictionModule(deps: PredictionModuleDeps = {}): BottleMapModule {
  const repos = new WeakMap<ModuleContext, PredictionRepo>();
  const repoOf = (ctx: ModuleContext) => {
    let repo = repos.get(ctx);
    if (!repo) repos.set(ctx, (repo = deps.repo?.(ctx) ?? pgPredictionRepo(ctx.sql)));
    return repo;
  };
  const serviceDeps = (ctx: ModuleContext): ServiceDeps => ({
    redis: ctx.redis,
    catalog: () => need(ctx, "catalog"),
    status: () => need(ctx, "status"),
    now: ctx.now,
  });
  const serviceOf = (ctx: ModuleContext) => createPredictionService(serviceDeps(ctx));

  return {
    name: "prediction",

    async init(ctx) {
      ctx.services.prediction = serviceOf(ctx);
    },

    async readRoutes(app, ctx) {
      const service = serviceOf(ctx);
      app.get<{ Params: { machineId: string }; Querystring: { horizon: number } }>(
        "/v1/machines/:machineId/prediction",
        {
          onRequest: requireClient,
          schema: {
            querystring: {
              type: "object",
              properties: { horizon: { type: "integer", minimum: 15, maximum: 240, default: 60 } },
            },
          },
        },
        async (request, reply) => {
          const p = await service.predict(request.params.machineId, request.query.horizon);
          return reply.header("Cache-Control", "public, max-age=60").send(p);
        },
      );
    },

    consumers(ctx) {
      return [predictionChangeConsumer(repoOf(ctx), ctx.redis, serviceOf(ctx))];
    },

    jobs(ctx) {
      return [
        {
          name: "prediction.profiles",
          everyMs: HOUR,
          run: async () => {
            const now = ctx.now();
            const { machineIds } = await recomputeProfiles(
              { repo: repoOf(ctx), redis: ctx.redis, catalog: () => need(ctx, "catalog") },
              now,
            );
            await recordPredictions(repoOf(ctx), serviceDeps(ctx), machineIds, now);
            ctx.log.info({ machines: machineIds.length }, "prediction profiles recomputed");
          },
        },
        {
          name: "prediction.outcomes",
          everyMs: 5 * MINUTE,
          run: async () => {
            const resolved = await resolveOutcomes(repoOf(ctx), ctx.redis, ctx.now());
            if (resolved > 0) {
              const calibration = await readCalibration(ctx.redis, ctx.now());
              ctx.log.info(
                {
                  resolved,
                  brierEmptied: calibration.emptied.brier,
                  brierAvailable: calibration.available.brier,
                },
                "prediction calibration updated",
              );
            }
          },
        },
      ];
    },
  };
}

export const predictionModule: BottleMapModule = createPredictionModule();
