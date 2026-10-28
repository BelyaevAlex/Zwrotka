import type { MachineStatus } from "@bottlemap/contracts";
import { assertMatchesContract } from "@bottlemap/contracts/testing";
import {
  MINUTE,
  NEW_USER_TRUST,
  coarsen,
  type LatLng,
  type ReportKind,
  type TelemetrySample,
  type Trust,
  type Verdict,
} from "@bottlemap/domain";
import sharp from "sharp";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../src/app";
import { loadConfig } from "../src/config";
import type { BottleMapModule } from "../src/context";
import { migrate } from "../src/db/migrate";
import type { EventMap } from "../src/events/types";
import { signSession } from "../src/http/auth";
import { createReportsModule, trustService } from "../src/modules/reports";
import {
  clearRawLocations,
  contradictedByFreshTelemetry,
  judgeDueReports,
} from "../src/modules/reports/judging";
import {
  moderatePendingPhotos,
  publishedPhotoKey,
  s3PhotoStorage,
  stripExif,
  type PhotoStorage,
} from "../src/modules/reports/photos";
import { pgReportsRepo, type DueReport, type NewReport, type ReportsRepo } from "../src/modules/reports/repo";
import type { MachineRef } from "../src/services";
import type { Runtime } from "../src/runtime";
import { hasInfra, infraRuntime } from "./helpers";
import { fakeRuntime, testClock } from "./rewards.fakes";

// ------------------------------------------------------------------------------------ fakes

interface StoredReport extends NewReport {
  id: string;
  rawLocation: LatLng | null;
  photoStatus: "pending" | "approved" | "rejected" | null;
  verdict: Verdict | null;
}

class FakeReportsRepo implements ReportsRepo {
  reports: StoredReport[] = [];
  trust = new Map<string, Trust>();
  anonymous = new Set<string>();
  telemetry: TelemetrySample[] = [];
  events: { type: keyof EventMap; payload: unknown }[] = [];
  private seq = 0;
  private lock: Promise<unknown> = Promise.resolve();

  inUserTransaction<T>(userId: string, fn: Parameters<ReportsRepo["inUserTransaction"]>[1]): Promise<T> {
    const run = this.lock.then(() =>
      fn({
        reporterContext: async (uid, machineId, now) => {
          const mine = this.reports.filter((r) => r.userId === uid).sort((a, b) => +b.at - +a.at);
          const startOfDay = new Date(now);
          startOfDay.setUTCHours(0, 0, 0, 0);
          const prev = mine[0];
          return {
            trust: this.trust.get(uid) ?? NEW_USER_TRUST,
            lastReportForMachineAt: mine.find((r) => r.machineId === machineId)?.at,
            reportsToday: mine.filter((r) => r.at >= startOfDay).length,
            previousReport: prev
              ? { at: prev.at, location: prev.rawLocation ?? prev.coarseLocation }
              : undefined,
            anonymous: this.anonymous.has(uid),
          };
        },
        adjustTrust: async (uid, d) => {
          const t = this.trust.get(uid) ?? NEW_USER_TRUST;
          this.trust.set(uid, { alpha: t.alpha + d.alpha, beta: t.beta + d.beta });
        },
        insertReport: async (r) => {
          const id = `r${++this.seq}`;
          this.reports.push({
            ...r,
            id,
            rawLocation: r.location,
            photoStatus: r.photoKey ? "pending" : null,
            verdict: null,
          });
          this.events.push({
            type: "report.submitted",
            payload: {
              reportId: id,
              userId: r.userId,
              machineId: r.machineId,
              kind: r.kind,
              at: r.at.toISOString(),
            },
          });
          return id;
        },
      }),
    );
    this.lock = run.catch(() => {});
    void userId;
    return run as Promise<T>;
  }
  async getTrust(userId: string) {
    return this.trust.get(userId) ?? null;
  }
  async dueForJudging(before: Date, limit: number): Promise<DueReport[]> {
    return this.reports
      .filter((r) => r.verdict === null && r.at <= before)
      .slice(0, limit)
      .map((r) => ({ id: r.id, userId: r.userId, machineId: r.machineId, kind: r.kind, at: r.at }));
  }
  async evidenceFor(report: DueReport, from: Date, to: Date) {
    return {
      reports: this.reports
        .filter(
          (r) =>
            r.machineId === report.machineId &&
            r.id !== report.id &&
            r.userId !== report.userId &&
            r.at >= from &&
            r.at <= to,
        )
        .map((r) => {
          const t = this.trust.get(r.userId) ?? NEW_USER_TRUST;
          return { kind: r.kind, at: r.at, trust: t.alpha / (t.alpha + t.beta) };
        }),
      telemetry: this.telemetry.filter((s) => s.machineId === report.machineId && s.at >= from && s.at <= to),
    };
  }
  async saveVerdict(report: DueReport, verdict: Verdict, delta: Trust) {
    const r = this.reports.find((x) => x.id === report.id)!;
    if (r.verdict) return false;
    r.verdict = verdict;
    r.rawLocation = null;
    const t = this.trust.get(r.userId) ?? NEW_USER_TRUST;
    this.trust.set(r.userId, { alpha: t.alpha + delta.alpha, beta: t.beta + delta.beta });
    this.events.push({ type: "report.judged", payload: { reportId: r.id, userId: r.userId, verdict } });
    return true;
  }
  async clearRawLocations(olderThan: Date) {
    let n = 0;
    for (const r of this.reports)
      if (r.rawLocation && (r.verdict || r.at < olderThan)) {
        r.rawLocation = null;
        n++;
      }
    return n;
  }
  async pendingPhotos(limit: number) {
    return this.reports
      .filter((r) => r.photoStatus === "pending" && r.photoKey)
      .slice(0, limit)
      .map((r) => ({ reportId: r.id, photoKey: r.photoKey!, at: r.at }));
  }
  async setPhotoResult(reportId: string, status: "approved" | "rejected", photoKey: string | null) {
    const r = this.reports.find((x) => x.id === reportId)!;
    r.photoStatus = status;
    r.photoKey = photoKey ?? undefined;
  }
  async recentPublicReports() {
    return [];
  }
}

class FakeStorage implements PhotoStorage {
  objects = new Map<string, Buffer>();
  async presignPut(key: string) {
    return `https://storage.test/bucket/${key}?X-Amz-Signature=abc`;
  }
  async get(key: string) {
    return this.objects.get(key) ?? null;
  }
  async put(key: string, body: Buffer) {
    this.objects.set(key, body);
  }
  async delete(key: string) {
    this.objects.delete(key);
  }
}

const STORE: LatLng = { lat: 52.2297, lng: 21.0122 };
const machines: Record<string, MachineRef> = {
  m1: {
    machineId: "m1",
    storeId: "s1",
    storeLocation: STORE,
    district: "Śródmieście",
    accepts: ["PET", "CAN"],
    openingHours: [[], [], [], [], [], [], []],
  },
  // ~20 km away (Pruszków-ish)
  m2: {
    machineId: "m2",
    storeId: "s2",
    storeLocation: { lat: 52.17, lng: 20.8 },
    district: null,
    accepts: ["PET"],
    openingHours: [[], [], [], [], [], [], []],
  },
};

/** Registers fake catalog and status services. */
const fakeServices: BottleMapModule = {
  name: "fake-services",
  async init(ctx) {
    ctx.services.catalog = {
      getMachine: async (id) => machines[id] ?? null,
      getStoreDetail: async () => null,
      machineIdsForStores: async () => new Map(),
    };
    ctx.services.status = {
      get: async (id): Promise<MachineStatus | null> =>
        id === "m1"
          ? {
              machineId: "m1",
              status: "WORKING",
              confidence: 0.82,
              queue: false,
              sources: ["reports"],
              computedAt: "2026-10-28T15:59:00.000Z",
            }
          : null,
      getMany: async () => new Map(),
    };
  },
};

/** A point `metres` north of `p`. */
const north = (p: LatLng, metres: number): LatLng => ({ lat: p.lat + metres / 111_320, lng: p.lng });

// ------------------------------------------------------------------------------------ HTTP

describe("POST /v1/reports", () => {
  let repo: FakeReportsRepo;
  let clock: ReturnType<typeof testClock>;
  let runtime: Runtime;
  let app: Awaited<ReturnType<typeof buildApp>>;
  let auth: { authorization: string };

  beforeEach(async () => {
    repo = new FakeReportsRepo();
    clock = testClock();
    runtime = await fakeRuntime(
      [fakeServices, createReportsModule({ repo: () => repo, storage: () => new FakeStorage() })],
      { now: clock.now },
    );
    app = await buildApp(runtime, "write");
    auth = { authorization: `Bearer ${await signSession(runtime.ctx.config.SESSION_SECRET, "u1")}` };
  });

  const submit = (body: Record<string, unknown>, headers = auth) =>
    app.inject({ method: "POST", url: "/v1/reports", headers, payload: body });

  it("accepts a valid report with pending points and current status, and enqueues report.submitted", async () => {
    const res = await submit({ machineId: "m1", kind: "FULL", location: north(STORE, 30), accuracyM: 20 });
    expect(res.statusCode).toBe(201);
    const body = res.json();
    assertMatchesContract("/v1/reports", "post", 201, body);
    expect(body).toMatchObject({ pendingPoints: 10, status: { machineId: "m1", status: "WORKING" } });
    expect(repo.reports).toHaveLength(1);
    expect(repo.events).toEqual([
      {
        type: "report.submitted",
        payload: {
          reportId: body.reportId,
          userId: "u1",
          machineId: "m1",
          kind: "FULL",
          at: "2026-10-28T16:00:00.000Z",
        },
      },
    ]);
    const stored = repo.reports[0]!;
    expect(stored.coarseLocation).toEqual(coarsen(north(STORE, 30)));
    expect(stored.trustAtReport).toBeCloseTo(0.4);
    expect(stored.proximity).toBeLessThan(1);
  });

  it("rejects a report 400 m away with TOO_FAR and stores nothing", async () => {
    const res = await submit({ machineId: "m1", kind: "FULL", location: north(STORE, 400), accuracyM: 10 });
    expect(res.statusCode).toBe(422);
    expect(res.headers["content-type"]).toContain("application/problem+json");
    assertMatchesContract("/v1/reports", "post", 422, res.json());
    expect(res.json().code).toBe("TOO_FAR");
    expect(repo.reports).toHaveLength(0);
    expect(repo.events).toHaveLength(0);
  });

  it("rejects poor GPS accuracy with LOW_ACCURACY", async () => {
    const res = await submit({ machineId: "m1", kind: "FULL", location: STORE, accuracyM: 80 });
    expect(res.json().code).toBe("LOW_ACCURACY");
  });

  it("rejects a repeated report within 10 minutes with COOLDOWN", async () => {
    expect((await submit({ machineId: "m1", kind: "FULL", location: STORE, accuracyM: 10 })).statusCode).toBe(
      201,
    );
    clock.advance(5 * MINUTE);
    const res = await submit({ machineId: "m1", kind: "WORKING", location: STORE, accuracyM: 10 });
    expect(res.statusCode).toBe(422);
    expect(res.json().code).toBe("COOLDOWN");
    clock.advance(6 * MINUTE);
    expect(
      (await submit({ machineId: "m1", kind: "WORKING", location: STORE, accuracyM: 10 })).statusCode,
    ).toBe(201);
  });

  it("enforces the daily limit of 20 reports", async () => {
    for (let i = 0; i < 20; i++) {
      expect(
        (await submit({ machineId: "m1", kind: "QUEUE", location: STORE, accuracyM: 5 })).statusCode,
      ).toBe(201);
      clock.advance(11 * MINUTE);
    }
    const res = await submit({ machineId: "m1", kind: "QUEUE", location: STORE, accuracyM: 5 });
    expect(res.json().code).toBe("DAILY_LIMIT");
  });

  it("rejects impossible travel and decreases the user's trust", async () => {
    await submit({ machineId: "m1", kind: "FULL", location: STORE, accuracyM: 10 });
    clock.advance(5 * MINUTE);
    const res = await submit({
      machineId: "m2",
      kind: "FULL",
      location: machines.m2!.storeLocation,
      accuracyM: 10,
    });
    expect(res.statusCode).toBe(422);
    expect(res.json().code).toBe("IMPOSSIBLE_TRAVEL");
    expect(repo.reports).toHaveLength(1);
    const trust = repo.trust.get("u1")!;
    expect(trust.beta).toBeGreaterThan(NEW_USER_TRUST.beta);
    expect(await trustService(repo).trustOf("u1")).toBeLessThan(0.4);
  });

  it("requires a signed-in user", async () => {
    const res = await submit(
      { machineId: "m1", kind: "FULL", location: STORE, accuracyM: 10 },
      {} as typeof auth,
    );
    expect(res.statusCode).toBe(401);
  });

  it("returns 404 for an unknown machine and 400 for an invalid body", async () => {
    expect(
      (await submit({ machineId: "nope", kind: "FULL", location: STORE, accuracyM: 10 })).statusCode,
    ).toBe(404);
    const bad = await submit({ machineId: "m1", kind: "EMPTY", location: STORE, accuracyM: 10 });
    expect(bad.statusCode).toBe(400);
    expect(bad.json().code).toBe("VALIDATION_ERROR");
  });

  it("only accepts photo keys issued to the reporting user", async () => {
    const other = await submit({
      machineId: "m1",
      kind: "BROKEN",
      location: STORE,
      accuracyM: 10,
      photoKey: "uploads/u2/x.jpg",
    });
    expect(other.json().code).toBe("INVALID_PHOTO_KEY");
    const own = await submit({
      machineId: "m1",
      kind: "BROKEN",
      location: STORE,
      accuracyM: 10,
      photoKey: "uploads/u1/x.jpg",
    });
    expect(own.statusCode).toBe(201);
    expect(repo.reports[0]!.photoStatus).toBe("pending");
  });

  it("snapshots the anonymous-reporting flag on the report", async () => {
    repo.anonymous.add("u1");
    await submit({ machineId: "m1", kind: "FULL", location: STORE, accuracyM: 10 });
    expect(repo.reports[0]!.anonymous).toBe(true);
  });

  it("issues a pre-signed photo upload in the user's quarantine prefix", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/v1/uploads/photo",
      headers: auth,
      payload: { contentType: "image/jpeg" },
    });
    expect(res.statusCode).toBe(201);
    assertMatchesContract("/v1/uploads/photo", "post", 201, res.json());
    expect(res.json().photoKey).toMatch(/^uploads\/u1\/[0-9a-f-]+\.jpg$/);
    expect(res.json().expiresAt).toBe("2026-10-28T16:10:00.000Z");
  });
});

describe("Turnstile bot check on POST /v1/reports", () => {
  const body = { machineId: "m1", kind: "FULL", location: STORE, accuracyM: 10 };

  async function setup(reply: () => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>) {
    const repo = new FakeReportsRepo();
    const calls: { url: string; body: URLSearchParams }[] = [];
    const runtime = await fakeRuntime(
      [
        fakeServices,
        createReportsModule({
          repo: () => repo,
          storage: () => new FakeStorage(),
          turnstileFetch: async (url, init) => {
            calls.push({ url, body: init.body });
            return reply();
          },
        }),
      ],
      { now: testClock().now, config: { TURNSTILE_SECRET_KEY: "ts-secret" } },
    );
    const app = await buildApp(runtime, "write");
    const auth = { authorization: `Bearer ${await signSession(runtime.ctx.config.SESSION_SECRET, "u1")}` };
    const submit = (payload: Record<string, unknown>) =>
      app.inject({ method: "POST", url: "/v1/reports", headers: auth, payload });
    return { repo, calls, submit };
  }
  const json =
    (v: unknown, ok = true, status = 200) =>
    async () => ({ ok, status, json: async () => v });

  it("verifies the token with Cloudflare before accepting the report", async () => {
    const { repo, calls, submit } = await setup(json({ success: true }));
    const res = await submit({ ...body, turnstileToken: "tok-1" });
    expect(res.statusCode).toBe(201);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe("https://challenges.cloudflare.com/turnstile/v0/siteverify");
    expect(calls[0]!.body.get("secret")).toBe("ts-secret");
    expect(calls[0]!.body.get("response")).toBe("tok-1");
    expect(repo.reports).toHaveLength(1);
  });

  it("rejects missing or invalid tokens with 422 BOT_CHECK_FAILED before other checks", async () => {
    const { repo, calls, submit } = await setup(json({ success: false, "error-codes": ["invalid"] }));
    const missing = await submit(body);
    expect(missing.statusCode).toBe(422);
    expect(missing.json().code).toBe("BOT_CHECK_FAILED");
    assertMatchesContract("/v1/reports", "post", 422, missing.json());
    expect(calls).toHaveLength(0);
    // Unknown machine would be 404, but the bot check runs first.
    const invalid = await submit({ ...body, machineId: "nope", turnstileToken: "bad" });
    expect(invalid.statusCode).toBe(422);
    expect(invalid.json().code).toBe("BOT_CHECK_FAILED");
    expect(repo.reports).toHaveLength(0);
  });

  it("answers 503 BOT_CHECK_UNAVAILABLE when Cloudflare cannot be reached", async () => {
    const { submit } = await setup(json({}, false, 500));
    const res = await submit({ ...body, turnstileToken: "tok" });
    expect(res.statusCode).toBe(503);
    expect(res.json().code).toBe("BOT_CHECK_UNAVAILABLE");
    assertMatchesContract("/v1/reports", "post", 503, res.json());
  });

  it("is skipped without a secret and still rejects API-key-only callers", async () => {
    const runtime = await fakeRuntime([
      fakeServices,
      createReportsModule({ repo: () => new FakeReportsRepo(), storage: () => new FakeStorage() }),
    ]);
    const app = await buildApp(runtime, "write");
    const token = await signSession(runtime.ctx.config.SESSION_SECRET, "u1");
    const ok = await app.inject({
      method: "POST",
      url: "/v1/reports",
      headers: { authorization: `Bearer ${token}` },
      payload: body,
    });
    expect(ok.statusCode).toBe(201);
    const anon = await app.inject({
      method: "POST",
      url: "/v1/reports",
      headers: { "x-api-key": "bm_live_whatever" },
      payload: body,
    });
    expect(anon.statusCode).toBe(401);
  });
});

// ------------------------------------------------------------------------------------ jobs

describe("trust evaluation job", () => {
  const T0 = new Date("2026-10-28T16:00:00Z");
  const add = (repo: FakeReportsRepo, userId: string, kind: ReportKind, at: Date) =>
    repo.inUserTransaction(userId, (tx) =>
      tx.insertReport({
        userId,
        machineId: "m1",
        kind,
        at,
        location: STORE,
        coarseLocation: coarsen(STORE),
        accuracyM: 10,
        distanceM: 0,
        proximity: 1,
        trustAtReport: 0.4,
        anonymous: false,
      }),
    );

  it("confirms a FULL report followed by telemetry fill ≥ 95% and increments α", async () => {
    const repo = new FakeReportsRepo();
    await add(repo, "u1", "FULL", T0);
    repo.telemetry.push({ machineId: "m1", at: new Date(T0.getTime() + 5 * MINUTE), fillPct: 97 });

    expect(await judgeDueReports(repo, new Date(T0.getTime() + 29 * MINUTE))).toBe(0);
    expect(await judgeDueReports(repo, new Date(T0.getTime() + 30 * MINUTE))).toBe(1);
    expect(repo.trust.get("u1")).toEqual({ alpha: NEW_USER_TRUST.alpha + 1, beta: NEW_USER_TRUST.beta });
    expect(repo.events.at(-1)).toEqual({
      type: "report.judged",
      payload: { reportId: "r1", userId: "u1", verdict: "confirmed" },
    });
    expect(repo.reports[0]!.rawLocation).toBeNull();
  });

  it("contradicts a BROKEN report against telemetry and two trusted WORKING reports and increments β", async () => {
    const repo = new FakeReportsRepo();
    repo.trust.set("u2", { alpha: 9, beta: 1 });
    repo.trust.set("u3", { alpha: 9, beta: 1 });
    await add(repo, "u1", "BROKEN", T0);
    await add(repo, "u2", "WORKING", new Date(T0.getTime() + 5 * MINUTE));
    await add(repo, "u3", "WORKING", new Date(T0.getTime() + 8 * MINUTE));
    repo.telemetry.push({ machineId: "m1", at: new Date(T0.getTime() + 2 * MINUTE), fillPct: 40 });

    await judgeDueReports(repo, new Date(T0.getTime() + 31 * MINUTE));
    expect(repo.reports[0]!.verdict).toBe("contradicted");
    expect(repo.trust.get("u1")).toEqual({ alpha: NEW_USER_TRUST.alpha, beta: NEW_USER_TRUST.beta + 1 });
    expect(repo.events).toContainEqual({
      type: "report.judged",
      payload: { reportId: "r1", userId: "u1", verdict: "contradicted" },
    });
  });

  it("contradicts a FULL report against 20% fill from 3 minutes earlier, regardless of other reports", async () => {
    const repo = new FakeReportsRepo();
    repo.trust.set("u2", { alpha: 9, beta: 1 });
    repo.trust.set("u3", { alpha: 9, beta: 1 });
    repo.telemetry.push({ machineId: "m1", at: new Date(T0.getTime() - 3 * MINUTE), fillPct: 20 });
    await add(repo, "u1", "FULL", T0);
    // Two trusted users agree with u1; the domain rule alone would confirm.
    await add(repo, "u2", "FULL", new Date(T0.getTime() + 2 * MINUTE));
    await add(repo, "u3", "FULL", new Date(T0.getTime() + 4 * MINUTE));

    await judgeDueReports(repo, new Date(T0.getTime() + 31 * MINUTE));
    expect(repo.reports[0]!.verdict).toBe("contradicted");
    expect(repo.trust.get("u1")).toEqual({ alpha: NEW_USER_TRUST.alpha, beta: NEW_USER_TRUST.beta + 1 });
    expect(repo.events).toContainEqual({
      type: "report.judged",
      payload: { reportId: "r1", userId: "u1", verdict: "contradicted" },
    });
  });

  it("only lets telemetry from the 10 minutes before the report override the crowd", () => {
    const at = T0;
    const sample = (minutesBefore: number, fillPct: number): TelemetrySample => ({
      machineId: "m1",
      at: new Date(at.getTime() - minutesBefore * MINUTE),
      fillPct,
    });
    expect(contradictedByFreshTelemetry({ kind: "FULL", at }, [sample(3, 20)])).toBe(true);
    expect(contradictedByFreshTelemetry({ kind: "FULL", at }, [sample(10, 20)])).toBe(false);
    expect(contradictedByFreshTelemetry({ kind: "FULL", at }, [sample(-2, 20)])).toBe(false);
    expect(contradictedByFreshTelemetry({ kind: "FULL", at }, [sample(8, 20), sample(1, 98)])).toBe(false);
    expect(contradictedByFreshTelemetry({ kind: "WORKING", at }, [sample(2, 99)])).toBe(true);
    expect(contradictedByFreshTelemetry({ kind: "QUEUE", at }, [sample(2, 99)])).toBe(false);
    expect(contradictedByFreshTelemetry({ kind: "BROKEN", at }, [sample(2, 20)])).toBe(false);
  });

  it("leaves trust unchanged when the evidence is inconclusive and never judges twice", async () => {
    const repo = new FakeReportsRepo();
    await add(repo, "u1", "QUEUE", T0);
    await judgeDueReports(repo, new Date(T0.getTime() + 31 * MINUTE));
    expect(repo.reports[0]!.verdict).toBe("inconclusive");
    expect(repo.trust.get("u1")).toEqual(NEW_USER_TRUST);
    expect(await judgeDueReports(repo, new Date(T0.getTime() + 40 * MINUTE))).toBe(0);
  });

  it("clears raw coordinates of judged or old reports", async () => {
    const repo = new FakeReportsRepo();
    await add(repo, "u1", "FULL", T0);
    await add(repo, "u2", "FULL", new Date(T0.getTime() + 100 * MINUTE));
    expect(await clearRawLocations(repo, new Date(T0.getTime() + 130 * MINUTE))).toBe(1);
    expect(repo.reports[0]!.rawLocation).toBeNull();
    expect(repo.reports[0]!.coarseLocation).toEqual(coarsen(STORE));
    expect(repo.reports[1]!.rawLocation).not.toBeNull();
  });
});

describe("photo handling", () => {
  const exifJpeg = () =>
    sharp({ create: { width: 320, height: 240, channels: 3, background: { r: 0, g: 160, b: 80 } } })
      .jpeg()
      .withExif({
        IFD0: { Make: "BottleMapTestCam" },
        IFD3: {
          GPSLatitudeRef: "N",
          GPSLatitude: "52/1 13/1 47/1",
          GPSLongitudeRef: "E",
          GPSLongitude: "21/1 0/1 44/1",
        },
      })
      .toBuffer();

  it("strips EXIF (including GPS) from uploaded photos", async () => {
    const input = await exifJpeg();
    expect((await sharp(input).metadata()).exif).toBeDefined();
    const { data, width } = await stripExif(input);
    const meta = await sharp(data).metadata();
    expect(meta.exif).toBeUndefined();
    expect(meta.format).toBe("jpeg");
    expect(width).toBe(320);
    expect(data.includes(Buffer.from("BottleMapTestCam"))).toBe(false);
  });

  it("moderates pending photos: approves images, rejects garbage and missing uploads", async () => {
    const repo = new FakeReportsRepo();
    const storage = new FakeStorage();
    const T0 = new Date("2026-10-28T16:00:00Z");
    for (const [i, key] of ["uploads/u1/a.jpg", "uploads/u1/b.jpg", "uploads/u1/c.jpg"].entries()) {
      await repo.inUserTransaction("u1", (tx) =>
        tx.insertReport({
          userId: "u1",
          machineId: "m1",
          kind: "BROKEN",
          at: new Date(T0.getTime() - (i === 2 ? 2 * 60 : 1) * MINUTE),
          location: STORE,
          coarseLocation: STORE,
          accuracyM: 5,
          distanceM: 0,
          proximity: 1,
          trustAtReport: 0.4,
          anonymous: false,
          photoKey: key,
        }),
      );
    }
    storage.objects.set("uploads/u1/a.jpg", await exifJpeg());
    storage.objects.set("uploads/u1/b.jpg", Buffer.from("not an image"));
    // c.jpg was never uploaded and is 2 h old

    const counts = await moderatePendingPhotos(repo, storage, T0);
    expect(counts).toEqual({ approved: 1, rejected: 2 });
    expect(repo.reports.map((r) => r.photoStatus)).toEqual(["approved", "rejected", "rejected"]);
    const published = storage.objects.get(publishedPhotoKey("r1"))!;
    expect((await sharp(published).metadata()).exif).toBeUndefined();
    expect(storage.objects.has("uploads/u1/a.jpg")).toBe(false);
    expect(repo.reports[0]!.photoKey).toBe(publishedPhotoKey("r1"));
  });

  it("signs S3 PUT URLs without network access", async () => {
    const config = loadConfig({
      NODE_ENV: "test",
      S3_BUCKET: "bm-photos",
      S3_ENDPOINT: "https://s3.example.test",
      S3_ACCESS_KEY_ID: "AKIDEXAMPLE",
      S3_SECRET_ACCESS_KEY: "secret",
    });
    const url = new URL(await s3PhotoStorage(config).presignPut("uploads/u1/x.jpg", "image/jpeg", 600));
    expect(url.origin).toBe("https://s3.example.test");
    expect(url.pathname).toBe("/bm-photos/uploads/u1/x.jpg");
    expect(url.searchParams.get("X-Amz-Expires")).toBe("600");
    expect(url.searchParams.get("X-Amz-Signature")).toBeTruthy();
  });
});

// ------------------------------------------------------------------------------------ integration

describe.skipIf(!hasInfra)("reports (integration)", () => {
  let runtime: Runtime;
  beforeAll(async () => {
    runtime = await infraRuntime([]);
    await migrate(runtime.ctx.sql, () => {});
  });
  afterAll(() => runtime?.close());

  it("writes the report and its outbox event in one transaction, then judges and coarsens it", async () => {
    const { sql } = runtime.ctx;
    const suffix = `${Date.now()}-${Math.random()}`;
    const [store] = await sql<{ id: string }[]>`
      insert into stores (external_id, name, address, city, location, opening_hours)
      values (${"t-" + suffix}, 'Żabka', 'ul. Testowa 1', 'Warszawa',
              ST_SetSRID(ST_MakePoint(${STORE.lng}, ${STORE.lat}), 4326)::geography, '[[],[],[],[],[],[],[]]')
      returning id`;
    const [machine] = await sql<{ id: string }[]>`
      insert into machines (store_id, accepts) values (${store!.id}, '{PET}') returning id`;
    const [user] = await sql<
      { id: string }[]
    >`insert into users (device_id) values (${"d-" + suffix}) returning id`;

    const repo = pgReportsRepo(sql);
    const now = new Date();
    const id = await repo.inUserTransaction(user!.id, async (tx) => {
      const ctx = await tx.reporterContext(user!.id, machine!.id, now);
      expect(ctx).toMatchObject({ reportsToday: 0, anonymous: false, trust: NEW_USER_TRUST });
      return tx.insertReport({
        userId: user!.id,
        machineId: machine!.id,
        kind: "FULL",
        at: new Date(now.getTime() - 31 * MINUTE),
        location: north(STORE, 20),
        coarseLocation: coarsen(north(STORE, 20)),
        accuracyM: 10,
        distanceM: 20,
        proximity: 1,
        trustAtReport: 0.4,
        anonymous: false,
      });
    });
    const outbox =
      await sql`select payload from outbox where type = 'report.submitted' and payload->>'reportId' = ${id}`;
    expect(outbox).toHaveLength(1);

    const again = await repo.inUserTransaction(user!.id, (tx) =>
      tx.reporterContext(user!.id, machine!.id, now),
    );
    expect(again.previousReport?.location.lat).toBeCloseTo(north(STORE, 20).lat, 5);

    await judgeDueReports(repo, now);
    const [row] = await sql<{ verdict: string; raw: boolean }[]>`
      select verdict, location_raw is null as raw from reports where id = ${id}`;
    expect(row).toEqual({ verdict: "inconclusive", raw: true });
  });
});
