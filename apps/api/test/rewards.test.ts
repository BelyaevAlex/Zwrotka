import { assertMatchesContract } from "@bottlemap/contracts/testing";
import { HOUR, type LevelId } from "@bottlemap/domain";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { buildApp } from "../src/app";
import type { BottleMapModule } from "../src/context";
import { migrate } from "../src/db/migrate";
import type { EventEnvelope, EventMap, EventType } from "../src/events/types";
import { signSession } from "../src/http/auth";
import { createRewardsModule } from "../src/modules/rewards";
import { autoConfirmPending, ledgerConsumer, reportSourceId } from "../src/modules/rewards/ledger";
import { rankingKey, rebuildDistrictRanking, warsawMonth } from "../src/modules/rewards/ranking";
import {
  pgRewardsRepo,
  type PointsTotals,
  type RedeemTx,
  type RewardRow,
  type RewardsRepo,
  type StoredRedemption,
} from "../src/modules/rewards/repo";
import type { Runtime } from "../src/runtime";
import type { MachineRef } from "../src/services";
import { hasInfra, infraRuntime } from "./helpers";
import { fakeRedis, fakeRuntime, testClock } from "./rewards.fakes";

// ------------------------------------------------------------------------------------ fakes

interface Entry {
  id: string;
  userId: string;
  delta: number;
  reason: string;
  sourceEventId: string;
  status: "pending" | "confirmed" | "reversed";
  district: string | null;
  createdAt: Date;
}

const CATALOG: RewardRow[] = [
  { id: "kawa-zabka", title: "Kawa w Żabce", cost: 1000, partner: "Żabka" },
  { id: "bilet-mpk-20", title: "Bilet MPK 20 min", cost: 1500, partner: "MPK" },
];

class FakeRewardsRepo implements RewardsRepo {
  ledger: Entry[] = [];
  levels = new Map<string, number>();
  redemptions: (StoredRedemption & { userId: string; key: string })[] = [];
  coupons: { code: string; rewardId: string; taken: boolean }[] = [];
  zappkaLinked = new Set<string>();
  userDistrict = new Map<string, string>();
  events: { type: EventType; payload: unknown }[] = [];
  monthlyCalls = 0;
  private seq = 0;
  private lock: Promise<unknown> = Promise.resolve();

  constructor(private now: () => Date) {}

  /** Seeds confirmed points earned from reports. */
  seed(userId: string, points: number, district: string | null = null) {
    this.ledger.push({
      id: String(++this.seq),
      userId,
      delta: points,
      reason: "report",
      sourceEventId: `seed:${this.seq}`,
      status: "confirmed",
      district,
      createdAt: this.now(),
    });
  }

  async addPending(e: Parameters<RewardsRepo["addPending"]>[0]) {
    if (this.ledger.some((x) => x.sourceEventId === e.sourceEventId)) return false;
    this.ledger.push({
      id: String(++this.seq),
      userId: e.userId,
      delta: e.delta,
      reason: e.reason,
      sourceEventId: e.sourceEventId,
      status: "pending",
      district: this.userDistrict.get(e.userId) ?? e.fallbackDistrict,
      createdAt: this.now(),
    });
    return true;
  }
  async settle(sourceEventId: string, status: "confirmed" | "reversed") {
    const e = this.ledger.find((x) => x.sourceEventId === sourceEventId && x.status === "pending");
    if (!e) return null;
    e.status = status;
    return e.userId;
  }
  async autoConfirm(before: Date) {
    const users = new Set<string>();
    for (const e of this.ledger)
      if (e.status === "pending" && e.delta > 0 && e.createdAt <= before) {
        e.status = "confirmed";
        users.add(e.userId);
      }
    return [...users];
  }
  async totals(userId: string): Promise<PointsTotals> {
    const mine = this.ledger.filter((e) => e.userId === userId);
    const sum = (f: (e: Entry) => boolean) => mine.filter(f).reduce((a, e) => a + e.delta, 0);
    return {
      confirmed: sum((e) => e.status === "confirmed" || (e.status === "pending" && e.delta < 0)),
      pending: sum((e) => e.status === "pending" && e.delta >= 0),
      lifetime: sum((e) => e.status === "confirmed" && e.delta > 0),
      reports: mine.filter((e) => e.reason === "report" && e.status !== "reversed").length,
    };
  }
  async raiseLevel(userId: string, level: LevelId, rank: number) {
    const current = this.levels.get(userId);
    if (current !== undefined && current >= rank) return false;
    this.levels.set(userId, rank);
    if (rank === 0) return false;
    this.events.push({ type: "rewards.level_up", payload: { userId, level } });
    return true;
  }
  async monthlyDistrictPoints(month: string) {
    this.monthlyCalls++;
    const by = new Map<string, number>();
    for (const e of this.ledger)
      if (
        e.status === "confirmed" &&
        e.reason === "report" &&
        e.district &&
        warsawMonth(e.createdAt) === month
      )
        by.set(e.district, (by.get(e.district) ?? 0) + e.delta);
    return [...by].map(([district, points]) => ({ district, points }));
  }
  async listRewards() {
    return CATALOG;
  }
  inRedeemTransaction<T>(userId: string, fn: (tx: RedeemTx) => Promise<T>): Promise<T> {
    const run = this.lock.then(async () => {
      // Snapshot for rollback on error.
      const snapshot = {
        ledger: this.ledger.map((e) => ({ ...e })),
        redemptions: [...this.redemptions],
        coupons: this.coupons.map((c) => ({ ...c })),
      };
      try {
        return await fn({
          findRedemption: async (uid, key) =>
            this.redemptions.find((r) => r.userId === uid && r.key === key) ?? null,
          getReward: async (id) => CATALOG.find((r) => r.id === id) ?? null,
          totals: (uid) => this.totals(uid),
          isZappkaLinked: async (uid) => this.zappkaLinked.has(uid),
          debit: async (uid, amount, sourceEventId) => {
            if (this.ledger.some((e) => e.sourceEventId === sourceEventId))
              throw new Error("unique violation");
            const id = String(++this.seq);
            this.ledger.push({
              id,
              userId: uid,
              delta: -amount,
              reason: "redemption",
              sourceEventId,
              status: "confirmed",
              district: null,
              createdAt: this.now(),
            });
            return id;
          },
          takeCoupon: async (rewardId) => {
            const c = this.coupons.find((x) => x.rewardId === rewardId && !x.taken);
            if (!c) return null;
            c.taken = true;
            return c.code;
          },
          insertRedemption: async (r) => {
            const id = `red-${++this.seq}`;
            this.redemptions.push({
              id,
              userId: r.userId,
              key: r.idempotencyKey,
              rewardId: r.rewardId,
              balanceAfter: r.balanceAfter,
              fulfilment: r.fulfilment,
            });
            return id;
          },
        });
      } catch (err) {
        Object.assign(this, snapshot);
        throw err;
      }
    });
    this.lock = run.catch(() => {});
    void userId;
    return run;
  }
  async setZappkaLinked(userId: string) {
    this.zappkaLinked.add(userId);
  }
}

const machine: MachineRef = {
  machineId: "m1",
  storeId: "s1",
  storeLocation: { lat: 52.23, lng: 21.01 },
  district: "Mokotów",
  accepts: ["PET"],
  openingHours: [[], [], [], [], [], [], []],
};

const fakeCatalog: BottleMapModule = {
  name: "fake-catalog",
  async init(ctx) {
    ctx.services.catalog = {
      getMachine: async (id) => (id === "m1" ? machine : null),
      getStoreDetail: async () => null,
      machineIdsForStores: async () => new Map(),
    };
  },
};

let seq = 0;
const envelope = <T extends EventType>(type: T, payload: EventMap[T]): EventEnvelope =>
  ({ id: String(++seq), type, payload, createdAt: new Date().toISOString() }) as EventEnvelope;

// ------------------------------------------------------------------------------------ ledger

describe("ledger writer", () => {
  let clock: ReturnType<typeof testClock>;
  let repo: FakeRewardsRepo;
  let consumer: ReturnType<typeof ledgerConsumer>;
  const catalog = {
    getMachine: async (id: string) => (id === "m1" ? machine : null),
    getStoreDetail: async () => null,
    machineIdsForStores: async () => new Map(),
  };
  const submitted = (reportId: string, userId = "u1") =>
    envelope("report.submitted", {
      reportId,
      userId,
      machineId: "m1",
      kind: "FULL",
      at: "2026-10-28T16:00:00Z",
    });

  beforeEach(() => {
    clock = testClock();
    repo = new FakeRewardsRepo(clock.now);
    consumer = ledgerConsumer(repo, () => catalog);
  });

  it("writes exactly one pending entry when report.submitted is delivered twice", async () => {
    await consumer.handle(submitted("r1"));
    await consumer.handle(submitted("r1"));
    expect(repo.ledger).toHaveLength(1);
    expect(repo.ledger[0]).toMatchObject({
      sourceEventId: reportSourceId("r1"),
      status: "pending",
      delta: 10,
      district: "Mokotów",
    });
  });

  it("prefers the user's own district over the store's", async () => {
    repo.userDistrict.set("u1", "Wola");
    await consumer.handle(submitted("r1"));
    expect(repo.ledger[0]!.district).toBe("Wola");
  });

  it("confirms on a confirmed verdict, reverses on contradiction, keeps inconclusive pending", async () => {
    for (const id of ["r1", "r2", "r3"]) await consumer.handle(submitted(id));
    await consumer.handle(envelope("report.judged", { reportId: "r1", userId: "u1", verdict: "confirmed" }));
    await consumer.handle(
      envelope("report.judged", { reportId: "r2", userId: "u1", verdict: "contradicted" }),
    );
    await consumer.handle(
      envelope("report.judged", { reportId: "r3", userId: "u1", verdict: "inconclusive" }),
    );
    expect(repo.ledger.map((e) => e.status)).toEqual(["confirmed", "reversed", "pending"]);
    // A redelivered verdict does not flip a settled entry.
    await consumer.handle(envelope("report.judged", { reportId: "r2", userId: "u1", verdict: "confirmed" }));
    expect(repo.ledger[1]!.status).toBe("reversed");
    expect(await repo.totals("u1")).toEqual({ confirmed: 10, pending: 10, lifetime: 10, reports: 2 });
  });

  it("auto-confirms pending points after 2 hours without contradiction", async () => {
    await consumer.handle(submitted("r1"));
    clock.advance(HOUR + 59 * 60_000);
    await autoConfirmPending(repo, clock.now());
    expect(repo.ledger[0]!.status).toBe("pending");
    clock.advance(60_000);
    await autoConfirmPending(repo, clock.now());
    expect(repo.ledger[0]!.status).toBe("confirmed");
  });

  it("emits rewards.level_up once when lifetime points cross the Platynowy threshold", async () => {
    repo.seed("u1", 1490);
    await repo.raiseLevel("u1", "gold", 2);
    repo.events = [];
    await consumer.handle(submitted("r1"));
    await consumer.handle(envelope("report.judged", { reportId: "r1", userId: "u1", verdict: "confirmed" }));
    expect(repo.events).toEqual([{ type: "rewards.level_up", payload: { userId: "u1", level: "platinum" } }]);
    await consumer.handle(envelope("report.judged", { reportId: "r1", userId: "u1", verdict: "confirmed" }));
    await autoConfirmPending(repo, new Date(clock.now().getTime() + 3 * HOUR));
    expect(repo.events).toHaveLength(1);
  });

  it("does not announce the initial bronze level", async () => {
    await consumer.handle(submitted("r1"));
    await consumer.handle(envelope("report.judged", { reportId: "r1", userId: "u1", verdict: "confirmed" }));
    expect(repo.events).toEqual([]);
  });
});

// ------------------------------------------------------------------------------------ HTTP

describe("rewards HTTP", () => {
  let clock: ReturnType<typeof testClock>;
  let repo: FakeRewardsRepo;
  let runtime: Runtime;
  let app: Awaited<ReturnType<typeof buildApp>>;
  let auth: { authorization: string };

  beforeEach(async () => {
    clock = testClock();
    repo = new FakeRewardsRepo(clock.now);
    runtime = await fakeRuntime([fakeCatalog, createRewardsModule({ repo: () => repo })], { now: clock.now });
    app = await buildApp(runtime, "all");
    auth = { authorization: `Bearer ${await signSession(runtime.ctx.config.SESSION_SECRET, "u1")}` };
  });

  const redeem = (rewardId: string, key: string) =>
    app.inject({
      method: "POST",
      url: `/v1/rewards/${rewardId}/redeem`,
      headers: { ...auth, "idempotency-key": key },
    });

  it("GET /v1/me/points returns balance, pending, level progress (260 do Platyny) and stats", async () => {
    repo.seed("u1", 1240);
    await repo.addPending({
      userId: "u1",
      delta: 10,
      reason: "report",
      sourceEventId: "x",
      fallbackDistrict: null,
    });
    const res = await app.inject({ url: "/v1/me/points", headers: auth });
    expect(res.statusCode).toBe(200);
    assertMatchesContract("/v1/me/points", "get", 200, res.json());
    expect(res.json()).toMatchObject({
      balance: 1240,
      pending: 10,
      lifetime: 1240,
      level: { id: "gold", name: "Złoty", next: { id: "platinum", missing: 260 } },
      stats: { reports: 2 },
    });
  });

  it("GET /v1/rewards shows affordability and the missing points", async () => {
    repo.seed("u1", 1240);
    const res = await app.inject({ url: "/v1/rewards", headers: auth });
    assertMatchesContract("/v1/rewards", "get", 200, res.json());
    expect(res.json().items).toEqual([
      { id: "kawa-zabka", title: "Kawa w Żabce", cost: 1000, partner: "Żabka", affordable: true },
      {
        id: "bilet-mpk-20",
        title: "Bilet MPK 20 min",
        cost: 1500,
        partner: "MPK",
        affordable: false,
        missing: 260,
      },
    ]);
  });

  it("redeems coffee: −1000 ledger entry, coupon fulfilment, balance 240", async () => {
    repo.seed("u1", 1240);
    repo.coupons.push({ code: "ZABKA-KAWA-0001", rewardId: "kawa-zabka", taken: false });
    const res = await redeem("kawa-zabka", "key-00000001");
    expect(res.statusCode).toBe(200);
    assertMatchesContract("/v1/rewards/{rewardId}/redeem", "post", 200, res.json());
    expect(res.json()).toMatchObject({
      rewardId: "kawa-zabka",
      balance: 240,
      fulfilment: { method: "coupon", couponCode: "ZABKA-KAWA-0001" },
    });
    expect(repo.ledger.filter((e) => e.delta === -1000)).toHaveLength(1);
    expect((await repo.totals("u1")).confirmed).toBe(240);
  });

  it("replays the original result on retry with the same Idempotency-Key (no second debit)", async () => {
    repo.seed("u1", 2500);
    const [a, b] = await Promise.all([
      redeem("kawa-zabka", "key-00000002"),
      redeem("kawa-zabka", "key-00000002"),
    ]);
    const c = await redeem("kawa-zabka", "key-00000002");
    expect(a.json()).toEqual(b.json());
    expect(c.json()).toEqual(a.json());
    expect(repo.ledger.filter((e) => e.reason === "redemption")).toHaveLength(1);
    expect((await repo.totals("u1")).confirmed).toBe(1500);
  });

  it("rejects reusing a key for another reward with 409", async () => {
    repo.seed("u1", 5000);
    await redeem("kawa-zabka", "key-00000003");
    const res = await redeem("bilet-mpk-20", "key-00000003");
    expect(res.statusCode).toBe(409);
    assertMatchesContract("/v1/rewards/{rewardId}/redeem", "post", 409, res.json());
    expect(res.json().code).toBe("IDEMPOTENCY_KEY_REUSED");
  });

  it("rejects redemption without enough points (422) and without a key (400)", async () => {
    repo.seed("u1", 740);
    const res = await redeem("kawa-zabka", "key-00000004");
    expect(res.statusCode).toBe(422);
    assertMatchesContract("/v1/rewards/{rewardId}/redeem", "post", 422, res.json());
    expect(res.json()).toMatchObject({ code: "INSUFFICIENT_POINTS", detail: "Brakuje 260 pkt" });
    const noKey = await app.inject({ method: "POST", url: "/v1/rewards/kawa-zabka/redeem", headers: auth });
    expect(noKey.statusCode).toBe(400);
    expect(repo.ledger).toHaveLength(1);
  });

  it("rolls back the debit when no coupon can be issued in production", async () => {
    const prod = await fakeRuntime([fakeCatalog, createRewardsModule({ repo: () => repo })], {
      now: clock.now,
      config: { NODE_ENV: "production", SESSION_SECRET: "test-production-session-secret-0123456789abcdef" },
    });
    const prodApp = await buildApp(prod, "write");
    repo.seed("u1", 1240);
    const res = await prodApp.inject({
      method: "POST",
      url: "/v1/rewards/kawa-zabka/redeem",
      // The production config uses its own session secret, so sign a token for it.
      headers: {
        authorization: `Bearer ${await signSession(prod.ctx.config.SESSION_SECRET, "u1")}`,
        "idempotency-key": "key-00000005",
      },
    });
    expect(res.statusCode).toBe(409);
    expect(res.json().code).toBe("OUT_OF_STOCK");
    expect(repo.ledger.filter((e) => e.delta < 0)).toHaveLength(0);
  });

  it("generates development coupon codes when the pool is empty outside production", async () => {
    repo.seed("u1", 1240);
    const res = await redeem("kawa-zabka", "key-00000006");
    expect(res.json().fulfilment.couponCode).toMatch(/^DEV-[0-9A-F]{8}$/);
  });

  describe("Żappka (assumption A5)", () => {
    it("hides linking when the adapter has no Żappka support", async () => {
      const res = await app.inject({
        method: "POST",
        url: "/v1/me/zappka",
        headers: auth,
        payload: { authorizationCode: "abc" },
      });
      expect(res.statusCode).toBe(404);
      assertMatchesContract("/v1/me/zappka", "post", 404, res.json());
      expect(res.json().code).toBe("ZAPPKA_UNAVAILABLE");
    });

    it("links the account and fulfils rewards through Żappka with the same idempotency key", async () => {
      const zappka = {
        link: vi.fn(async () => {}),
        fulfilReward: vi.fn(async () => ({ reference: "zappsy-123" })),
      };
      runtime.ctx.capabilities.zappka = true;
      runtime.ctx.services.zappka = zappka;
      const link = await app.inject({
        method: "POST",
        url: "/v1/me/zappka",
        headers: auth,
        payload: { authorizationCode: "oauth-code" },
      });
      expect(link.statusCode).toBe(204);
      expect(zappka.link).toHaveBeenCalledWith("u1", "oauth-code");
      expect(repo.zappkaLinked.has("u1")).toBe(true);

      repo.seed("u1", 1240);
      const res = await redeem("kawa-zabka", "key-00000007");
      expect(res.json()).toMatchObject({ balance: 240, fulfilment: { method: "zappka" } });
      expect(zappka.fulfilReward).toHaveBeenCalledWith("u1", "kawa-zabka", "key-00000007");
    });

    it("falls back to coupons for users who have not linked Żappka", async () => {
      runtime.ctx.capabilities.zappka = true;
      runtime.ctx.services.zappka = { link: async () => {}, fulfilReward: vi.fn() };
      repo.seed("u1", 1240);
      const res = await redeem("kawa-zabka", "key-00000008");
      expect(res.json().fulfilment.method).toBe("coupon");
    });
  });

  it("serves the district ranking from the Redis projection without querying the ledger", async () => {
    repo.seed("a", 300, "Mokotów");
    repo.seed("b", 600, "Wola");
    repo.seed("c", 150, "Mokotów");
    repo.seed("d", 200, "Ursynów");
    expect(await rebuildDistrictRanking(repo, runtime.ctx.redis, clock.now())).toBe(3);
    const calls = repo.monthlyCalls;

    const res = await app.inject({ url: "/v1/rankings/districts?limit=2", headers: auth });
    expect(res.statusCode).toBe(200);
    assertMatchesContract("/v1/rankings/districts", "get", 200, res.json());
    expect(res.json()).toEqual({
      month: "2026-10",
      items: [
        { rank: 1, district: "Wola", points: 600, relative: 1 },
        { rank: 2, district: "Mokotów", points: 450, relative: 0.75 },
      ],
    });
    expect(repo.monthlyCalls).toBe(calls);
  });

  it("rebuilds the ranking idempotently and clears it when the month has no points", async () => {
    const redis = fakeRedis();
    repo.seed("a", 300, "Mokotów");
    await rebuildDistrictRanking(repo, redis, clock.now());
    await rebuildDistrictRanking(repo, redis, clock.now());
    expect(await redis.zrevrange(rankingKey("2026-10"), 0, -1, "WITHSCORES")).toEqual(["Mokotów", "300"]);
    clock.set("2026-11-15T12:00:00Z");
    await rebuildDistrictRanking(repo, redis, clock.now());
    expect(redis.data.has(rankingKey("2026-11"))).toBe(false);
  });
});

describe("warsawMonth", () => {
  it("uses Europe/Warsaw month boundaries", () => {
    expect(warsawMonth(new Date("2026-10-31T23:30:00Z"))).toBe("2026-11");
    expect(warsawMonth(new Date("2026-10-31T22:59:00Z"))).toBe("2026-10");
  });
});

// ------------------------------------------------------------------------------------ integration

describe.skipIf(!hasInfra)("rewards ledger (integration)", () => {
  let runtime: Runtime;
  beforeAll(async () => {
    runtime = await infraRuntime([]);
    await migrate(runtime.ctx.sql, () => {});
  });
  afterAll(() => runtime?.close());

  it("is idempotent per source event and redeems exactly once", async () => {
    const { sql } = runtime.ctx;
    const repo = pgRewardsRepo(sql);
    const [user] = await sql<{ id: string }[]>`
      insert into users (device_id, district) values (${"d-" + Date.now() + Math.random()}, 'Wola') returning id`;
    const uid = user!.id;
    const source = `report:${uid}`;
    expect(
      await repo.addPending({
        userId: uid,
        delta: 1240,
        reason: "report",
        sourceEventId: source,
        fallbackDistrict: null,
      }),
    ).toBe(true);
    expect(
      await repo.addPending({
        userId: uid,
        delta: 1240,
        reason: "report",
        sourceEventId: source,
        fallbackDistrict: null,
      }),
    ).toBe(false);
    expect(await repo.settle(source, "confirmed")).toBe(uid);
    expect(await repo.totals(uid)).toEqual({ confirmed: 1240, pending: 0, lifetime: 1240, reports: 1 });
    expect(await repo.raiseLevel(uid, "gold", 2)).toBe(true);
    expect(await repo.raiseLevel(uid, "gold", 2)).toBe(false);

    const { redeemReward } = await import("../src/modules/rewards/redeem");
    const deps = { repo, zappka: () => undefined, allowGeneratedCoupons: true };
    const [a, b] = await Promise.all([
      redeemReward(deps, uid, "kawa-zabka", "integration-key-1"),
      redeemReward(deps, uid, "kawa-zabka", "integration-key-1"),
    ]);
    expect(a).toEqual(b);
    expect(a.balance).toBe(240);
    expect((await repo.totals(uid)).confirmed).toBe(240);
    const month = warsawMonth(new Date());
    expect(
      (await repo.monthlyDistrictPoints(month)).find((r) => r.district === "Wola")?.points,
    ).toBeGreaterThanOrEqual(1240);
  });
});
