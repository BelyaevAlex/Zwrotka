import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { migrate } from "../src/db/migrate";
import { consumeOnce, ensureGroup, type Consumer } from "../src/events/consumer";
import { enqueue, relayOutbox } from "../src/events/outbox";
import type { EventEnvelope } from "../src/events/types";
import type { Runtime } from "../src/runtime";
import { hasInfra, infraRuntime } from "./helpers";

describe.skipIf(!hasInfra)("database and event bus (integration)", () => {
  let runtime: Runtime;
  beforeAll(async () => {
    runtime = await infraRuntime([]);
    await migrate(runtime.ctx.sql, () => {});
  });
  afterAll(() => runtime?.close());

  it("migrations are idempotent", async () => {
    expect(await migrate(runtime.ctx.sql, () => {})).toEqual([]);
  });

  it("relays outbox rows to the stream and delivers them once per group", async () => {
    const { sql, redis } = runtime.ctx;
    const group = `test-${Date.now()}`;
    await ensureGroup(redis, group);
    await sql.begin((tx) => enqueue(tx, "catalog.store_closed", { storeId: "s-test" }));
    expect(await relayOutbox(sql, redis)).toBeGreaterThan(0);
    expect(await relayOutbox(sql, redis)).toBe(0);

    const seen: EventEnvelope[] = [];
    const consumer: Consumer = {
      group,
      types: ["catalog.store_closed"],
      handle: async (e) => void seen.push(e),
    };
    await consumeOnce(redis, consumer, { consumerName: "t1", blockMs: 100 });
    expect(
      seen.some(
        (e) => e.type === "catalog.store_closed" && (e.payload as { storeId: string }).storeId === "s-test",
      ),
    ).toBe(true);
    const before = seen.length;
    await consumeOnce(redis, consumer, { consumerName: "t1", blockMs: 100 });
    expect(seen.length).toBe(before);
  });
});
