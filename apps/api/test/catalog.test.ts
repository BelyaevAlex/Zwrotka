import { randomUUID } from "node:crypto";
import { assertMatchesContract } from "@bottlemap/contracts/testing";
import type { MachineStatus } from "@bottlemap/contracts";
import { distanceM, isOpen24h } from "@bottlemap/domain";
import type { FastifyInstance } from "fastify";
import type { Redis } from "ioredis";
import RedisMock from "ioredis-mock";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildApp } from "../src/app";
import { loadConfig } from "../src/config";
import type { Sql } from "../src/db";
import { signSession } from "../src/http/auth";
import { createCatalogModule } from "../src/modules/catalog";
import { MemoryGeoIndex } from "../src/modules/catalog/read-model";
import { addressTokens } from "../src/search/address-text";
import type { CatalogRepository } from "../src/modules/catalog/repository";
import { matchesFilters, openUntil, toSummary } from "../src/modules/catalog/summaries";
import { tileBBox } from "../src/modules/catalog/tiles";
import type { CachedStore } from "../src/modules/catalog/types";
import { fakeCatalogSource } from "../src/modules/ingest";
import { createStatusModule } from "../src/modules/status";
import type { StatusRepository } from "../src/modules/status/repository";
import { StatusStore } from "../src/modules/status/store";
import { createRuntime, type Runtime } from "../src/runtime";

/** Wednesday 13:00 in Warsaw. */
const NOW = new Date("2026-10-28T12:00:00Z");
const PIOTRKOWSKA = { lat: 51.7613, lng: 19.4579 };

async function catalogFromFixture(): Promise<CachedStore[]> {
  const source = fakeCatalogSource();
  const machines = await source.machines();
  return (await source.stores()).map((s) => {
    return {
      id: randomUUID(),
      name: s.name,
      address: s.address,
      city: s.city,
      district: s.district,
      location: s.location,
      openingHours: s.openingHours,
      open24h: isOpen24h(s.openingHours),
      machines: machines
        .filter((m) => m.storeExternalId === s.externalId)
        .map((m) => ({ id: randomUUID(), accepts: m.accepts })),
    };
  });
}

function fakeRepo(stores: CachedStore[]) {
  const active = new Map(stores.map((s) => [s.id, s]));
  const repo: CatalogRepository = {
    storesByIds: async (ids) => ids.flatMap((id) => (active.has(id) ? [active.get(id)!] : [])),
    listActiveStores: async () => [...active.values()],
    machineStoreId: async (mid) =>
      [...active.values()].find((s) => s.machines.some((m) => m.id === mid))?.id ?? null,
    // Mirrors the SQL: every word of the query must appear, so the fake cannot pass for
    // spellings the real repository rejects.
    searchStores: async (q, near, limit) => {
      const tokens = addressTokens(q);
      if (tokens.length === 0) return [];
      return [...active.values()]
        .filter((s) => {
          const text = `${s.address} ${s.city}`.toLowerCase();
          return tokens.every((t) => text.includes(t));
        })
        .sort((a, b) => (near ? distanceM(near, a.location) - distanceM(near, b.location) : 0))
        .slice(0, limit)
        .map((s) => s.id);
    },
    nearbyStores: async (center, limit) =>
      [...active.values()]
        .map((s) => ({ id: s.id, distanceM: distanceM(center, s.location) }))
        .sort((a, b) => a.distanceM - b.distanceM)
        .slice(0, limit),
    tile: vi.fn(async () => Buffer.from([0x1a, 0x02, 0x08, 0x02])),
  };
  return { repo, active };
}

const statusRepo: StatusRepository = {
  recordStatus: async () => {},
  insertTelemetry: async () => {},
  reportProximity: async () => null,
  hourly: async () => [],
  reportCounts: async () => [],
  statusBefore: async () => null,
  favouriteMachineIds: async () => [],
};

const status = (machineId: string, s: MachineStatus["status"]): MachineStatus => ({
  machineId,
  status: s,
  confidence: 0.9,
  queue: false,
  confirmedAt: new Date(NOW.getTime() - 4 * 60_000).toISOString(),
  sources: ["reports"],
  computedAt: NOW.toISOString(),
});

describe("catalog read path", () => {
  let runtime: Runtime;
  let app: FastifyInstance;
  let stores: CachedStore[];
  let repo: CatalogRepository;
  let active: Map<string, CachedStore>;
  let auth: { authorization: string };
  const catalogModule = () => runtime.modules[0]!;

  beforeEach(async () => {
    const redis = new RedisMock() as unknown as Redis;
    await redis.flushall();
    stores = await catalogFromFixture();
    ({ repo, active } = fakeRepo(stores));
    runtime = await createRuntime({
      config: loadConfig({ NODE_ENV: "test" }),
      sql: {} as Sql,
      redis,
      now: () => NOW,
      modules: [
        createCatalogModule({ repo, geo: new MemoryGeoIndex() }),
        createStatusModule({ repo: statusRepo }),
      ],
    });
    await catalogModule().jobs!(runtime.ctx)[0]!.run(); // read-model rebuild
    app = await buildApp(runtime, "read");
    auth = { authorization: `Bearer ${await signSession(runtime.ctx.config.SESSION_SECRET, "user-1")}` };
  });
  afterEach(() => app.close());

  const piotrkowska = () => stores.find((s) => s.address === "Piotrkowska 112")!;

  it("requires an API key or session token", async () => {
    const res = await app.inject("/v1/stores/nearby?lat=51.76&lng=19.45");
    expect(res.statusCode).toBe(401);
    assertMatchesContract("/v1/stores/nearby", "get", 401, res.json());
  });

  it("returns nearest stores sorted by distance with walk time, opening and status", async () => {
    const res = await app.inject({
      url: "/v1/stores/nearby?lat=51.7613&lng=19.4579&limit=10",
      headers: auth,
    });
    expect(res.statusCode).toBe(200);
    const { items } = res.json();
    assertMatchesContract("/v1/stores/nearby", "get", 200, res.json());
    expect(items).toHaveLength(10);
    expect(items[0]).toMatchObject({
      address: "Piotrkowska 112, Łódź",
      distanceM: 0,
      walkMin: 1,
      open: true,
    });
    expect(items[0].openUntil).toBe("23:00");
    expect(items[0].machines[0].status.status).toBe("UNKNOWN");
    const distances = items.map((i: { distanceM: number }) => i.distanceM);
    expect(distances).toEqual([...distances].sort((a, b) => a - b));
  });

  it("combines 'Działa teraz' and 'Puszki' filters with AND", async () => {
    const store = new StatusStore(runtime.ctx.redis);
    for (const s of stores) {
      for (const m of s.machines) await store.write(status(m.id, "WORKING"), s.id, null, NOW);
    }
    await store.write(status(piotrkowska().machines[0]!.id, "FULL"), piotrkowska().id, null, NOW);
    const res = await app.inject({
      url: "/v1/stores/nearby?lat=51.7613&lng=19.4579&limit=15&filters=works_now,can",
      headers: auth,
    });
    const { items } = res.json();
    expect(items).toHaveLength(15);
    expect(items.map((i: { id: string }) => i.id)).not.toContain(piotrkowska().id);
    for (const item of items) {
      expect(item.open).toBe(true);
      expect(
        item.machines.some(
          (m: { accepts: string[]; status: MachineStatus }) =>
            m.accepts.includes("CAN") && m.status.status === "WORKING",
        ),
      ).toBe(true);
    }
  });

  it("searches by street, nearest first", async () => {
    const res = await app.inject({ url: "/v1/stores?q=Piotrkowska&lat=51.7613&lng=19.4579", headers: auth });
    expect(res.statusCode).toBe(200);
    assertMatchesContract("/v1/stores", "get", 200, res.json());
    const { items } = res.json();
    expect(items.length).toBeGreaterThan(0);
    expect(items[0].address).toBe("Piotrkowska 112, Łódź");
    expect(items.every((i: { address: string }) => i.address.includes("Piotrkowska"))).toBe(true);
  });

  it("lists stores in a bounding box", async () => {
    const res = await app.inject({ url: "/v1/stores?bbox=19.3,51.7,19.6,51.82&limit=200", headers: auth });
    const { items } = res.json();
    expect(items.length).toBe(stores.filter((s) => s.city === "Łódź").length);
    const bad = await app.inject({ url: "/v1/stores?limit=5", headers: auth });
    expect(bad.statusCode).toBe(400);
  });

  it("returns store detail with accepted container types", async () => {
    const res = await app.inject({ url: `/v1/stores/${piotrkowska().id}`, headers: auth });
    expect(res.statusCode).toBe(200);
    assertMatchesContract("/v1/stores/{storeId}", "get", 200, res.json());
    expect(res.json().machines[0].accepts).toEqual(["PET", "CAN"]);
    expect(res.json().openingHours).toHaveLength(7);
    expect((await app.inject({ url: `/v1/stores/${randomUUID()}`, headers: auth })).statusCode).toBe(404);
    expect((await app.inject({ url: "/v1/stores/not-a-uuid", headers: auth })).statusCode).toBe(404);
  });

  it("applies the redistribution policy to machine statuses", async () => {
    const filterStatus = vi.fn((s: MachineStatus) => ({ ...s, confidence: 0.5 }));
    runtime.ctx.services.redistribution = { filterStatus };
    const res = await app.inject({ url: `/v1/stores/${piotrkowska().id}`, headers: auth });
    expect(res.json().machines[0].status.confidence).toBe(0.5);
    expect(filterStatus).toHaveBeenCalledWith(expect.anything(), "app");
  });

  it("CatalogService resolves machines to stores", async () => {
    const machineId = piotrkowska().machines[0]!.id;
    const ref = await runtime.ctx.services.catalog!.getMachine(machineId);
    expect(ref).toMatchObject({ storeId: piotrkowska().id, accepts: ["PET", "CAN"] });
    const map = await runtime.ctx.services.catalog!.machineIdsForStores([piotrkowska().id]);
    expect(map.get(piotrkowska().id)).toEqual([machineId]);
  });

  it("serves vector tiles with long cache headers and invalidates them on catalog events", async () => {
    const url = "/tiles/stores/14/9077/5429.mvt";
    const first = await app.inject(url);
    expect(first.statusCode).toBe(200);
    expect(first.headers["content-type"]).toBe("application/vnd.mapbox-vector-tile");
    expect(first.headers["cache-control"]).toContain("s-maxage=86400");
    expect(first.rawPayload).toEqual(Buffer.from([0x1a, 0x02, 0x08, 0x02]));
    await app.inject(url);
    expect(repo.tile).toHaveBeenCalledTimes(1);
    const etag = first.headers.etag as string;
    expect((await app.inject({ url, headers: { "if-none-match": etag } })).statusCode).toBe(304);
    expect((await app.inject("/tiles/stores/3/9/1.mvt")).statusCode).toBe(400);

    // Store closed upstream: consumer drops it from the read model and bumps the tile version.
    const closed = piotrkowska();
    active.delete(closed.id);
    const [consumer] = catalogModule().consumers!(runtime.ctx);
    await consumer!.handle({
      id: "1",
      type: "catalog.store_closed",
      payload: { storeId: closed.id },
      createdAt: NOW.toISOString(),
    });
    const after = await app.inject(url);
    expect(after.headers.etag).not.toBe(etag);
    expect(repo.tile).toHaveBeenCalledTimes(2);
    const near = await app.inject({
      url: "/v1/stores/nearby?lat=51.7613&lng=19.4579&limit=3",
      headers: auth,
    });
    expect(near.json().items.map((i: { id: string }) => i.id)).not.toContain(closed.id);
    expect((await app.inject({ url: `/v1/stores/${closed.id}`, headers: auth })).statusCode).toBe(404);
  });
});

describe("store summaries", () => {
  const store = (hours: CachedStore["openingHours"]): CachedStore => ({
    id: "s",
    name: "Żabka",
    address: "Zielona 8",
    city: "Łódź",
    district: null,
    location: PIOTRKOWSKA,
    openingHours: hours,
    open24h: isOpen24h(hours),
    machines: [{ id: "m", accepts: ["PET", "CAN"] }],
  });

  it("computes openUntil for overnight intervals that started the previous day", () => {
    const fri = { open: 360, close: 1500 }; // 06:00–01:00
    const hours: CachedStore["openingHours"] = [[], [], [], [], [fri], [], []];
    // Saturday 00:30 in Warsaw (UTC+1 after Oct 25) = Friday 23:30 UTC
    expect(openUntil(hours, false, new Date("2026-10-30T23:30:00Z"))).toBe("01:00");
    expect(openUntil(hours, false, new Date("2026-10-31T01:30:00Z"))).toBeNull();
  });

  it("24h stores have no openUntil and match the 24h filter", () => {
    const allDay = Array.from({ length: 7 }, () => [{ open: 0, close: 1440 }]) as CachedStore["openingHours"];
    const summary = toSummary(store(allDay), { now: NOW, statuses: new Map() });
    expect(summary).toMatchObject({ open: true, open24h: true, openUntil: null });
    expect(matchesFilters(summary, ["open_24h", "can"])).toBe(true);
    expect(matchesFilters(summary, ["glass"])).toBe(false);
    expect(matchesFilters(summary, ["works_now"])).toBe(false); // status UNKNOWN
  });

  it("tile bbox covers Łódź at z14", () => {
    const [minLng, minLat, maxLng, maxLat] = tileBBox(14, 9077, 5429);
    expect(minLng).toBeLessThan(PIOTRKOWSKA.lng);
    expect(maxLng).toBeGreaterThan(PIOTRKOWSKA.lng);
    expect(minLat).toBeLessThan(PIOTRKOWSKA.lat);
    expect(maxLat).toBeGreaterThan(PIOTRKOWSKA.lat);
  });
});
