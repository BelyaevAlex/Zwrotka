import { randomUUID } from "node:crypto";
import { assertMatchesContract } from "@bottlemap/contracts/testing";
import type { MachineStatus } from "@bottlemap/contracts";
import type { Redis } from "ioredis";
import RedisMock from "ioredis-mock";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/app";
import { loadConfig } from "../src/config";
import type { BottleMapModule } from "../src/context";
import type { Sql } from "../src/db";
import { migrate } from "../src/db/migrate";
import type { EventEnvelope } from "../src/events/types";
import { requireClient, signSession } from "../src/http/auth";
import { createPublicApiModule } from "../src/modules/public-api";
import { validateDeprecations } from "../src/modules/public-api/deprecation";
import { generateKey, keyMatches, prefixOf } from "../src/modules/public-api/keys";
import { createRateLimiter } from "../src/modules/public-api/rate-limit";
import { createRedistributionPolicy } from "../src/modules/public-api/redistribution";
import {
  createPublicApiRepo,
  type ApiKeyRow,
  type AttemptUpdate,
  type DeliveryRow,
  type DueDelivery,
  type PublicApiRepo,
  type WebhookRow,
} from "../src/modules/public-api/repository";
import {
  RETRY,
  SIGNATURE_HEADER,
  nextState,
  runDeliveries,
  signPayload,
  verifySignature,
  webhookConsumer,
  type Fetch,
} from "../src/modules/public-api/webhooks";
import { createRuntime, type Runtime } from "../src/runtime";
import { hasInfra, infraRuntime } from "./helpers";

/** In-memory PublicApiRepo mirroring the SQL semantics. */
class MemoryRepo implements PublicApiRepo {
  keys: ApiKeyRow[] = [];
  hooks: (WebhookRow & { deletedAt: Date | null })[] = [];
  deliveries: (DeliveryRow & { payload: unknown; sourceEventId: string })[] = [];

  async findKeyByPrefix(prefix: string) {
    return this.keys.find((k) => k.prefix === prefix) ?? null;
  }
  async listKeys(owner: string) {
    return this.keys.filter((k) => k.ownerUserId === owner);
  }
  async insertKey(k: { ownerUserId: string; name: string; prefix: string; hash: string }) {
    const row: ApiKeyRow = { ...k, id: randomUUID(), tier: "free", createdAt: new Date(), revokedAt: null };
    this.keys.push(row);
    return row;
  }
  async rotateKey(id: string, owner: string, prefix: string, hash: string) {
    const k = this.keys.find((x) => x.id === id && x.ownerUserId === owner && !x.revokedAt);
    if (!k) return null;
    Object.assign(k, { prefix, hash });
    return k;
  }
  async revokeKey(id: string, owner: string, at: Date) {
    const k = this.keys.find((x) => x.id === id && x.ownerUserId === owner);
    if (k) k.revokedAt ??= at;
    return Boolean(k);
  }
  async listWebhooks(owner: string) {
    return this.hooks.filter((h) => h.ownerUserId === owner && !h.deletedAt);
  }
  async getWebhook(id: string, owner: string) {
    return this.hooks.find((h) => h.id === id && h.ownerUserId === owner && !h.deletedAt) ?? null;
  }
  async insertWebhook(w: { ownerUserId: string; url: string; events: string[]; secret: string }) {
    const row = { ...w, id: randomUUID(), createdAt: new Date(), deletedAt: null };
    this.hooks.push(row);
    return row;
  }
  async deleteWebhook(id: string, owner: string, at: Date) {
    const h = await this.getWebhook(id, owner);
    if (h) (h as { deletedAt: Date | null }).deletedAt = at;
    return Boolean(h);
  }
  async listDeliveries(webhookId: string) {
    return this.deliveries.filter((d) => d.webhookId === webhookId);
  }
  async enqueueDeliveries(event: string, sourceEventId: string, payload: unknown, now: Date) {
    let n = 0;
    for (const h of this.hooks.filter((x) => !x.deletedAt && x.events.includes(event))) {
      if (this.deliveries.some((d) => d.webhookId === h.id && d.sourceEventId === sourceEventId)) continue;
      this.deliveries.push({
        id: randomUUID(),
        webhookId: h.id,
        event,
        payload,
        sourceEventId,
        attempt: 0,
        status: "pending",
        responseStatus: null,
        nextAttemptAt: now,
        createdAt: now,
      });
      n++;
    }
    return n;
  }
  async claimDueDeliveries(now: Date, leaseUntil: Date, limit: number): Promise<DueDelivery[]> {
    const due = this.deliveries
      .filter((d) => ["pending", "failed"].includes(d.status) && d.nextAttemptAt! <= now)
      .slice(0, limit);
    return due.map((d) => {
      d.nextAttemptAt = leaseUntil;
      const h = this.hooks.find((x) => x.id === d.webhookId)!;
      return { ...d, url: h.url, secret: h.secret };
    });
  }
  async recordAttempt(id: string, u: AttemptUpdate) {
    Object.assign(
      this.deliveries.find((d) => d.id === id)!,
      u,
    );
  }
}

const noSql = (() => {
  throw new Error("database not available in this test");
}) as unknown as Sql;

/** Exposes a public read route guarded like the real ones (bearer or API key). */
const probeModule: BottleMapModule = {
  name: "probe",
  async readRoutes(app) {
    app.get("/v1/probe", { preHandler: requireClient }, async (request) => ({
      apiKey: request.apiKey ?? null,
    }));
    app.get("/v1/old/:id", async () => ({ ok: true }));
  },
};

async function setup(opts: { repo?: MemoryRepo; now?: () => Date } = {}) {
  const repo = opts.repo ?? new MemoryRepo();
  const redis = new RedisMock() as unknown as Redis;
  await redis.flushall();
  const runtime = await createRuntime({
    config: loadConfig({ NODE_ENV: "test" }),
    sql: noSql,
    redis,
    now: opts.now,
    modules: [
      createPublicApiModule({
        repo,
        deprecations: {
          "GET /v1/old/{id}": {
            deprecatedAt: "2026-01-01",
            sunset: "2026-09-01",
            link: "https://docs.bottlemap.pl/migrate",
          },
        },
      }),
      probeModule,
    ],
  });
  const app = await buildApp(runtime, "all");
  const token = await signSession(runtime.ctx.config.SESSION_SECRET, "11111111-1111-4111-8111-111111111111");
  return { app, repo, runtime, auth: { authorization: `Bearer ${token}` } };
}

describe("API keys", () => {
  it("generates keys that are stored only as a hash and looked up by prefix", () => {
    const k = generateKey();
    expect(prefixOf(k.key)).toBe(k.prefix);
    expect(k.hash).not.toContain(k.key);
    expect(keyMatches(k.key, k.hash)).toBe(true);
    expect(keyMatches(`${k.key}x`, k.hash)).toBe(false);
    expect(prefixOf("nope")).toBeNull();
  });

  it("returns 401 problem+json for an invalid key and authenticates a valid one", async () => {
    const { app, auth } = await setup();
    const created = await app.inject({
      method: "POST",
      url: "/v1/developer/keys",
      headers: auth,
      payload: { name: "x" },
    });
    const { secret, id } = created.json();

    const bad = await app.inject({
      url: "/v1/probe",
      headers: { "x-api-key": "bm_0000000000_wrongwrongwrongwrong" },
    });
    expect(bad.statusCode).toBe(401);
    expect(bad.headers["content-type"]).toContain("application/problem+json");
    expect(bad.json()).toMatchObject({ code: "INVALID_API_KEY", status: 401 });

    const missing = await app.inject({ url: "/v1/probe" });
    expect(missing.statusCode).toBe(401);

    const ok = await app.inject({ url: "/v1/probe", headers: { "x-api-key": secret } });
    expect(ok.statusCode).toBe(200);
    expect(ok.json().apiKey).toEqual({ id, tier: "free" });
    expect(ok.headers["ratelimit-limit"]).toBe("60");
    expect(ok.headers["ratelimit-remaining"]).toBe("59");
  });

  it("rotates and revokes keys (contract)", async () => {
    const { app, auth } = await setup();
    const created = await app.inject({
      method: "POST",
      url: "/v1/developer/keys",
      headers: auth,
      payload: { name: "app" },
    });
    expect(created.statusCode).toBe(201);
    assertMatchesContract("/v1/developer/keys", "post", 201, created.json());
    const { id, secret: oldSecret } = created.json();

    const list = await app.inject({ url: "/v1/developer/keys", headers: auth });
    assertMatchesContract("/v1/developer/keys", "get", 200, list.json());
    expect(list.json().items).toHaveLength(1);
    expect(JSON.stringify(list.json())).not.toContain(oldSecret);

    const rotated = await app.inject({
      method: "POST",
      url: `/v1/developer/keys/${id}/rotate`,
      headers: auth,
    });
    expect(rotated.statusCode).toBe(200);
    assertMatchesContract("/v1/developer/keys/{keyId}/rotate", "post", 200, rotated.json());
    const newSecret = rotated.json().secret;
    expect((await app.inject({ url: "/v1/probe", headers: { "x-api-key": oldSecret } })).statusCode).toBe(
      401,
    );
    expect((await app.inject({ url: "/v1/probe", headers: { "x-api-key": newSecret } })).statusCode).toBe(
      200,
    );

    const revoked = await app.inject({ method: "DELETE", url: `/v1/developer/keys/${id}`, headers: auth });
    expect(revoked.statusCode).toBe(204);
    assertMatchesContract("/v1/developer/keys/{keyId}", "delete", 204, revoked.body);
    expect((await app.inject({ url: "/v1/probe", headers: { "x-api-key": newSecret } })).statusCode).toBe(
      401,
    );

    const again = await app.inject({ method: "POST", url: `/v1/developer/keys/${id}/rotate`, headers: auth });
    expect(again.statusCode).toBe(404);
  });

  it("requires a signed-in user for the developer portal", async () => {
    const { app } = await setup();
    const res = await app.inject({ url: "/v1/developer/keys" });
    expect(res.statusCode).toBe(401);
    expect(res.json().code).toBe("UNAUTHORIZED");
  });
});

describe("rate limiting", () => {
  it("returns 429 with Retry-After and RateLimit-* when a free key exceeds its per-minute quota", async () => {
    let now = new Date("2026-10-28T10:00:00Z");
    const { app, auth } = await setup({ now: () => now });
    const { secret } = (
      await app.inject({ method: "POST", url: "/v1/developer/keys", headers: auth, payload: { name: "x" } })
    ).json();
    const call = () => app.inject({ url: "/v1/probe", headers: { "x-api-key": secret } });
    for (let i = 0; i < 60; i++) expect((await call()).statusCode).toBe(200);
    const limited = await call();
    expect(limited.statusCode).toBe(429);
    expect(limited.json()).toMatchObject({ code: "RATE_LIMITED" });
    expect(limited.headers["retry-after"]).toBe("1");
    expect(limited.headers["ratelimit-limit"]).toBe("60");
    expect(limited.headers["ratelimit-remaining"]).toBe("0");
    expect(Number(limited.headers["ratelimit-reset"])).toBeGreaterThan(0);

    now = new Date(now.getTime() + 60_000);
    expect((await call()).statusCode).toBe(200);
  });

  it("token bucket refills continuously and isolates keys", async () => {
    const redis = new RedisMock() as unknown as Redis;
    await redis.flushall();
    const limiter = createRateLimiter(redis, { free: { perMinute: 2 }, partner: { perMinute: 100 } });
    const t0 = new Date("2026-10-28T10:00:00Z");
    expect((await limiter.take("a", "free", t0)).allowed).toBe(true);
    expect((await limiter.take("a", "free", t0)).allowed).toBe(true);
    const denied = await limiter.take("a", "free", t0);
    expect(denied).toMatchObject({ allowed: false, retryAfterS: 30 });
    expect((await limiter.take("b", "free", t0)).allowed).toBe(true);
    expect((await limiter.take("a", "free", new Date(t0.getTime() + 30_000))).allowed).toBe(true);
    expect((await limiter.take("p", "partner", t0)).limit).toBe(100);
  });
});

describe("redistribution policy (A6)", () => {
  const status: MachineStatus = {
    machineId: "m1",
    status: "FULL",
    confidence: 0.9,
    queue: false,
    fillPct: 97,
    sources: ["telemetry"],
    computedAt: "2026-10-28T10:00:00.000Z",
  };

  it("omits non-redistributable fields for the public audience only", () => {
    const policy = createRedistributionPolicy('{"fillPct":false}');
    expect(policy.filterStatus(status, "public")).not.toHaveProperty("fillPct");
    expect(policy.filterStatus(status, "app")).toHaveProperty("fillPct", 97);
    assertMatchesContract(
      "/v1/machines/{machineId}/status",
      "get",
      200,
      policy.filterStatus(status, "public"),
    );
  });

  it("is configurable and defaults raw telemetry to not allowed", () => {
    expect(createRedistributionPolicy('{"fillPct":true}').filterStatus(status, "public")).toHaveProperty(
      "fillPct",
    );
    expect(createRedistributionPolicy("{}").filterStatus(status, "public")).not.toHaveProperty("fillPct");
    expect(() => createRedistributionPolicy("nope")).toThrow();
    expect(() => createRedistributionPolicy('{"status":false}')).toThrow();
  });

  it("is registered as a service from config", async () => {
    const { runtime } = await setup();
    expect(runtime.ctx.services.redistribution?.filterStatus(status, "public")).not.toHaveProperty("fillPct");
  });
});

describe("Deprecation and Sunset headers", () => {
  it("adds headers to deprecated routes only", async () => {
    const { app } = await setup();
    const res = await app.inject("/v1/old/1");
    expect(res.headers.deprecation).toBe(`@${Date.parse("2026-01-01") / 1000}`);
    expect(res.headers.sunset).toBe("Tue, 01 Sep 2026 00:00:00 GMT");
    expect(res.headers.link).toContain('rel="deprecation"');
    const other = await app.inject("/healthz");
    expect(other.headers.deprecation).toBeUndefined();
  });

  it("requires at least 6 months between deprecation and sunset", () => {
    expect(() =>
      validateDeprecations({ "GET /x": { deprecatedAt: "2026-01-01", sunset: "2026-03-01" } }),
    ).toThrow();
  });
});

describe("webhooks", () => {
  const event: EventEnvelope<"status.changed"> = {
    id: "42",
    type: "status.changed",
    createdAt: "2026-10-28T10:00:00.000Z",
    payload: {
      machineId: "m1",
      storeId: "s1",
      previous: "WORKING",
      status: "BROKEN",
      confidence: 0.9,
      queue: false,
      at: "2026-10-28T10:00:00.000Z",
    },
  };

  it("manages subscriptions through the developer portal (contract)", async () => {
    const { app, auth } = await setup();
    const created = await app.inject({
      method: "POST",
      url: "/v1/developer/webhooks",
      headers: auth,
      payload: { url: "https://partner.example/hook", events: ["machine.status_changed"] },
    });
    expect(created.statusCode).toBe(201);
    assertMatchesContract("/v1/developer/webhooks", "post", 201, created.json());
    expect(created.json().secret).toMatch(/^whsec_/);

    const insecure = await app.inject({
      method: "POST",
      url: "/v1/developer/webhooks",
      headers: auth,
      payload: { url: "http://partner.example/hook", events: ["machine.status_changed"] },
    });
    expect(insecure.statusCode).toBe(400);

    const list = await app.inject({ url: "/v1/developer/webhooks", headers: auth });
    assertMatchesContract("/v1/developer/webhooks", "get", 200, list.json());
    expect(list.json().items[0]).not.toHaveProperty("secret");

    const id = created.json().id;
    const deliveries = await app.inject({ url: `/v1/developer/webhooks/${id}/deliveries`, headers: auth });
    assertMatchesContract("/v1/developer/webhooks/{webhookId}/deliveries", "get", 200, deliveries.json());

    expect(
      (await app.inject({ url: "/v1/developer/webhooks/nope/deliveries", headers: auth })).statusCode,
    ).toBe(404);
    const del = await app.inject({ method: "DELETE", url: `/v1/developer/webhooks/${id}`, headers: auth });
    expect(del.statusCode).toBe(204);
    expect(
      (await app.inject({ method: "DELETE", url: `/v1/developer/webhooks/${id}`, headers: auth })).statusCode,
    ).toBe(404);
  });

  it("creates deliveries from events, signs them, retries with backoff and shows failures", async () => {
    let now = new Date("2026-10-28T10:00:00Z");
    const { app, auth, repo, runtime } = await setup({ now: () => now });
    const hook = (
      await app.inject({
        method: "POST",
        url: "/v1/developer/webhooks",
        headers: auth,
        payload: { url: "https://partner.example/hook", events: ["machine.status_changed"] },
      })
    ).json();

    const consumer = webhookConsumer(runtime.ctx, () => repo);
    await consumer.handle(event);
    await consumer.handle(event); // redelivery is idempotent
    await consumer.handle({ ...event, id: "43", type: "prediction.changed" } as never); // not subscribed
    expect(repo.deliveries).toHaveLength(1);

    const calls: { url: string; init: RequestInit }[] = [];
    let respond = 503;
    const fetchFn: Fetch = async (url, init) => {
      calls.push({ url, init });
      return { status: respond };
    };

    expect(await runDeliveries(runtime.ctx, repo, fetchFn)).toBe(1);
    const headers = calls[0]!.init.headers as Record<string, string>;
    const body = calls[0]!.init.body as string;
    expect(verifySignature(hook.secret, body, headers[SIGNATURE_HEADER]!, now)).toBe(true);
    expect(verifySignature("wrong", body, headers[SIGNATURE_HEADER]!, now)).toBe(false);
    expect(JSON.parse(body)).toMatchObject({
      id: "42",
      type: "machine.status_changed",
      data: { machineId: "m1" },
    });

    const d = repo.deliveries[0]!;
    expect(d).toMatchObject({ status: "failed", attempt: 1, responseStatus: 503 });
    expect(d.nextAttemptAt!.getTime() - now.getTime()).toBe(RETRY.firstDelayMs);
    expect(await runDeliveries(runtime.ctx, repo, fetchFn)).toBe(0); // not yet due

    const visible = await app.inject({ url: `/v1/developer/webhooks/${hook.id}/deliveries`, headers: auth });
    assertMatchesContract("/v1/developer/webhooks/{webhookId}/deliveries", "get", 200, visible.json());
    expect(visible.json().items[0]).toMatchObject({ status: "failed", responseStatus: 503 });

    now = new Date(now.getTime() + RETRY.firstDelayMs);
    await runDeliveries(runtime.ctx, repo, fetchFn);
    expect(d).toMatchObject({ status: "failed", attempt: 2 });
    expect(d.nextAttemptAt!.getTime() - now.getTime()).toBe(2 * RETRY.firstDelayMs);

    respond = 200;
    now = new Date(now.getTime() + 2 * RETRY.firstDelayMs);
    await runDeliveries(runtime.ctx, repo, fetchFn);
    expect(d).toMatchObject({ status: "delivered", attempt: 3, nextAttemptAt: null });
  });

  it("moves deliveries to the dead-letter state after 24 h", () => {
    const createdAt = new Date("2026-10-28T00:00:00Z");
    const late = new Date(createdAt.getTime() + 23 * 3600_000);
    expect(nextState({ attempt: 12, createdAt }, 500, late)).toMatchObject({
      status: "dead",
      nextAttemptAt: null,
    });
    expect(nextState({ attempt: 0, createdAt }, null, createdAt)).toMatchObject({
      status: "failed",
      attempt: 1,
    });
  });

  it("signature has a timestamp and rejects stale or tampered payloads", () => {
    const at = new Date("2026-10-28T10:00:00Z");
    const sig = signPayload("s", "{}", at);
    expect(sig).toMatch(/^t=\d+,v1=[0-9a-f]{64}$/);
    expect(verifySignature("s", "{}", sig, at)).toBe(true);
    expect(verifySignature("s", "{ }", sig, at)).toBe(false);
    expect(verifySignature("s", "{}", sig, new Date(at.getTime() + 3600_000))).toBe(false);
  });
});

describe.skipIf(!hasInfra)("public-api repository (integration)", () => {
  let runtime: Runtime;
  beforeAll(async () => {
    runtime = await infraRuntime([]);
    await migrate(runtime.ctx.sql, () => {});
  });
  afterAll(() => runtime?.close());

  it("stores hashed keys, fans out deliveries once and claims them", async () => {
    const { sql } = runtime.ctx;
    const repo = createPublicApiRepo(sql);
    const [user] = await sql<
      { id: string }[]
    >`insert into users (device_id) values (${randomUUID()}) returning id`;
    const k = generateKey();
    const key = await repo.insertKey({ ownerUserId: user!.id, name: "t", prefix: k.prefix, hash: k.hash });
    expect((await repo.findKeyByPrefix(k.prefix))?.id).toBe(key.id);
    expect(await repo.revokeKey(key.id, user!.id, new Date())).toBe(true);

    const hook = await repo.insertWebhook({
      ownerUserId: user!.id,
      url: "https://example.com/h",
      events: ["machine.status_changed"],
      secret: "s",
    });
    const eventId = `evt-${randomUUID()}`;
    const now = new Date();
    expect(await repo.enqueueDeliveries("machine.status_changed", eventId, { a: 1 }, now)).toBeGreaterThan(0);
    await repo.enqueueDeliveries("machine.status_changed", eventId, { a: 1 }, now);
    expect(await repo.listDeliveries(hook.id, 10)).toHaveLength(1);
    const claimed = await repo.claimDueDeliveries(now, new Date(now.getTime() + 60_000), 1000);
    const mine = claimed.find((d) => d.webhookId === hook.id)!;
    expect(mine).toMatchObject({ url: "https://example.com/h", secret: "s", payload: { a: 1 } });
    await repo.recordAttempt(mine.id, {
      status: "delivered",
      attempt: 1,
      responseStatus: 200,
      nextAttemptAt: null,
    });
    expect((await repo.listDeliveries(hook.id, 10))[0]?.status).toBe("delivered");
  });
});
