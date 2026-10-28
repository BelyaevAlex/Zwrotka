import type { FastifyBaseLogger, FastifyInstance } from "fastify";
import type { Redis } from "ioredis";
import type { Config } from "./config";
import type { Sql } from "./db";
import type { Consumer } from "./events/consumer";
import type { Services } from "./services";

/** Optional adapter capabilities, published by `ingest` at startup (spec: zabka-integration). */
export interface Capabilities {
  telemetry: boolean;
  zappka: boolean;
  webhooks: boolean;
}

export interface ModuleContext {
  config: Config;
  sql: Sql;
  redis: Redis;
  log: FastifyBaseLogger;
  /** Injectable clock for tests. */
  now: () => Date;
  capabilities: Capabilities;
  /** Filled in by modules during `init`; see `need()`. */
  services: Partial<Services>;
}

export interface Job {
  name: string;
  everyMs: number;
  run(): Promise<void>;
}

export interface BottleMapModule {
  name: string;
  /** Startup hook; register services and capabilities here. Runs in module order. */
  init?(ctx: ModuleContext): Promise<void>;
  /** Hooks/plugins added to every HTTP process before any routes (e.g. API-key auth, rate limiting). */
  httpPlugins?(app: FastifyInstance, ctx: ModuleContext): Promise<void>;
  /** GET routes served by the read-api process (stateless, cacheable). */
  readRoutes?(app: FastifyInstance, ctx: ModuleContext): Promise<void>;
  /** Mutating routes served by the write-api process. */
  writeRoutes?(app: FastifyInstance, ctx: ModuleContext): Promise<void>;
  /** Stream consumers run by the worker. */
  consumers?(ctx: ModuleContext): Consumer[];
  /** Periodic jobs run by the worker (a Redis lock ensures one runner per tick). */
  jobs?(ctx: ModuleContext): Job[];
}

/** Returns a registered service or throws a clear startup error. */
export function need<K extends keyof Services>(ctx: ModuleContext, name: K): NonNullable<Services[K]> {
  const service = ctx.services[name];
  if (!service) throw new Error(`Service "${name}" is not registered (module order or missing init)`);
  return service as NonNullable<Services[K]>;
}
