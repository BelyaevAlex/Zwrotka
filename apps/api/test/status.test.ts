import { randomUUID } from "node:crypto";
import { request as httpRequest, type IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";
import type { MachineStatus } from "@bottlemap/contracts";
import { assertMatchesContract } from "@bottlemap/contracts/testing";
import { NEW_USER_TRUST, trustMean } from "@bottlemap/domain";
import type { FastifyInstance } from "fastify";
import type { Redis } from "ioredis";
import RedisMock from "ioredis-mock";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../src/app";
import { loadConfig } from "../src/config";
import type { Sql } from "../src/db";
import type { EventMap } from "../src/events/types";
import { signSession } from "../src/http/auth";
import { createCatalogModule } from "../src/modules/catalog";
import { MemoryGeoIndex } from "../src/modules/catalog/read-model";
import type { CatalogRepository } from "../src/modules/catalog/repository";
import type { CachedStore } from "../src/modules/catalog/types";
import { createStatusModule, DECAY_EVERY_MS } from "../src/modules/status";
import { buildHistory } from "../src/modules/status/history";
import type { StatusRepository, StatusRow } from "../src/modules/status/repository";
import { STATUS_KEYS } from "../src/modules/status/store";
import { createRuntime, type Runtime } from "../src/runtime";

const T0 = new Date("2026-10-28T12:00:00Z");
const MIN = 60_000;
const allDay = Array.from({ length: 7 }, () => [{ open: 0, close: 1440 }]) as CachedStore["openingHours"];

const machineA = randomUUID();
const machineB = randomUUID();
const storeA: CachedStore = {
  id: randomUUID(),
  name: "Żabka",
  address: "Piotrkowska 112",
  city: "Łódź",
  district: "Śródmieście",
  location: { lat: 51.7613, lng: 19.4579 },
  openingHours: allDay,
  open24h: true,
  machines: [{ id: machineA, accepts: ["PET", "CAN"] }],
};
const storeB: CachedStore = {
  ...storeA,
  id: randomUUID(),
  address: "Marszałkowska 10",
  city: "Warszawa",
  location: { lat: 52.2297, lng: 21.0122 },
  machines: [{ id: machineB, accepts: ["PET"] }],
};

const catalogRepo: CatalogRepository = {
  storesByIds: async (ids) => [storeA, storeB].filter((s) => ids.includes(s.id)),
  listActiveStores: async () => [storeA, storeB],
  machineStoreId: async (mid) =>
    [storeA, storeB].find((s) => s.machines.some((m) => m.id === mid))?.id ?? null,
  searchStores: async () => [],
  nearbyStores: async () => [],
  tile: async () => Buffer.alloc(0),
};

function recordingRepo() {
  const rows: StatusRow[] = [];
  const events: EventMap["status.changed"][] = [];
  const telemetry: unknown[] = [];
  const repo: StatusRepository = {
    recordStatus: async (row, event) => {
      rows.push(row);
      if (event) events.push(event);
    },
    insertTelemetry: async (s) => void telemetry.push(s),
    reportProximity: async (id) => (id.startsWith("far") ? 0.5 : null),
    hourly: async () => [],
    reportCounts: async () => [],
    statusBefore: async () => null,
    favouriteMachineIds: async () => [machineA, machineB],
  };
  return { repo, rows, events, telemetry };
}

describe("machine status", () => {
  let now: Date;
  let runtime: Runtime;
  let status: ReturnType<typeof createStatusModule>;
  let recorded: ReturnType<typeof recordingRepo>;
  let app: FastifyInstance | undefined;
  let auth: { authorization: string };
  let seq = 0;

  const report = (kind: string, minutesAgo: number, machineId = machineA, reportId = `r${++seq}`) =>
    status.engine().onReport({
      reportId,
      userId: "user-1",
      machineId,
      kind,
      at: new Date(now.getTime() - minutesAgo * MIN).toISOString(),
    });

  async function setup(opts: { telemetry?: boolean; trust?: number } = {}) {
    const redis = new RedisMock() as unknown as Redis;
    await redis.flushall();
    recorded = recordingRepo();
    status = createStatusModule({ repo: recorded.repo });
    runtime = await createRuntime({
      config: loadConfig({ NODE_ENV: "test", STATUS_FEED_TTL_S: "20" }),
      sql: {} as Sql,
      redis,
      now: () => now,
      modules: [createCatalogModule({ repo: catalogRepo, geo: new MemoryGeoIndex() }), status],
    });
    runtime.ctx.capabilities.telemetry = opts.telemetry ?? false;
    if (opts.trust !== undefined) runtime.ctx.services.trust = { trustOf: async () => opts.trust! };
    await runtime.modules[0]!.jobs!(runtime.ctx)[0]!.run();
    auth = { authorization: `Bearer ${await signSession(runtime.ctx.config.SESSION_SECRET, "user-1")}` };
  }

  beforeEach(() => {
    now = T0;
    app = undefined;
  });
  afterEach(async () => {
    await app?.close();
  });

  it("recent trusted FULL reports override old WORKING evidence and publish status.changed once", async () => {
    await setup({ trust: 0.9 });
    await report("WORKING", 180);
    await report("FULL", 8);
    await report("FULL", 3);
    const current = await runtime.ctx.services.status!.get(machineA);
    expect(current).toMatchObject({ status: "FULL", queue: false, sources: ["reports"] });
    expect(current!.confirmedAt).toBe(new Date(T0.getTime() - 3 * MIN).toISOString());
    expect(current).not.toHaveProperty("fillPct");
    const changes = recorded.events.filter((e) => e.machineId === machineA);
    expect(changes.map((e) => [e.previous, e.status])).toEqual([
      ["UNKNOWN", "WORKING"],
      ["WORKING", "FULL"],
    ]);
    expect(changes[1]!.storeId).toBe(storeA.id);
    // Recomputing without new evidence writes a status_events sample but no event.
    await status.engine().recompute(machineA);
    expect(recorded.events).toHaveLength(2);
    expect(recorded.rows.at(-1)).toMatchObject({ status: "FULL", changed: false });
  });

  it("weights reports with the default new-user trust when no trust service is registered", async () => {
    await setup();
    await report("BROKEN", 1, machineA, "far-1");
    const raw = await runtime.ctx.redis.hget(STATUS_KEYS.evidence(machineA), "far-1");
    expect(JSON.parse(raw!)).toMatchObject({ trust: trustMean(NEW_USER_TRUST), proximity: 0.5 });
  });

  it("clears the queue flag after 45 minutes without new evidence (decay job)", async () => {
    await setup({ trust: 0.9 });
    await report("QUEUE", 0);
    await report("QUEUE", 0);
    expect((await runtime.ctx.services.status!.get(machineA))!.queue).toBe(true);
    now = new Date(T0.getTime() + 45 * MIN);
    expect(await status.engine().decayAll()).toBe(1);
    expect((await runtime.ctx.services.status!.get(machineA))!.queue).toBe(false);
    expect(recorded.events.at(-1)).toMatchObject({ queue: false });
    expect(DECAY_EVERY_MS).toBeLessThanOrEqual(5 * MIN);
    expect(status.jobs!(runtime.ctx)[0]!.everyMs).toBe(DECAY_EVERY_MS);
  });

  it("drops machines from the decay set after 24 h and shows UNKNOWN", async () => {
    await setup({ trust: 0.9 });
    await report("BROKEN", 0);
    now = new Date(T0.getTime() + 25 * 60 * MIN);
    await status.engine().decayAll();
    expect((await runtime.ctx.services.status!.get(machineA))!.status).toBe("UNKNOWN");
    expect(await runtime.ctx.redis.zcard(STATUS_KEYS.active)).toBe(0);
  });

  it("ignores telemetry when the adapter has no telemetry capability", async () => {
    await setup({ telemetry: false });
    await status.engine().onTelemetry({ machineId: machineA, at: T0.toISOString(), fillPct: 99 });
    expect(recorded.telemetry).toHaveLength(0);
    expect(await runtime.ctx.services.status!.get(machineA)).toBeNull();
  });

  it("fuses telemetry and reports: agreement gives higher confidence and exposes fillPct", async () => {
    await setup({ telemetry: true, trust: 0.9 });
    await status.engine().onTelemetry({ machineId: machineA, at: T0.toISOString(), fillPct: 97 });
    const telemetryOnly = (await runtime.ctx.services.status!.get(machineA))!;
    expect(telemetryOnly).toMatchObject({ status: "FULL", fillPct: 97, sources: ["telemetry"] });
    await report("FULL", 0);
    const both = (await runtime.ctx.services.status!.get(machineA))!;
    expect(both.sources).toEqual(["reports", "telemetry"]);
    expect(both.confidence).toBeGreaterThan(telemetryOnly.confidence);
    // Out-of-order samples are stored but do not replace the latest one.
    await status
      .engine()
      .onTelemetry({ machineId: machineA, at: new Date(T0.getTime() - MIN).toISOString(), fillPct: 10 });
    expect((await runtime.ctx.services.status!.get(machineA))!.fillPct).toBe(97);
  });

  it("consumer routes telemetry and report events", async () => {
    await setup({ trust: 0.9 });
    const [consumer] = status.consumers!(runtime.ctx);
    expect(consumer!.types).toEqual(["telemetry.sample", "report.submitted"]);
    await consumer!.handle({
      id: "9",
      type: "report.submitted",
      payload: { reportId: "x1", userId: "u", machineId: machineA, kind: "BROKEN", at: T0.toISOString() },
      createdAt: T0.toISOString(),
    });
    expect((await runtime.ctx.services.status!.get(machineA))!.status).toBe("BROKEN");
  });

  it("serves the compact status feed with ETag, 304 and CDN cache headers", async () => {
    await setup({ trust: 0.9 });
    await report("FULL", 1);
    await report("WORKING", 1, machineB);
    app = await buildApp(runtime, "read");
    const res = await app.inject({ url: "/v1/status-feed", headers: auth });
    expect(res.statusCode).toBe(200);
    assertMatchesContract("/v1/status-feed", "get", 200, res.json());
    expect(res.headers["cache-control"]).toBe("public, max-age=20, s-maxage=20, stale-while-revalidate=60");
    const entries = res.json().entries as unknown[][];
    expect(entries).toHaveLength(2);
    const a = entries.find((e) => e[0] === machineA)!;
    expect(a.slice(1, 4)).toEqual(["FULL", expect.any(Number), 0]);
    expect(a[4]).toBe(Math.floor((T0.getTime() - MIN) / 1000));
    const etag = res.headers.etag as string;
    const again = await app.inject({ url: "/v1/status-feed", headers: { ...auth, "if-none-match": etag } });
    expect(again.statusCode).toBe(304);
    expect(again.body).toBe("");

    const tile = await app.inject({ url: "/v1/status-feed?tile=14/9077/5429", headers: auth });
    expect(tile.json().entries.map((e: unknown[]) => e[0])).toEqual([machineA]);
    expect((await app.inject("/v1/status-feed")).statusCode).toBe(401);
  });

  it("serves machine status (404 unknown, UNKNOWN when catalogued without evidence)", async () => {
    await setup({ trust: 0.9 });
    await report("BROKEN", 2);
    await report("BROKEN", 1);
    app = await buildApp(runtime, "read");
    const res = await app.inject({ url: `/v1/machines/${machineA}/status`, headers: auth });
    expect(res.statusCode).toBe(200);
    assertMatchesContract("/v1/machines/{machineId}/status", "get", 200, res.json());
    expect(res.json().status).toBe("BROKEN");
    const b = await app.inject({ url: `/v1/machines/${machineB}/status`, headers: auth });
    expect(b.json()).toMatchObject({ status: "UNKNOWN", confidence: 0, sources: [] });
    const missing = await app.inject({ url: `/v1/machines/${randomUUID()}/status`, headers: auth });
    expect(missing.statusCode).toBe(404);
  });

  it("serves 24 hourly history buckets", async () => {
    await setup();
    const hour = (h: number) => new Date(Date.UTC(2026, 9, 28, h));
    recorded.repo.hourly = async () => [
      { bucket: hour(9), nWorking: 10, nFull: 2, nBroken: 0, nUnknown: 0 },
      { bucket: hour(10), nWorking: 1, nFull: 9, nBroken: 0, nUnknown: 0 },
    ];
    recorded.repo.reportCounts = async () => [
      { bucket: hour(10), n: 3 },
      { bucket: hour(11), n: 1 },
    ];
    app = await buildApp(runtime, "read");
    const res = await app.inject({ url: `/v1/machines/${machineA}/history?window=24h`, headers: auth });
    expect(res.statusCode).toBe(200);
    assertMatchesContract("/v1/machines/{machineId}/history", "get", 200, res.json());
    const body = res.json();
    expect(body.buckets).toHaveLength(24);
    expect(body.totalReports).toBe(4);
    const at = (h: number) =>
      body.buckets.find((b: { hourStart: string }) => b.hourStart === hour(h).toISOString());
    expect(at(9).dominantStatus).toBe("WORKING");
    expect(at(10)).toMatchObject({ dominantStatus: "FULL", reportCount: 3 });
    expect(at(11)).toMatchObject({ dominantStatus: "FULL", reportCount: 1 }); // carried forward
    expect(body.buckets[0].dominantStatus).toBe("UNKNOWN");
    expect(body.buckets.at(-1).hourStart).toBe(hour(12).toISOString());
  });

  it("history carries the status from before the window", () => {
    const h = buildHistory("m", T0, [], [], "WORKING");
    expect(h.buckets.every((b) => b.dominantStatus === "WORKING")).toBe(true);
  });

  describe("server-sent events", () => {
    function openStream(url: string, headers: Record<string, string>) {
      const base = app!.server.address() as AddressInfo;
      const chunks: string[] = [];
      let res: IncomingMessage | undefined;
      const req = httpRequest({ host: "127.0.0.1", port: base.port, path: url, headers });
      const ready = new Promise<IncomingMessage>((resolve, reject) => {
        req.on("response", (r) => {
          res = r;
          r.setEncoding("utf8");
          r.on("data", (c: string) => chunks.push(c));
          resolve(r);
        });
        req.on("error", reject);
      });
      req.end();
      const events = () =>
        chunks
          .join("")
          .split("\n\n")
          .filter((b) => b.startsWith("event: status"))
          .map((b) => JSON.parse(b.split("\ndata: ")[1]!) as MachineStatus);
      const waitFor = async (n: number) => {
        for (let i = 0; i < 100 && events().length < n; i++) await new Promise((r) => setTimeout(r, 20));
        return events();
      };
      return { ready, waitFor, close: () => (req.destroy(), res?.destroy()) };
    }

    it("pushes status changes to a machine detail stream", async () => {
      await setup({ trust: 0.9 });
      await report("WORKING", 5);
      app = await buildApp(runtime, "read");
      await app.listen({ port: 0, host: "127.0.0.1" });
      const stream = openStream(`/v1/machines/${machineA}/events`, auth);
      const res = await stream.ready;
      expect(res.statusCode).toBe(200);
      expect(res.headers["content-type"]).toContain("text/event-stream");
      expect((await stream.waitFor(1))[0]!.status).toBe("WORKING");
      await report("BROKEN", 0);
      await report("BROKEN", 0);
      const events = await stream.waitFor(2);
      expect(events.at(-1)!.status).toBe("BROKEN");
      stream.close();
    });

    it("streams favourites on /v1/me/events and requires a session", async () => {
      await setup({ trust: 0.9 });
      app = await buildApp(runtime, "read");
      await app.listen({ port: 0, host: "127.0.0.1" });
      expect((await app.inject("/v1/me/events")).statusCode).toBe(401);
      const stream = openStream("/v1/me/events", auth);
      await stream.ready;
      await new Promise((r) => setTimeout(r, 50));
      await report("FULL", 0, machineB);
      const events = await stream.waitFor(1);
      expect(events[0]).toMatchObject({ machineId: machineB });
      stream.close();
    });
  });
});
