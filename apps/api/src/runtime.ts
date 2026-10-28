import { Redis } from "ioredis";
import pino from "pino";
import { loadConfig, type Config } from "./config";
import type { BottleMapModule, ModuleContext } from "./context";
import { createSql } from "./db";
import { modules as allModules } from "./modules/registry";

export interface Runtime {
  ctx: ModuleContext;
  modules: BottleMapModule[];
  close(): Promise<void>;
}

/** Creates connections and runs every module's `init` in order. */
export async function createRuntime(
  overrides: Partial<Pick<ModuleContext, "now" | "sql" | "redis">> & {
    config?: Config;
    modules?: BottleMapModule[];
  } = {},
): Promise<Runtime> {
  const config = overrides.config ?? loadConfig();
  const log = pino({ level: config.NODE_ENV === "test" ? "silent" : "info" });
  const ctx: ModuleContext = {
    config,
    sql: overrides.sql ?? createSql(config.DATABASE_URL),
    redis: overrides.redis ?? new Redis(config.REDIS_URL, { maxRetriesPerRequest: 3 }),
    log,
    now: overrides.now ?? (() => new Date()),
    capabilities: { telemetry: false, zappka: false, webhooks: false },
    services: {},
  };
  const modules = overrides.modules ?? allModules;
  for (const m of modules) await m.init?.(ctx);
  return {
    ctx,
    modules,
    async close() {
      await ctx.sql.end({ timeout: 5 });
      ctx.redis.disconnect();
    },
  };
}
