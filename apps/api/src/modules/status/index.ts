import type { BottleMapModule } from "../../context";
import type { Consumer } from "../../events/consumer";
import type { EventMap } from "../../events/types";
import { StatusEngine } from "./engine";
import { LiveHub } from "./live";
import { sqlStatusRepository, type StatusRepository } from "./repository";
import { registerStatusRoutes } from "./routes";
import { StatusStore } from "./store";

export interface StatusDeps {
  repo?: StatusRepository;
}

/** Decay recomputation interval (spec: at least every 5 minutes). */
export const DECAY_EVERY_MS = 60_000;

/** Machine status fusion, status feed and live updates (spec: machine-status). */
export function createStatusModule(deps: StatusDeps = {}): BottleMapModule & { engine(): StatusEngine } {
  let store: StatusStore | undefined;
  let repo: StatusRepository | undefined;
  let engine: StatusEngine | undefined;
  let hub: LiveHub | undefined;

  return {
    name: "status",

    engine() {
      if (!engine) throw new Error("status module not initialised");
      return engine;
    },

    async init(ctx) {
      store = new StatusStore(ctx.redis);
      repo = deps.repo ?? sqlStatusRepository(ctx.sql);
      engine = new StatusEngine(ctx, store, repo);
      hub = new LiveHub(ctx.redis);
      const s = store;
      ctx.services.status = {
        get: async (machineId) => (await s.get(machineId))?.status ?? null,
        getMany: (machineIds) => s.getMany(machineIds),
      };
    },

    async readRoutes(app, ctx) {
      if (!store || !repo || !hub) return;
      registerStatusRoutes(app, ctx, store, repo, hub);
      const h = hub;
      app.addHook("onClose", async () => h.close());
    },

    consumers(): Consumer[] {
      const e = engine;
      if (!e) return [];
      return [
        {
          group: "status.fusion",
          types: ["telemetry.sample", "report.submitted"],
          async handle(event) {
            if (event.type === "telemetry.sample") {
              await e.onTelemetry(event.payload as EventMap["telemetry.sample"]);
            } else {
              await e.onReport(event.payload as EventMap["report.submitted"]);
            }
          },
        },
      ];
    },

    jobs(ctx) {
      const e = engine;
      if (!e) return [];
      return [
        {
          name: "status.decay",
          everyMs: DECAY_EVERY_MS,
          run: async () => {
            const n = await e.decayAll();
            ctx.log.debug({ machines: n }, "status decay recomputed");
          },
        },
      ];
    },
  };
}

export const statusModule: BottleMapModule = createStatusModule();
