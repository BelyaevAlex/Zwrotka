import type { MachineStatus } from "@bottlemap/contracts";
import type { BottleMapModule, ModuleContext } from "../../context";
import type { Consumer } from "../../events/consumer";
import type { CatalogService } from "../../services";
import { CatalogReadModel, RedisGeoIndex, registerReadModel, type GeoIndex } from "./read-model";
import { sqlCatalogRepository, type CatalogRepository } from "./repository";
import { registerCatalogRoutes } from "./routes";
import { toDetail } from "./summaries";

export { readModelOf } from "./read-model";
export { tileBBox, parseTile } from "./tiles";

export interface CatalogDeps {
  repo?: CatalogRepository;
  geo?: GeoIndex;
}

function createService(ctx: ModuleContext, model: CatalogReadModel): CatalogService {
  return {
    async getMachine(machineId) {
      const storeId = await model.storeIdForMachine(machineId);
      const store = storeId ? await model.getStore(storeId) : null;
      const machine = store?.machines.find((m) => m.id === machineId);
      if (!store || !machine) return null;
      return {
        machineId,
        storeId: store.id,
        storeLocation: store.location,
        district: store.district,
        accepts: machine.accepts,
        openingHours: store.openingHours,
      };
    },
    async getStoreDetail(storeId, audience) {
      const store = await model.getStore(storeId);
      if (!store) return null;
      const statuses = ctx.services.status
        ? await ctx.services.status.getMany(store.machines.map((m) => m.id))
        : new Map<string, MachineStatus>();
      const shape = (s: MachineStatus) => ctx.services.redistribution?.filterStatus(s, audience) ?? s;
      return toDetail(store, { now: ctx.now(), statuses, shape });
    },
    async machineIdsForStores(storeIds) {
      const stores = await model.getStores(storeIds);
      return new Map([...stores.values()].map((s) => [s.id, s.machines.map((m) => m.id)]));
    },
  };
}

/** Store and machine catalog read path (spec: store-map). Writes come from ingest via `writer.ts`. */
export function createCatalogModule(deps: CatalogDeps = {}): BottleMapModule {
  let model: CatalogReadModel | undefined;
  let repo: CatalogRepository | undefined;

  return {
    name: "catalog",

    async init(ctx) {
      repo = deps.repo ?? sqlCatalogRepository(ctx.sql);
      model = new CatalogReadModel(ctx.redis, deps.geo ?? new RedisGeoIndex(ctx.redis), repo);
      registerReadModel(ctx, model);
      ctx.services.catalog = createService(ctx, model);
    },

    async readRoutes(app, ctx) {
      if (model && repo) registerCatalogRoutes(app, ctx, model, repo);
    },

    consumers(): Consumer[] {
      const m = model;
      if (!m) return [];
      return [
        {
          // Keeps the Redis read model fresh and invalidates store tiles (task 6.2).
          group: "catalog.read-model",
          types: ["catalog.store_upserted", "catalog.store_closed", "catalog.machine_upserted"],
          async handle(event) {
            const { storeId } = event.payload as { storeId: string };
            await m.refreshStores([storeId]);
            await m.bumpTileVersion();
          },
        },
      ];
    },

    jobs(ctx) {
      const m = model;
      if (!m) return [];
      return [
        {
          name: "catalog.read-model.rebuild",
          everyMs: 3_600_000,
          run: async () => {
            const n = await m.rebuild();
            ctx.log.info({ stores: n }, "catalog read model rebuilt");
          },
        },
      ];
    },
  };
}

export const catalogModule: BottleMapModule = createCatalogModule();
