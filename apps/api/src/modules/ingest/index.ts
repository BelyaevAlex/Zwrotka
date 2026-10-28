import type { BottleMapModule, Job, ModuleContext } from "../../context";
import { sqlCatalogWriter, type CatalogWriter } from "../catalog/writer";
import { createZabkaPort, detectCapabilities, toCatalogSource, type ZabkaPort } from "./adapters";
import { FakeZabkaAdapter, loadFixture } from "./adapters/fake";
import { DEFAULT_RESILIENCE, ResilientZabkaPort, type Sleep } from "./adapters/resilience";
import type { CatalogSource } from "./models";
import { sqlIngestRepository, type IngestRepository } from "./repository";
import { pullTelemetry, syncCatalog } from "./sync";

export interface IngestDeps {
  /** Overrides adapter selection (tests). */
  port?: ZabkaPort;
  writer?: CatalogWriter;
  repo?: IngestRepository;
  sleep?: Sleep;
}

export const CIRCUIT_KEY = "ingest:circuit";

/**
 * Żabka integration (spec: zabka-integration). The only module that talks to the Żabka API; the
 * rest of the system sees internal models and `catalog.*` / `telemetry.*` events.
 */
export function createIngestModule(deps: IngestDeps = {}): BottleMapModule {
  let source: CatalogSource | undefined;
  let writer: CatalogWriter | undefined;
  let repo: IngestRepository | undefined;

  const run = async (ctx: ModuleContext, what: string, fn: () => Promise<unknown>) => {
    try {
      const result = await fn();
      ctx.log.info({ job: what, result }, "ingest job finished");
    } catch (err) {
      ctx.log.error({ err, job: what, alert: "ingest_job_failed" }, "ingest job failed");
    }
  };

  return {
    name: "ingest",

    async init(ctx) {
      const raw = deps.port ?? createZabkaPort(ctx.config, { now: ctx.now });
      const port = new ResilientZabkaPort(raw, {
        ...DEFAULT_RESILIENCE,
        sleep: deps.sleep,
        now: () => ctx.now().getTime(),
        circuit: {
          ...DEFAULT_RESILIENCE.circuit,
          onOpen: ({ failures, since, lastError }) => {
            ctx.log.error(
              { alert: "zabka_circuit_open", failures, since, err: lastError },
              "Żabka API circuit opened; serving last known catalog",
            );
            void ctx.redis.set(CIRCUIT_KEY, JSON.stringify({ state: "open", since })).catch(() => {});
          },
          onClose: () => {
            ctx.log.info("Żabka API circuit closed");
            void ctx.redis.del(CIRCUIT_KEY).catch(() => {});
          },
        },
      });
      source = toCatalogSource(port);
      writer = deps.writer ?? sqlCatalogWriter(ctx.sql);
      repo = deps.repo ?? sqlIngestRepository(ctx.sql);

      ctx.capabilities = detectCapabilities(raw);
      ctx.log.info({ adapter: raw.name, capabilities: ctx.capabilities }, "Żabka adapter selected");

      const zappka = port.zappka;
      if (zappka) {
        ctx.services.zappka = {
          link: (userId, code) => zappka.linkAccount(userId, code),
          fulfilReward: (userId, rewardId, key) => zappka.creditReward(userId, rewardId, key),
        };
      }
      const reportBreakdown = port.reportBreakdown;
      if (reportBreakdown) ctx.services.partnerFeedback = { reportBreakdown: (e) => reportBreakdown(e) };
    },

    jobs(ctx): Job[] {
      if (!source || !writer || !repo) return [];
      const [s, w, r] = [source, writer, repo];
      const jobs: Job[] = [
        {
          name: "ingest.catalog.full",
          everyMs: 24 * 3_600_000,
          run: () => run(ctx, "catalog.full", () => syncCatalog(s, w, r, "full", ctx.now())),
        },
        {
          name: "ingest.catalog.delta",
          everyMs: 15 * 60_000,
          run: () => run(ctx, "catalog.delta", () => syncCatalog(s, w, r, "delta", ctx.now())),
        },
      ];
      if (ctx.capabilities.telemetry) {
        jobs.push({
          name: "ingest.telemetry",
          everyMs: 60_000,
          run: () => run(ctx, "telemetry", () => pullTelemetry(s, w, r, ctx.now())),
        });
      }
      return jobs;
    },
  };
}

export const ingestModule: BottleMapModule = createIngestModule();

export type { CatalogSource } from "./models";

/**
 * The fake adapter's catalog in internal terms, for tests and seeding outside this module (the
 * adapter itself stays private).
 */
export function fakeCatalogSource(opts: { telemetryPerMin?: number; now?: () => Date } = {}): CatalogSource {
  return toCatalogSource(
    new FakeZabkaAdapter({
      fixture: loadFixture(),
      telemetryPerMin: opts.telemetryPerMin ?? 0,
      now: opts.now,
    }),
  );
}
