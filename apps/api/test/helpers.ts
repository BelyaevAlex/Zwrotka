import { Redis } from "ioredis";
import RedisMock from "ioredis-mock";
import { loadConfig } from "../src/config";
import type { BottleMapModule } from "../src/context";
import { createSql, type Sql } from "../src/db";
import { createRuntime, type Runtime } from "../src/runtime";

/** True when real Postgres (PostGIS + TimescaleDB) and Redis are available, e.g. in CI. */
export const hasInfra = Boolean(process.env.DATABASE_URL && process.env.REDIS_URL);

/** Runtime with an in-memory Redis and no database — for HTTP tests that never touch SQL. */
export async function stubRuntime(
  modules: BottleMapModule[] = [],
  /** Fixed clock for tests whose assertions depend on the current time. */
  now?: () => Date,
  env: NodeJS.ProcessEnv = {},
): Promise<Runtime> {
  const config = loadConfig({ ...env, NODE_ENV: "test" });
  const sql = (() => {
    throw new Error("database not available in this test");
  }) as unknown as Sql;
  (sql as unknown as { end: () => Promise<void> }).end = async () => {};
  const redis = new RedisMock() as unknown as Redis;
  return createRuntime({ config, sql, redis, modules, ...(now ? { now } : {}) });
}

/** Runtime against real infrastructure (CI). */
export async function infraRuntime(modules?: BottleMapModule[]): Promise<Runtime> {
  const config = loadConfig({ ...process.env, NODE_ENV: "test" });
  return createRuntime({
    config,
    sql: createSql(config.DATABASE_URL),
    redis: new Redis(config.REDIS_URL),
    modules,
  });
}
