/* eslint-disable no-restricted-imports -- unit tests of the ingest module's own adapters */
import { randomUUID } from "node:crypto";
import RedisMock from "ioredis-mock";
import type { Redis } from "ioredis";
import { describe, expect, it, vi } from "vitest";
import { loadConfig } from "../src/config";
import type { Sql } from "../src/db";
import type { EventMap } from "../src/events/types";
import type { MachineInput, StoreInput } from "../src/modules/catalog/types";
import type { CatalogWriter } from "../src/modules/catalog/writer";
import { createIngestModule } from "../src/modules/ingest";
import { createZabkaPort, detectCapabilities, toCatalogSource } from "../src/modules/ingest/adapters";
import { FakeZabkaAdapter, loadFixture } from "../src/modules/ingest/adapters/fake";
import { HttpZabkaAdapter } from "../src/modules/ingest/adapters/http";
import { parseDayHours, toMachineInput, toStoreInput } from "../src/modules/ingest/adapters/mapping";
import {
  CircuitBreaker,
  CircuitOpenError,
  QuotaLimiter,
  ResilientZabkaPort,
  withRetry,
} from "../src/modules/ingest/adapters/resilience";
import { collect } from "../src/modules/ingest/adapters/types";
import type { IngestRepository } from "../src/modules/ingest/repository";
import { pullTelemetry, SuspiciousSyncError, syncCatalog } from "../src/modules/ingest/sync";
import { createRuntime } from "../src/runtime";

const fixture = loadFixture();

/** In-memory CatalogWriter mirroring the SQL semantics (change detection, closing, reactivation). */
function memoryWriter() {
  const stores = new Map<string, { id: string; data: string; active: boolean }>();
  const machines = new Map<string, { id: string; data: string; active: boolean }>();
  const events: { type: string; id: string }[] = [];
  const writer: CatalogWriter = {
    async upsertStores(input: StoreInput[]) {
      const changed: string[] = [];
      for (const s of input) {
        const data = JSON.stringify(s);
        const cur = stores.get(s.externalId);
        if (cur && cur.data === data && cur.active) continue;
        const id = cur?.id ?? randomUUID();
        stores.set(s.externalId, { id, data, active: true });
        changed.push(id);
        events.push({ type: "catalog.store_upserted", id });
      }
      return changed;
    },
    async upsertMachines(input: MachineInput[]) {
      const changed: string[] = [];
      for (const m of input) {
        if (!stores.has(m.storeExternalId)) continue;
        const data = JSON.stringify(m);
        const cur = machines.get(m.externalId);
        if (cur && cur.data === data && cur.active) continue;
        const id = cur?.id ?? randomUUID();
        machines.set(m.externalId, { id, data, active: true });
        changed.push(id);
        events.push({ type: "catalog.machine_upserted", id });
      }
      return changed;
    },
    async closeMissingStores(seen) {
      const keep = new Set(seen);
      const closed: string[] = [];
      for (const [ext, s] of stores) {
        if (s.active && !keep.has(ext)) {
          s.active = false;
          closed.push(s.id);
          events.push({ type: "catalog.store_closed", id: s.id });
        }
      }
      return closed;
    },
    async deactivateMissingMachines(seen) {
      const keep = new Set(seen);
      const out: string[] = [];
      for (const [ext, m] of machines) {
        if (m.active && !keep.has(ext)) {
          m.active = false;
          out.push(m.id);
        }
      }
      return out;
    },
    async activeStoreCount() {
      return [...stores.values()].filter((s) => s.active).length;
    },
    async machineIdsByExternal(ids) {
      return new Map(ids.flatMap((e) => (machines.has(e) ? [[e, machines.get(e)!.id] as const] : [])));
    },
  };
  return { writer, stores, machines, events };
}

function memoryRepo() {
  const cursors = new Map<string, Date>();
  const published: EventMap["telemetry.sample"][] = [];
  const repo: IngestRepository = {
    getCursor: async (n) => cursors.get(n) ?? null,
    setCursor: async (n, at) => void cursors.set(n, at),
    publishTelemetry: async (s) => void published.push(...s),
  };
  return { repo, cursors, published };
}

const noSleep = async () => {};

describe("Żabka fixtures and mapping", () => {
  it("ships ~150 synthetic stores in Łódź and Warsaw incl. the spec addresses", () => {
    expect(fixture.stores.length).toBeGreaterThanOrEqual(140);
    const cities = new Set(fixture.stores.map((s) => s.city));
    expect(cities).toEqual(new Set(["Łódź", "Warszawa"]));
    const streets = fixture.stores.map((s) => s.street);
    expect(streets).toContain("Piotrkowska 112");
    expect(streets).toContain("Zielona 8");
  });

  it("parses opening hours incl. 24 h, closed days and overnight intervals", () => {
    expect(parseDayHours("06:00-23:00")).toEqual([{ open: 360, close: 1380 }]);
    expect(parseDayHours("00:00-24:00")).toEqual([{ open: 0, close: 1440 }]);
    expect(parseDayHours("06:00-01:00")).toEqual([{ open: 360, close: 1500 }]);
    expect(parseDayHours("")).toEqual([]);
  });

  it("maps upstream records to internal models (ALU → CAN)", () => {
    const store = toStoreInput(fixture.stores[0]!);
    expect(store).toMatchObject({ externalId: "Z-LDZ-0001", address: "Piotrkowska 112", city: "Łódź" });
    expect(store.openingHours).toHaveLength(7);
    expect(toMachineInput({ machineId: "m", storeId: "s", acceptedTypes: ["PET", "ALU"] }).accepts).toEqual([
      "PET",
      "CAN",
    ]);
  });
});

describe("adapters and capabilities", () => {
  it("fake adapter simulates telemetry at the configured rate", async () => {
    const now = new Date("2026-10-28T12:00:00Z");
    const port = new FakeZabkaAdapter({ fixture, telemetryPerMin: 60, now: () => now });
    expect(detectCapabilities(port)).toEqual({ telemetry: true, zappka: false, webhooks: false });
    const samples = await collect(port.telemetry!(new Date(now.getTime() - 5 * 60_000)));
    expect(samples).toHaveLength(300);
    for (const s of samples) {
      expect(s.fillLevel).toBeGreaterThanOrEqual(0);
      expect(s.fillLevel).toBeLessThanOrEqual(100);
    }
  });

  it("FAKE_TELEMETRY_PER_MIN=0 disables the telemetry capability", () => {
    const config = loadConfig({ NODE_ENV: "test", FAKE_TELEMETRY_PER_MIN: "0" });
    const port = createZabkaPort(config, { fixture });
    expect(detectCapabilities(port).telemetry).toBe(false);
    expect(toCatalogSource(port).telemetry).toBeUndefined();
  });

  it("ZABKA_ADAPTER=http selects the stub, which fails with a clear message", async () => {
    const port = createZabkaPort(loadConfig({ NODE_ENV: "test", ZABKA_ADAPTER: "http" }));
    expect(port).toBeInstanceOf(HttpZabkaAdapter);
    expect(detectCapabilities(port)).toEqual({ telemetry: false, zappka: false, webhooks: false });
    await expect(collect(port.listStores())).rejects.toThrow(
      /not implemented until the Żabka API documentation/,
    );
  });

  it("init publishes capabilities and the Żappka service (A5)", async () => {
    const config = loadConfig({ NODE_ENV: "test", FAKE_TELEMETRY_PER_MIN: "0" });
    const runtime = await createRuntime({
      config,
      sql: {} as Sql,
      redis: new RedisMock() as unknown as Redis,
      modules: [createIngestModule({ writer: memoryWriter().writer, repo: memoryRepo().repo })],
    });
    expect(runtime.ctx.capabilities).toEqual({ telemetry: false, zappka: true, webhooks: false });
    const zappka = runtime.ctx.services.zappka!;
    const a = await zappka.fulfilReward("u1", "r1", "key-1");
    const b = await zappka.fulfilReward("u1", "r1", "key-1");
    expect(a.reference).toBe(b.reference);
    expect(runtime.modules[0]!.jobs!(runtime.ctx).map((j) => j.name)).toEqual([
      "ingest.catalog.full",
      "ingest.catalog.delta",
    ]);
  });
});

describe("resilience", () => {
  it("retries with exponential backoff and gives up after the limit", async () => {
    const sleeps: number[] = [];
    const fn = vi.fn().mockRejectedValue(new Error("503"));
    await expect(
      withRetry(fn, {
        retries: 3,
        baseMs: 100,
        maxMs: 1000,
        sleep: async (ms) => void sleeps.push(ms),
        random: () => 1,
      }),
    ).rejects.toThrow("503");
    expect(fn).toHaveBeenCalledTimes(4);
    expect(sleeps).toEqual([100, 200, 400]);
  });

  it("does not retry non-retryable errors", async () => {
    const fn = vi.fn().mockRejectedValue(Object.assign(new Error("400"), { retryable: false }));
    await expect(withRetry(fn, { retries: 3, baseMs: 1, maxMs: 1, sleep: noSleep })).rejects.toThrow();
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("opens the circuit after 10 minutes of errors, alerts once, and recovers half-open", async () => {
    let t = 0;
    const onOpen = vi.fn();
    const onClose = vi.fn();
    const breaker = new CircuitBreaker({
      failingForMs: 10 * 60_000,
      maxConsecutiveFailures: 1000,
      cooldownMs: 60_000,
      now: () => t,
      onOpen,
      onClose,
    });
    const fail = () => Promise.reject(new Error("down"));
    for (; t < 10 * 60_000; t += 60_000) await expect(breaker.exec(fail)).rejects.toThrow("down");
    expect(breaker.current).toBe("closed");
    await expect(breaker.exec(fail)).rejects.toThrow("down");
    expect(breaker.current).toBe("open");
    expect(onOpen).toHaveBeenCalledTimes(1);
    await expect(breaker.exec(async () => 1)).rejects.toBeInstanceOf(CircuitOpenError);
    t += 60_000;
    expect(breaker.current).toBe("half-open");
    await expect(breaker.exec(async () => 1)).resolves.toBe(1);
    expect(breaker.current).toBe("closed");
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("limits request rate to the quota", async () => {
    let t = 0;
    const limiter = new QuotaLimiter(1, 2, { now: () => t, sleep: async (ms) => void (t += ms) });
    for (let i = 0; i < 5; i++) await limiter.acquire();
    expect(t).toBeGreaterThanOrEqual(3000);
  });

  it("wraps the port: an outage fails the call but keeps capabilities", async () => {
    const inner = new FakeZabkaAdapter({ fixture, telemetryPerMin: 10 });
    vi.spyOn(inner, "listStores").mockImplementation(() => {
      throw new Error("upstream 500");
    });
    const onOpen = vi.fn();
    const port = new ResilientZabkaPort(inner, {
      retry: { retries: 1, baseMs: 1, maxMs: 1 },
      circuit: { failingForMs: 600_000, maxConsecutiveFailures: 2, cooldownMs: 60_000, onOpen },
      quota: { ratePerSec: 1000, burst: 1000 },
      sleep: noSleep,
    });
    expect(detectCapabilities(port).telemetry).toBe(true);
    await expect(collect(port.listStores())).rejects.toThrow("upstream 500");
    await expect(collect(port.listStores())).rejects.toThrow("upstream 500");
    await expect(collect(port.listStores())).rejects.toBeInstanceOf(CircuitOpenError);
    expect(onOpen).toHaveBeenCalledTimes(1);
  });
});

describe("catalog sync", () => {
  const now = new Date("2026-10-28T12:00:00Z");

  it("full sync upserts stores and machines, then is idempotent", async () => {
    const port = new FakeZabkaAdapter({ fixture, telemetryPerMin: 0, now: () => now });
    const { writer, events } = memoryWriter();
    const { repo, cursors } = memoryRepo();
    const first = await syncCatalog(toCatalogSource(port), writer, repo, "full", now);
    expect(first).toMatchObject({ stores: fixture.stores.length, changedStores: fixture.stores.length });
    expect(first.changedMachines).toBe(fixture.machines.length);
    expect(cursors.get("catalog")).toEqual(now);
    const before = events.length;
    const second = await syncCatalog(toCatalogSource(port), writer, repo, "full", now);
    expect(second).toMatchObject({ changedStores: 0, changedMachines: 0, closedStores: 0 });
    expect(events.length).toBe(before);
  });

  it("marks a store missing from a full sync inactive and publishes catalog.store_closed", async () => {
    const port = new FakeZabkaAdapter({ fixture, telemetryPerMin: 0, now: () => now });
    const { writer, stores, events } = memoryWriter();
    const { repo } = memoryRepo();
    await syncCatalog(toCatalogSource(port), writer, repo, "full", now);
    port.removeStore("Z-LDZ-0002");
    const result = await syncCatalog(toCatalogSource(port), writer, repo, "full", now);
    expect(result.closedStores).toBe(1);
    expect(stores.get("Z-LDZ-0002")!.active).toBe(false);
    expect(events.at(-1)).toEqual({ type: "catalog.store_closed", id: stores.get("Z-LDZ-0002")!.id });
  });

  it("refuses to close most of the catalog when upstream returns too little", async () => {
    const port = new FakeZabkaAdapter({ fixture, telemetryPerMin: 0, now: () => now });
    const { writer, stores } = memoryWriter();
    const { repo } = memoryRepo();
    await syncCatalog(toCatalogSource(port), writer, repo, "full", now);
    for (const s of fixture.stores.slice(0, 100)) port.removeStore(s.storeId);
    await expect(syncCatalog(toCatalogSource(port), writer, repo, "full", now)).rejects.toBeInstanceOf(
      SuspiciousSyncError,
    );
    expect([...stores.values()].every((s) => s.active)).toBe(true);
  });

  it("delta sync only touches stores changed since the cursor", async () => {
    let t = now;
    const port = new FakeZabkaAdapter({ fixture, telemetryPerMin: 0, now: () => t });
    const { writer } = memoryWriter();
    const { repo } = memoryRepo();
    await syncCatalog(toCatalogSource(port), writer, repo, "full", t);
    t = new Date(now.getTime() + 60_000);
    port.touchStore("Z-WAW-0001", { street: "Marszałkowska 1" });
    const delta = await syncCatalog(toCatalogSource(port), writer, repo, "delta", t);
    expect(delta).toMatchObject({ mode: "delta", stores: 1, changedStores: 1, closedStores: 0 });
  });

  it("telemetry pull maps upstream machine ids and publishes telemetry.sample events", async () => {
    const port = new FakeZabkaAdapter({ fixture, telemetryPerMin: 30, now: () => now });
    const { writer, machines } = memoryWriter();
    const { repo, published, cursors } = memoryRepo();
    await syncCatalog(toCatalogSource(port), writer, repo, "full", now);
    cursors.set("telemetry", new Date(now.getTime() - 2 * 60_000));
    const n = await pullTelemetry(toCatalogSource(port), writer, repo, now);
    expect(n).toBe(60);
    const internalIds = new Set([...machines.values()].map((m) => m.id));
    expect(published.every((e) => internalIds.has(e.machineId) && typeof e.fillPct === "number")).toBe(true);
    expect(cursors.get("telemetry")).toEqual(now);
  });
});
