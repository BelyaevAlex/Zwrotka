import type { MachineStatus } from "@bottlemap/contracts";
import { assertMatchesContract } from "@bottlemap/contracts/testing";
import { HOUR, MINUTE, type DisplayStatus } from "@bottlemap/domain";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../src/app";
import type { BottleMapModule } from "../src/context";
import { migrate } from "../src/db/migrate";
import type { EventEnvelope, EventMap } from "../src/events/types";
import { signSession } from "../src/http/auth";
import {
  createPredictionModule,
  createPredictionService,
  predictionChangeConsumer,
} from "../src/modules/prediction";
import {
  readCalibration,
  recordCalibration,
  resolveOutcomes,
  trackedOutcome,
} from "../src/modules/prediction/outcomes";
import {
  districtProfileKey,
  machineProfileKey,
  recomputeProfiles,
  timelineFromTransitions,
} from "../src/modules/prediction/profiles";
import {
  pgPredictionRepo,
  type NewOutcome,
  type PredictionRepo,
  type ResolvedOutcome,
  type Transition,
} from "../src/modules/prediction/repo";
import type { Runtime } from "../src/runtime";
import type { CatalogService, MachineRef, StatusService } from "../src/services";
import { hasInfra, infraRuntime } from "./helpers";
import { fakeRedis, fakeRuntime } from "./rewards.fakes";

// ------------------------------------------------------------------------------------ fakes

class FakePredictionRepo implements PredictionRepo {
  transitionCalls = 0;
  outcomes: NewOutcome[] = [];
  toResolve: ResolvedOutcome[] = [];
  published: EventMap["prediction.changed"][] = [];
  constructor(private rows: Transition[] = []) {}

  async *transitions(since: Date) {
    this.transitionCalls++;
    const sorted = [...this.rows].sort(
      (a, b) => a.machineId.localeCompare(b.machineId) || a.at.getTime() - b.at.getTime(),
    );
    for (const r of sorted) if (r.at >= since) yield r;
  }
  async insertOutcomes(rows: NewOutcome[]) {
    this.outcomes.push(...rows);
  }
  async resolveDue(_now: Date, limit: number) {
    return this.toResolve.splice(0, limit);
  }
  async pruneOutcomes() {}
  async publishChanged(payload: EventMap["prediction.changed"]) {
    this.published.push(payload);
  }
}

const ref = (machineId: string, district: string | null): MachineRef => ({
  machineId,
  storeId: `s-${machineId}`,
  storeLocation: { lat: 52.2, lng: 21 },
  district,
  accepts: ["PET"],
  openingHours: [[], [], [], [], [], [], []],
});
const MACHINES: Record<string, MachineRef> = {
  m1: ref("m1", "Mokotów"),
  m2: ref("m2", "Mokotów"),
  m3: ref("m3", "Bemowo"),
  m4: ref("m4", "Mokotów"), // in the catalog, never observed
};
const catalog: CatalogService = {
  getMachine: async (id) => MACHINES[id] ?? null,
  getStoreDetail: async () => null,
  machineIdsForStores: async () => new Map(),
};

const statusOf = (machineId: string, status: DisplayStatus): MachineStatus => ({
  machineId,
  status,
  confidence: 0.9,
  queue: false,
  sources: ["reports"],
  computedAt: "2026-10-28T16:30:00.000Z",
});
const statuses = new Map<string, MachineStatus>([
  ["m1", statusOf("m1", "FULL")],
  ["m2", statusOf("m2", "FULL")],
  ["m3", statusOf("m3", "FULL")],
  ["m4", statusOf("m4", "WORKING")],
]);
const status: StatusService = {
  get: async (id) => statuses.get(id) ?? null,
  getMany: async (ids) => new Map(ids.flatMap((id) => (statuses.has(id) ? [[id, statuses.get(id)!]] : []))),
};

const NOW = new Date("2026-10-28T16:30:00Z");

/** m1: full every day at 16:00Z and emptied at 16:40Z for 8 weeks; m2: two transitions; m3: one. */
function history(): Transition[] {
  const rows: Transition[] = [];
  for (let d = 55; d >= 1; d--) {
    const day = NOW.getTime() - d * 24 * HOUR - 30 * MINUTE; // 16:00Z d days ago
    rows.push({ machineId: "m1", at: new Date(day - 8 * HOUR), status: "WORKING" });
    rows.push({ machineId: "m1", at: new Date(day), status: "FULL" });
    rows.push({ machineId: "m1", at: new Date(day + 40 * MINUTE), status: "WORKING" });
  }
  rows.push({ machineId: "m1", at: new Date(NOW.getTime() - 30 * MINUTE), status: "FULL" });
  for (const d of [3, 10]) {
    const day = NOW.getTime() - d * 24 * HOUR;
    rows.push({ machineId: "m2", at: new Date(day), status: "FULL" });
    rows.push({ machineId: "m2", at: new Date(day + 30 * MINUTE), status: "WORKING" });
  }
  rows.push({ machineId: "m3", at: new Date(NOW.getTime() - 2 * 24 * HOUR), status: "FULL" });
  rows.push({ machineId: "m3", at: new Date(NOW.getTime() - 2 * 24 * HOUR + HOUR), status: "WORKING" });
  rows.push({ machineId: "m3", at: new Date(NOW.getTime() - HOUR), status: "FULL" });
  return rows;
}

let envSeq = 0;
const statusChanged = (machineId: string, s: DisplayStatus): EventEnvelope =>
  ({
    id: String(++envSeq),
    type: "status.changed",
    payload: {
      machineId,
      storeId: "s",
      previous: "WORKING",
      status: s,
      confidence: 0.9,
      queue: false,
      at: NOW.toISOString(),
    },
    createdAt: NOW.toISOString(),
  }) as EventEnvelope;

// ------------------------------------------------------------------------------------ tests

describe("timelineFromTransitions", () => {
  const t = (min: number, s: DisplayStatus): Transition => ({
    machineId: "m",
    at: new Date(NOW.getTime() + min * MINUTE),
    status: s,
  });

  it("builds consecutive intervals ending at the next change or now", () => {
    const tl = timelineFromTransitions([t(-120, "WORKING"), t(-60, "FULL"), t(-30, "WORKING")], NOW);
    expect(tl.map((i) => [i.state, (i.to.getTime() - i.from.getTime()) / MINUTE])).toEqual([
      ["WORKING", 60],
      ["FULL", 30],
      ["WORKING", 30],
    ]);
  });

  it("drops UNKNOWN periods and merges repeated states", () => {
    const tl = timelineFromTransitions(
      [t(-90, "FULL"), t(-80, "FULL"), t(-60, "UNKNOWN"), t(-30, "WORKING")],
      NOW,
    );
    expect(tl.map((i) => i.state)).toEqual(["FULL", "WORKING"]);
    expect(tl[0]!.to.getTime() - tl[0]!.from.getTime()).toBe(30 * MINUTE);
  });
});

describe("hourly profile job", () => {
  it("caches machine and district profiles without per-request recomputation", async () => {
    const redis = fakeRedis();
    const repo = new FakePredictionRepo(history());
    const { machineIds } = await recomputeProfiles({ repo, redis, catalog: () => catalog }, NOW);
    expect(machineIds.sort()).toEqual(["m1", "m2", "m3"]);
    expect(redis.data.has(machineProfileKey("m1"))).toBe(true);
    expect(redis.data.has(districtProfileKey("Mokotów"))).toBe(true);
    expect(redis.data.has(districtProfileKey("Bemowo"))).toBe(true);
    const cached = JSON.parse((await redis.get(machineProfileKey("m1")))!);
    expect(cached.district).toBe("Mokotów");
    expect(cached.emptied.totalEvents).toBeGreaterThanOrEqual(50);

    const service = createPredictionService({
      redis,
      catalog: () => catalog,
      status: () => status,
      now: () => NOW,
    });
    const calls = repo.transitionCalls;

    const m1 = await service.predict("m1", 60);
    expect(m1.basis).toBe("profile");
    expect(m1.pEmptied).toBeGreaterThan(0.5);
    expect(m1.pEmptied).toBeLessThanOrEqual(1);

    // Fewer than 5 transitions → district prior.
    expect((await service.predict("m2", 60)).basis).toBe("district_prior");
    // Never observed, but its district has data → district prior from cache.
    expect((await service.predict("m4", 60)).basis).toBe("district_prior");
    // Alone in a district with too little data.
    expect(await service.predict("m3", 60)).toEqual({
      machineId: "m3",
      horizonMin: 60,
      pAvailable: null,
      pEmptied: null,
      basis: "insufficient_data",
    });
    expect(repo.transitionCalls).toBe(calls);
  });
});

describe("GET /v1/machines/{machineId}/prediction", () => {
  let runtime: Runtime;
  let app: Awaited<ReturnType<typeof buildApp>>;
  let auth: { authorization: string };
  let repo: FakePredictionRepo;

  const services: BottleMapModule = {
    name: "fake-services",
    async init(ctx) {
      ctx.services.catalog = catalog;
      ctx.services.status = status;
    },
  };

  beforeEach(async () => {
    repo = new FakePredictionRepo(history());
    runtime = await fakeRuntime([services, createPredictionModule({ repo: () => repo })], { now: () => NOW });
    await recomputeProfiles({ repo, redis: runtime.ctx.redis, catalog: () => catalog }, NOW);
    app = await buildApp(runtime, "read");
    auth = { authorization: `Bearer ${await signSession(runtime.ctx.config.SESSION_SECRET, "u1")}` };
  });

  it("returns pEmptied in [0, 1] and a basis for a FULL machine, served from cache", async () => {
    const calls = repo.transitionCalls;
    const res = await app.inject({ url: "/v1/machines/m1/prediction?horizon=60", headers: auth });
    expect(res.statusCode).toBe(200);
    assertMatchesContract("/v1/machines/{machineId}/prediction", "get", 200, res.json());
    expect(res.json()).toMatchObject({ machineId: "m1", horizonMin: 60, basis: "profile" });
    expect(res.json().pEmptied).toBeGreaterThanOrEqual(0);
    expect(res.json().pEmptied).toBeLessThanOrEqual(1);
    expect(repo.transitionCalls).toBe(calls);
    expect(runtime.ctx.services.prediction).toBeDefined();
  });

  it("defaults the horizon to 60 and validates its range", async () => {
    expect((await app.inject({ url: "/v1/machines/m1/prediction", headers: auth })).json().horizonMin).toBe(
      60,
    );
    const bad = await app.inject({ url: "/v1/machines/m1/prediction?horizon=5", headers: auth });
    expect(bad.statusCode).toBe(400);
  });

  it("returns 404 for an unknown machine and 401 without credentials", async () => {
    const res = await app.inject({ url: "/v1/machines/nope/prediction", headers: auth });
    expect(res.statusCode).toBe(404);
    assertMatchesContract("/v1/machines/{machineId}/prediction", "get", 404, res.json());
    expect((await app.inject({ url: "/v1/machines/m1/prediction" })).statusCode).toBe(401);
  });
});

describe("outcomes and calibration", () => {
  it("tracks pEmptied for FULL and pAvailable for WORKING machines only", () => {
    const p = { machineId: "m", horizonMin: 60, pAvailable: 0.7, pEmptied: 0.7, basis: "profile" as const };
    expect(trackedOutcome("FULL", p, NOW)).toMatchObject({ kind: "emptied", probability: 0.7 });
    expect(trackedOutcome("WORKING", { ...p, pEmptied: null }, NOW)).toMatchObject({
      kind: "available",
      probability: 0.7,
    });
    expect(trackedOutcome("UNKNOWN", p, NOW)).toBeNull();
    expect(trackedOutcome("FULL", { ...p, pEmptied: null, basis: "insufficient_data" }, NOW)).toBeNull();
  });

  it("updates the Brier score and reliability bins when horizons elapse", async () => {
    const redis = fakeRedis();
    const repo = new FakePredictionRepo();
    repo.toResolve = [
      { kind: "emptied", probability: 0.8, outcome: true },
      { kind: "emptied", probability: 0.8, outcome: false },
      { kind: "emptied", probability: 0.1, outcome: false },
      { kind: "available", probability: 0.9, outcome: true },
    ];
    expect(await resolveOutcomes(repo, redis, NOW)).toBe(4);
    const c = await readCalibration(redis, NOW);
    expect(c.emptied.n).toBe(3);
    expect(c.emptied.brier).toBeCloseTo((0.04 + 0.64 + 0.01) / 3, 6);
    expect(c.emptied.bins).toEqual([
      { from: 0.1, to: 0.2, n: 1, meanPredicted: 0.1, observed: 0 },
      { from: 0.8, to: 0.9, n: 2, meanPredicted: 0.8, observed: 0.5 },
    ]);
    expect(c.available).toMatchObject({ n: 1, brier: expect.closeTo(0.01, 6) });

    await recordCalibration(redis, [{ kind: "available", probability: 0.9, outcome: false }], NOW);
    expect((await readCalibration(redis, NOW)).available.n).toBe(2);
  });

  it("records predictions of profiled machines in the hourly job", async () => {
    const repo = new FakePredictionRepo(history());
    const runtime = await fakeRuntime(
      [
        {
          name: "fake-services",
          async init(ctx) {
            ctx.services.catalog = catalog;
            ctx.services.status = status;
          },
        },
        createPredictionModule({ repo: () => repo }),
      ],
      { now: () => NOW },
    );
    const module = runtime.modules.find((m) => m.name === "prediction")!;
    await module.jobs!(runtime.ctx)
      .find((j) => j.name === "prediction.profiles")!
      .run();
    expect(repo.outcomes.map((o) => [o.machineId, o.kind])).toEqual([
      ["m1", "emptied"],
      ["m2", "emptied"],
    ]);
    expect(repo.outcomes[0]!.horizonMin).toBe(60);
  });
});

describe("prediction.changed", () => {
  it("emits when a status change moves the prediction, not on repeats", async () => {
    const redis = fakeRedis();
    const repo = new FakePredictionRepo(history());
    await recomputeProfiles({ repo, redis, catalog: () => catalog }, NOW);
    const service = createPredictionService({
      redis,
      catalog: () => catalog,
      status: () => status,
      now: () => NOW,
    });
    const consumer = predictionChangeConsumer(repo, redis, service);

    await consumer.handle(statusChanged("m1", "FULL"));
    await consumer.handle(statusChanged("m1", "FULL"));
    expect(repo.published).toHaveLength(1);
    expect(repo.published[0]).toMatchObject({ machineId: "m1", horizonMin: 60 });

    await consumer.handle(statusChanged("m1", "UNKNOWN"));
    expect(repo.published).toHaveLength(2);
    expect(repo.published[1]).toMatchObject({ pAvailable: null, pEmptied: null });

    await consumer.handle(statusChanged("nope", "FULL"));
    expect(repo.published).toHaveLength(2);
  });
});

// ------------------------------------------------------------------------------------ integration

describe.skipIf(!hasInfra)("prediction (integration)", () => {
  let runtime: Runtime;
  beforeAll(async () => {
    runtime = await infraRuntime([]);
    await migrate(runtime.ctx.sql, () => {});
  });
  afterAll(() => runtime?.close());

  it("streams transitions and resolves outcomes against status_events", async () => {
    const { sql } = runtime.ctx;
    const repo = pgPredictionRepo(sql);
    const machineId = crypto.randomUUID();
    const t0 = new Date(Date.now() - 3 * HOUR);
    await sql`
      insert into status_events (machine_id, at, status, confidence, changed) values
        (${machineId}, ${t0}, 'FULL', 0.9, true),
        (${machineId}, ${new Date(t0.getTime() + 30 * MINUTE)}, 'WORKING', 0.9, true)`;
    const seen: Transition[] = [];
    for await (const t of repo.transitions(new Date(t0.getTime() - HOUR)))
      if (t.machineId === machineId) seen.push(t);
    expect(seen.map((t) => t.status)).toEqual(["FULL", "WORKING"]);

    await repo.insertOutcomes([
      { machineId, predictedAt: t0, horizonMin: 60, kind: "emptied", probability: 0.7 },
      { machineId, predictedAt: t0, horizonMin: 120, kind: "available", probability: 0.6 },
    ]);
    const resolved = await repo.resolveDue(new Date(), 10_000);
    expect(resolved).toEqual(
      expect.arrayContaining([
        { kind: "emptied", probability: 0.7, outcome: true },
        { kind: "available", probability: 0.6, outcome: true },
      ]),
    );
  });
});
