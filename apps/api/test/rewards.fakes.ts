/**
 * Test doubles shared by reports / rewards / prediction tests. `ioredis-mock` is declared but not
 * installed in this workspace yet, so this is a tiny in-memory Redis covering the commands used.
 */
import type { Redis } from "ioredis";
import { loadConfig, type Config } from "../src/config";
import type { BottleMapModule } from "../src/context";
import type { Sql } from "../src/db";
import { createRuntime, type Runtime } from "../src/runtime";

type Value = string | Map<string, number> | Map<string, string>;

export class FakeRedis {
  readonly data = new Map<string, Value>();

  async get(key: string) {
    const v = this.data.get(key);
    return typeof v === "string" ? v : null;
  }
  async set(key: string, value: string, ..._opts: unknown[]) {
    this.data.set(key, value);
    return "OK";
  }
  async del(...keys: string[]) {
    let n = 0;
    for (const k of keys) if (this.data.delete(k)) n++;
    return n;
  }
  async exists(...keys: string[]) {
    return keys.filter((k) => this.data.has(k)).length;
  }
  async expire(_key: string, _s: number) {
    return 1;
  }
  async rename(from: string, to: string) {
    const v = this.data.get(from);
    if (v === undefined) throw new Error("ERR no such key");
    this.data.delete(from);
    this.data.set(to, v);
    return "OK";
  }
  private zset(key: string) {
    let z = this.data.get(key) as Map<string, number> | undefined;
    if (!z) this.data.set(key, (z = new Map()));
    return z;
  }
  async zadd(key: string, ...scoreMembers: (string | number)[]) {
    const z = this.zset(key);
    for (let i = 0; i < scoreMembers.length; i += 2)
      z.set(String(scoreMembers[i + 1]), Number(scoreMembers[i]));
    return scoreMembers.length / 2;
  }
  async zrevrange(key: string, start: number, stop: number, withScores?: string) {
    const z = (this.data.get(key) as Map<string, number> | undefined) ?? new Map<string, number>();
    const sorted = [...z.entries()].sort((a, b) => b[1] - a[1] || b[0].localeCompare(a[0]));
    const slice = sorted.slice(start, stop < 0 ? undefined : stop + 1);
    return withScores ? slice.flatMap(([m, s]) => [m, String(s)]) : slice.map(([m]) => m);
  }
  private hash(key: string) {
    let h = this.data.get(key) as Map<string, string> | undefined;
    if (!h) this.data.set(key, (h = new Map()));
    return h;
  }
  async hincrby(key: string, field: string, by: number) {
    const h = this.hash(key);
    const v = Number(h.get(field) ?? 0) + by;
    h.set(field, String(v));
    return v;
  }
  async hincrbyfloat(key: string, field: string, by: number) {
    return String(await this.hincrby(key, field, by));
  }
  async hgetall(key: string) {
    const h = this.data.get(key) as Map<string, string> | undefined;
    return h ? Object.fromEntries(h) : {};
  }
  /** pipeline / multi: queue calls, run them in order on exec. */
  pipeline() {
    const queue: (() => Promise<unknown>)[] = [];
    const proxy: Record<string, unknown> = new Proxy(
      {},
      {
        get: (_t, prop: string) => {
          if (prop === "exec")
            return async () => {
              const out: [null, unknown][] = [];
              for (const q of queue) out.push([null, await q()]);
              return out;
            };
          return (...args: unknown[]) => {
            queue.push(() =>
              (this as unknown as Record<string, (...a: unknown[]) => Promise<unknown>>)[prop]!(...args),
            );
            return proxy;
          };
        },
      },
    );
    return proxy;
  }
  multi() {
    return this.pipeline();
  }
  disconnect() {}
}

export const fakeRedis = () => new FakeRedis() as unknown as Redis & FakeRedis;

/** A clock that tests can move forward. */
export function testClock(start = "2026-10-28T16:00:00Z") {
  let t = new Date(start).getTime();
  return {
    now: () => new Date(t),
    advance: (ms: number) => void (t += ms),
    set: (iso: string) => void (t = new Date(iso).getTime()),
  };
}

/** Runtime with no database (repos are faked) and an in-memory Redis. */
export async function fakeRuntime(
  modules: BottleMapModule[],
  opts: { now?: () => Date; redis?: Redis; config?: Partial<Record<keyof Config, string>> } = {},
): Promise<Runtime> {
  const config = loadConfig({ NODE_ENV: "test", ...opts.config });
  const sql = (() => {
    throw new Error("database not available in this test");
  }) as unknown as Sql;
  (sql as unknown as { end: () => Promise<void> }).end = async () => {};
  return createRuntime({ config, sql, redis: opts.redis ?? fakeRedis(), now: opts.now, modules });
}
