import { randomUUID } from "node:crypto";
import type { StoreDetail } from "@bottlemap/contracts";
import { assertMatchesContract } from "@bottlemap/contracts/testing";
import { distanceM, type LatLng } from "@bottlemap/domain";
import type { Redis } from "ioredis";
import RedisMock from "ioredis-mock";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/app";
import { loadConfig } from "../src/config";
import type { BottleMapModule, ModuleContext } from "../src/context";
import type { Sql } from "../src/db";
import { migrate } from "../src/db/migrate";
import type { EventEnvelope, EventMap } from "../src/events/types";
import { signSession } from "../src/http/auth";
import { createNotificationsModule } from "../src/modules/notifications";
import {
  levelUpConsumer,
  runDueChecks,
  statusConsumer,
  type NotifierDeps,
} from "../src/modules/notifications/notifier";
import { partnerForwardingConsumer } from "../src/modules/notifications/partner";
import {
  createPlatformSender,
  createWebPushSender,
  type PushMessage,
  type PushPlatform,
  type PushSender,
  type WebPushSend,
  type WebPushSubscription,
} from "../src/modules/notifications/push";
import {
  DEFAULT_PREFS,
  createNotificationsRepo,
  type NotificationKind,
  type NotificationPrefs,
  type NotificationsRepo,
} from "../src/modules/notifications/repository";
import { verifySignature } from "../src/modules/public-api/webhooks";
import { createRuntime, type Runtime } from "../src/runtime";
import type { MachineRef } from "../src/services";
import { hasInfra, infraRuntime } from "./helpers";

const STORE: StoreDetail = {
  id: "store-1",
  name: "Żabka",
  address: "Marszałkowska 1",
  district: "Śródmieście",
  location: { lat: 52.23, lng: 21.01 },
  open: true,
  open24h: false,
  openUntil: "23:00",
  machines: [],
  openingHours: [[], [], [], [], [], [], []],
};

const MACHINE: MachineRef = {
  machineId: "m-1",
  storeId: STORE.id,
  storeLocation: STORE.location,
  district: STORE.district ?? null,
  accepts: ["PET", "CAN"],
  openingHours: [[], [], [], [], [], [], []],
};

/** In-memory NotificationsRepo mirroring the SQL semantics. */
class MemoryRepo implements NotificationsRepo {
  stores = new Set([STORE.id]);
  favourites = new Map<string, Set<string>>();
  prefs = new Map<string, NotificationPrefs>();
  tokens = new Map<
    string,
    { userId: string; platform: PushPlatform; subscription?: WebPushSubscription | undefined }
  >();
  locations = new Map<string, { location: LatLng; at: Date }>();
  sent: { userId: string; machineId: string; kind: NotificationKind; sentAt: Date }[] = [];

  async addFavourite(userId: string, storeId: string) {
    if (!this.stores.has(storeId)) return false;
    this.favourites.set(userId, (this.favourites.get(userId) ?? new Set()).add(storeId));
    return true;
  }
  async removeFavourite(userId: string, storeId: string) {
    this.favourites.get(userId)?.delete(storeId);
  }
  async listFavouriteStoreIds(userId: string) {
    return [...(this.favourites.get(userId) ?? [])];
  }
  async getPrefs(userId: string) {
    return this.prefs.get(userId) ?? DEFAULT_PREFS;
  }
  async setPrefs(userId: string, p: NotificationPrefs) {
    this.prefs.set(userId, p);
    return p;
  }
  async upsertPushToken(
    userId: string,
    token: string,
    platform: PushPlatform,
    subscription?: WebPushSubscription,
  ) {
    this.tokens.set(token, subscription ? { userId, platform, subscription } : { userId, platform });
  }
  async setLocation(userId: string, location: LatLng, at: Date) {
    this.locations.set(userId, { location, at });
  }
  async clearLocation(userId: string) {
    this.locations.delete(userId);
  }
  async favouriteRecipients(storeId: string) {
    return [...this.favourites]
      .filter(([u, s]) => s.has(storeId) && (this.prefs.get(u) ?? DEFAULT_PREFS).favouriteBroken)
      .map(([u]) => u);
  }
  async nearbyRecipients(at: LatLng, radiusM: number, since: Date) {
    return [...this.locations]
      .filter(
        ([u, l]) =>
          (this.prefs.get(u) ?? DEFAULT_PREFS).nearbyFull &&
          l.at >= since &&
          distanceM(l.location, at) <= radiusM,
      )
      .map(([u]) => u);
  }
  async lastSent(userIds: string[], machineId: string) {
    const m = new Map<string, Date>();
    for (const s of this.sent) {
      if (s.machineId !== machineId || !userIds.includes(s.userId)) continue;
      if (!m.get(s.userId) || m.get(s.userId)! < s.sentAt) m.set(s.userId, s.sentAt);
    }
    return m;
  }
  async claimSend(userIds: string[], machineId: string, kind: NotificationKind, now: Date, since: Date) {
    const claimed = userIds.filter(
      (u) => !this.sent.some((s) => s.userId === u && s.machineId === machineId && s.sentAt > since),
    );
    for (const u of claimed) this.sent.push({ userId: u, machineId, kind, sentAt: now });
    return claimed;
  }
  async tokensFor(userIds: string[]) {
    return [...this.tokens]
      .filter(([, t]) => userIds.includes(t.userId))
      .map(([token, t]) => ({
        userId: t.userId,
        token,
        platform: t.platform,
        subscription: t.subscription ?? null,
      }));
  }
  async deleteTokens(tokens: string[]) {
    for (const t of tokens) this.tokens.delete(t);
  }
  async pruneLocations(before: Date) {
    let n = 0;
    for (const [u, l] of this.locations) if (l.at < before && this.locations.delete(u)) n++;
    return n;
  }
}

class FakeSender implements PushSender {
  sent: PushMessage[] = [];
  invalid = new Set<string>();
  async send(messages: PushMessage[]) {
    this.sent.push(...messages);
    return { invalidTokens: messages.map((m) => m.to).filter((t) => this.invalid.has(t)) };
  }
}

const noSql = (() => {
  throw new Error("database not available in this test");
}) as unknown as Sql;

const catalogModule: BottleMapModule = {
  name: "fake-catalog",
  async init(ctx) {
    ctx.services.catalog = {
      getMachine: async (id) => (id === MACHINE.machineId ? MACHINE : null),
      getStoreDetail: async (id) => (id === STORE.id ? STORE : null),
      machineIdsForStores: async () => new Map(),
    };
  },
};

async function setup(env: Record<string, string> = {}) {
  const clock = { now: new Date("2026-10-28T10:00:00Z") };
  const repo = new MemoryRepo();
  const sender = new FakeSender();
  const redis = new RedisMock() as unknown as Redis;
  await redis.flushall();
  const runtime = await createRuntime({
    config: loadConfig({ NODE_ENV: "test", ...env }),
    sql: noSql,
    redis,
    now: () => clock.now,
    modules: [catalogModule, createNotificationsModule({ repo, sender })],
  });
  const ctx = runtime.ctx;
  const deps: NotifierDeps = { repo: () => repo, sender: () => sender };
  const advance = (ms: number) => (clock.now = new Date(clock.now.getTime() + ms));
  let seq = 0;
  const status = async (s: string, confidence = 0.9, machineId = MACHINE.machineId) => {
    const payload: EventMap["status.changed"] = {
      machineId,
      storeId: STORE.id,
      previous: "WORKING",
      status: s,
      confidence,
      queue: false,
      at: clock.now.toISOString(),
    };
    await statusConsumer(ctx).handle({
      id: String(++seq),
      type: "status.changed",
      payload,
      createdAt: payload.at,
    });
  };
  const tick = () => runDueChecks(ctx, deps);
  return { runtime, ctx, repo, sender, deps, clock, advance, status, tick };
}

const MIN = 60_000;

describe("favourites, preferences, push tokens and location (HTTP)", () => {
  async function http() {
    const s = await setup();
    const app = await buildApp(s.runtime, "all");
    const token = await signSession(s.ctx.config.SESSION_SECRET, "user-1");
    return { ...s, app, auth: { authorization: `Bearer ${token}` } };
  }

  it("adds, lists and removes favourites (contract)", async () => {
    const { app, auth } = await http();
    const add = await app.inject({ method: "PUT", url: `/v1/me/favourites/${STORE.id}`, headers: auth });
    expect(add.statusCode).toBe(204);
    assertMatchesContract("/v1/me/favourites/{storeId}", "put", 204, add.body);
    await app.inject({ method: "PUT", url: `/v1/me/favourites/${STORE.id}`, headers: auth }); // idempotent

    const list = await app.inject({ url: "/v1/me/favourites", headers: auth });
    expect(list.statusCode).toBe(200);
    assertMatchesContract("/v1/me/favourites", "get", 200, list.json());
    expect(list.json().items).toHaveLength(1);
    expect(list.json().items[0]).not.toHaveProperty("openingHours");

    expect(
      (await app.inject({ method: "PUT", url: "/v1/me/favourites/nope", headers: auth })).statusCode,
    ).toBe(404);
    const del = await app.inject({ method: "DELETE", url: `/v1/me/favourites/${STORE.id}`, headers: auth });
    expect(del.statusCode).toBe(204);
    expect((await app.inject({ url: "/v1/me/favourites", headers: auth })).json().items).toEqual([]);
    expect((await app.inject({ url: "/v1/me/favourites" })).statusCode).toBe(401);
  });

  it("reads and writes notification preferences (contract)", async () => {
    const { app, auth } = await http();
    const get = await app.inject({ url: "/v1/me/notification-preferences", headers: auth });
    assertMatchesContract("/v1/me/notification-preferences", "get", 200, get.json());
    expect(get.json()).toEqual(DEFAULT_PREFS);
    const body = { favouriteBroken: true, nearbyFull: false, returnReminder: true };
    const put = await app.inject({
      method: "PUT",
      url: "/v1/me/notification-preferences",
      headers: auth,
      payload: body,
    });
    assertMatchesContract("/v1/me/notification-preferences", "put", 200, put.json());
    expect(put.json()).toEqual(body);
    const bad = await app.inject({
      method: "PUT",
      url: "/v1/me/notification-preferences",
      headers: auth,
      payload: { favouriteBroken: true },
    });
    expect(bad.statusCode).toBe(400);
  });

  it("registers push tokens and stores only a coarsened location", async () => {
    const { app, auth, repo } = await http();
    const tok = await app.inject({
      method: "POST",
      url: "/v1/me/push-tokens",
      headers: auth,
      payload: { token: "ExponentPushToken[abcdefghij]", platform: "ios" },
    });
    expect(tok.statusCode).toBe(204);
    expect(repo.tokens.get("ExponentPushToken[abcdefghij]")).toEqual({ userId: "user-1", platform: "ios" });
    assertMatchesContract("/v1/me/push-tokens", "post", 204, tok.body);

    const loc = await app.inject({
      method: "PUT",
      url: "/v1/me/location",
      headers: auth,
      payload: { lat: 52.229676, lng: 21.012229 },
    });
    expect(loc.statusCode).toBe(204);
    expect(repo.locations.get("user-1")?.location).toEqual({ lat: 52.23, lng: 21.012 });
    const bad = await app.inject({
      method: "PUT",
      url: "/v1/me/location",
      headers: auth,
      payload: { lat: 91, lng: 0 },
    });
    expect(bad.statusCode).toBe(400);
  });
});

describe("web push subscriptions (HTTP)", () => {
  const endpoint = "https://fcm.googleapis.com/fcm/send/abc123";
  const subscription: WebPushSubscription = {
    endpoint,
    expirationTime: null,
    keys: {
      p256dh: "BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM",
      auth: "tBHItJI5svbpez7KI4CCXg",
    },
  };

  async function http() {
    const s = await setup();
    const app = await buildApp(s.runtime, "all");
    const token = await signSession(s.ctx.config.SESSION_SECRET, "user-1");
    return { ...s, app, auth: { authorization: `Bearer ${token}` } };
  }

  it("stores a web subscription keyed by its endpoint", async () => {
    const { app, auth, repo } = await http();
    const res = await app.inject({
      method: "POST",
      url: "/v1/me/push-tokens",
      headers: auth,
      payload: { platform: "web", token: endpoint, subscription },
    });
    expect(res.statusCode).toBe(204);
    expect(repo.tokens.get(endpoint)).toEqual({ userId: "user-1", platform: "web", subscription });
  });

  it("requires a matching subscription for web tokens", async () => {
    const { app, auth, repo } = await http();
    const post = (payload: object) =>
      app.inject({ method: "POST", url: "/v1/me/push-tokens", headers: auth, payload });
    const missing = await post({ platform: "web", token: endpoint });
    expect(missing.statusCode).toBe(400);
    expect(missing.json().code).toBe("VALIDATION_ERROR");
    assertMatchesContract("/v1/me/push-tokens", "post", 400, missing.json());
    const mismatch = await post({ platform: "web", token: "https://push.example/other", subscription });
    expect(mismatch.statusCode).toBe(400);
    const badKeys = await post({ platform: "web", token: endpoint, subscription: { endpoint, keys: {} } });
    expect(badKeys.statusCode).toBe(400);
    expect(repo.tokens.size).toBe(0);
  });
});

describe("web push sender", () => {
  const sub = (n: string): WebPushSubscription => ({
    endpoint: `https://push.example/${n}`,
    keys: { p256dh: "p", auth: "a" },
  });
  const msg = (n: string, extra: Partial<PushMessage> = {}): PushMessage => ({
    to: `https://push.example/${n}`,
    title: "Awaria w ulubionych",
    body: "Automat jest niesprawny.",
    url: "/store/store-1",
    platform: "web",
    subscription: sub(n),
    ...extra,
  });
  const vapid = { subject: "mailto:pomoc@bottlemap.pl", publicKey: "pub", privateKey: "priv" };

  it("sends { title, body, url } with VAPID and reports 404/410 subscriptions as invalid", async () => {
    const calls: { endpoint: string; payload: unknown; subject: string }[] = [];
    const send: WebPushSend = async (s, payload, o) => {
      calls.push({ endpoint: s.endpoint, payload: JSON.parse(payload), subject: o.vapidDetails.subject });
      if (s.endpoint.endsWith("/gone")) throw Object.assign(new Error("Gone"), { statusCode: 410 });
      if (s.endpoint.endsWith("/missing")) throw Object.assign(new Error("Not found"), { statusCode: 404 });
      if (s.endpoint.endsWith("/flaky")) throw Object.assign(new Error("Busy"), { statusCode: 503 });
    };
    const sender = createWebPushSender({ vapid, send });
    const { invalidTokens } = await sender.send([msg("ok"), msg("gone"), msg("missing"), msg("flaky")]);
    expect(invalidTokens.sort()).toEqual(["https://push.example/gone", "https://push.example/missing"]);
    expect(calls[0]).toEqual({
      endpoint: "https://push.example/ok",
      payload: { title: "Awaria w ulubionych", body: "Automat jest niesprawny.", url: "/store/store-1" },
      subject: "mailto:pomoc@bottlemap.pl",
    });
  });

  it("skips web messages with a warning when VAPID keys are missing", async () => {
    const warnings: string[] = [];
    let sent = 0;
    const sender = createWebPushSender({
      vapid: { subject: vapid.subject },
      send: async () => void sent++,
      log: { warn: (_o, m) => void warnings.push(m) },
    });
    expect(await sender.send([msg("ok")])).toEqual({ invalidTokens: [] });
    expect(sent).toBe(0);
    expect(warnings).toHaveLength(1);
  });

  it("routes messages by token platform", async () => {
    const native = new FakeSender();
    const web = new FakeSender();
    web.invalid.add("https://push.example/gone");
    native.invalid.add("ExponentPushToken[dead]");
    const sender = createPlatformSender({ native, web });
    const result = await sender.send([
      msg("gone"),
      { to: "ExponentPushToken[dead]", title: "t", body: "b", platform: "ios" },
      { to: "ExponentPushToken[a]", title: "t", body: "b", platform: "android" },
    ]);
    expect(web.sent.map((m) => m.to)).toEqual(["https://push.example/gone"]);
    expect(native.sent.map((m) => m.to)).toEqual(["ExponentPushToken[dead]", "ExponentPushToken[a]"]);
    expect(result.invalidTokens.sort()).toEqual(["ExponentPushToken[dead]", "https://push.example/gone"]);
  });

  it("notifier passes platform, subscription and a deep link to the sender", async () => {
    const { repo, sender, status, tick, advance } = await setup();
    await repo.addFavourite("u1", STORE.id);
    await repo.upsertPushToken("u1", sub("u1").endpoint, "web", sub("u1"));
    await status("BROKEN", 0.9);
    advance(5 * MIN);
    await tick();
    expect(sender.sent).toHaveLength(1);
    expect(sender.sent[0]).toMatchObject({
      to: "https://push.example/u1",
      platform: "web",
      subscription: sub("u1"),
      url: `/store/${STORE.id}`,
    });
  });
});

describe("notifier", () => {
  it("sends one push to subscribed users when a favourite breaks with confidence ≥ 0.7, after the flap window", async () => {
    const { repo, sender, status, tick, advance } = await setup();
    await repo.addFavourite("u1", STORE.id);
    await repo.addFavourite("u2", STORE.id);
    await repo.setPrefs("u2", { ...DEFAULT_PREFS, favouriteBroken: false });
    await repo.upsertPushToken("u1", "ExponentPushToken[u1]", "ios");
    await repo.upsertPushToken("u2", "ExponentPushToken[u2]", "ios");

    await status("BROKEN", 0.8);
    await status("BROKEN", 0.85); // confidence update, same status
    await tick();
    expect(sender.sent).toHaveLength(0); // still inside the 5 min flap window
    advance(5 * MIN);
    await tick();
    expect(sender.sent).toHaveLength(1);
    expect(sender.sent[0]).toMatchObject({ to: "ExponentPushToken[u1]", title: "Awaria w ulubionych" });
    expect(sender.sent[0]!.body).toContain("Marszałkowska 1");
    advance(5 * MIN);
    await tick();
    expect(sender.sent).toHaveLength(1);
  });

  it("ignores breakdowns below 0.7 confidence", async () => {
    const { repo, sender, status, tick, advance } = await setup();
    await repo.addFavourite("u1", STORE.id);
    await repo.upsertPushToken("u1", "ExponentPushToken[u1]", "ios");
    await status("BROKEN", 0.6);
    advance(10 * MIN);
    await tick();
    expect(sender.sent).toHaveLength(0);
  });

  it("sends at most one notification when the status flaps BROKEN → WORKING → BROKEN within 10 min", async () => {
    const { repo, sender, status, tick, advance } = await setup();
    await repo.addFavourite("u1", STORE.id);
    await repo.upsertPushToken("u1", "ExponentPushToken[u1]", "ios");
    await status("BROKEN");
    advance(2 * MIN);
    await status("WORKING");
    advance(2 * MIN);
    await status("BROKEN");
    for (let i = 0; i < 12; i++) {
      advance(MIN);
      await tick();
    }
    expect(sender.sent).toHaveLength(1);
  });

  it("does not notify when the status flaps back within 5 min", async () => {
    const { repo, sender, status, tick, advance } = await setup();
    await repo.addFavourite("u1", STORE.id);
    await repo.upsertPushToken("u1", "ExponentPushToken[u1]", "ios");
    await status("BROKEN");
    advance(3 * MIN);
    await status("WORKING");
    advance(10 * MIN);
    await tick();
    expect(sender.sent).toHaveLength(0);
  });

  it("enforces the 30 min per-machine cooldown", async () => {
    const { repo, sender, status, tick, advance } = await setup();
    await repo.addFavourite("u1", STORE.id);
    await repo.upsertPushToken("u1", "ExponentPushToken[u1]", "ios");
    await status("BROKEN");
    advance(5 * MIN);
    await tick();
    expect(sender.sent).toHaveLength(1);
    await status("WORKING");
    advance(10 * MIN);
    await status("BROKEN");
    advance(5 * MIN);
    await tick(); // 20 min after the first push
    expect(sender.sent).toHaveLength(1);
    await status("WORKING");
    advance(10 * MIN);
    await status("BROKEN");
    advance(5 * MIN);
    await tick(); // 35 min after the first push
    expect(sender.sent).toHaveLength(2);
  });

  it("notifies only users with a recent location within 1 km when a machine becomes FULL", async () => {
    const { repo, sender, status, tick, advance, clock } = await setup();
    const near = { lat: 52.235, lng: 21.01 }; // ~560 m
    const far = { lat: 52.25, lng: 21.01 }; // ~2.2 km
    await repo.setLocation("near", near, clock.now);
    await repo.setLocation("far", far, clock.now);
    await repo.setLocation("stale", near, new Date(clock.now.getTime() - 48 * 3600_000));
    await repo.setLocation("off", near, clock.now);
    await repo.setPrefs("off", { ...DEFAULT_PREFS, nearbyFull: false });
    for (const u of ["near", "far", "stale", "off", "nolocation"]) {
      await repo.upsertPushToken(u, `ExponentPushToken[${u}]`, "android");
    }
    await status("FULL");
    advance(5 * MIN);
    await tick();
    expect(sender.sent.map((m) => m.to)).toEqual(["ExponentPushToken[near]"]);
    expect(sender.sent[0]!.title).toBe("Pełny automat w pobliżu");
  });

  it("removes tokens the push service reports as unregistered", async () => {
    const { repo, sender, status, tick, advance } = await setup();
    await repo.addFavourite("u1", STORE.id);
    await repo.upsertPushToken("u1", "ExponentPushToken[dead]", "ios");
    sender.invalid.add("ExponentPushToken[dead]");
    await status("BROKEN");
    advance(5 * MIN);
    await tick();
    expect(repo.tokens.size).toBe(0);
  });

  it("sends a level-up notification once per event", async () => {
    const { ctx, deps, repo, sender } = await setup();
    await repo.upsertPushToken("u1", "ExponentPushToken[u1]", "ios");
    const event: EventEnvelope<"rewards.level_up"> = {
      id: "7",
      type: "rewards.level_up",
      payload: { userId: "u1", level: "silver" },
      createdAt: new Date().toISOString(),
    };
    await levelUpConsumer(ctx, deps).handle(event);
    await levelUpConsumer(ctx, deps).handle(event);
    expect(sender.sent).toHaveLength(1);
    expect(sender.sent[0]!.body).toContain("Srebrny");
  });
});

describe("partner forwarding (A7)", () => {
  const breakdown = (confidence: number): EventEnvelope<"status.changed"> => ({
    id: "99",
    type: "status.changed",
    createdAt: "2026-10-28T10:00:00.000Z",
    payload: {
      machineId: "m-1",
      storeId: "store-1",
      previous: "WORKING",
      status: "BROKEN",
      confidence,
      queue: false,
      at: "2026-10-28T10:00:00.000Z",
    },
  });

  it("is only active when PARTNER_FORWARDING is enabled", async () => {
    const off = await setup();
    const on = await setup({ PARTNER_FORWARDING: "true" });
    const groups = (ctx: ModuleContext, m: BottleMapModule) => m.consumers!(ctx).map((c) => c.group);
    expect(groups(off.ctx, createNotificationsModule())).not.toContain("notifications.partner");
    expect(groups(on.ctx, createNotificationsModule())).toContain("notifications.partner");
  });

  it("sends a signed event to the configured Żabka endpoint for breakdowns ≥ 0.8", async () => {
    const { ctx, clock } = await setup({
      PARTNER_FORWARDING: "true",
      PARTNER_WEBHOOK_URL: "https://zabka.example/breakdowns",
      PARTNER_WEBHOOK_SECRET: "partner-secret",
    });
    const calls: { url: string; init: RequestInit }[] = [];
    let status = 200;
    const consumer = partnerForwardingConsumer(ctx, async (url, init) => {
      calls.push({ url, init });
      return { status };
    });
    await consumer.handle(breakdown(0.7));
    expect(calls).toHaveLength(0);
    await consumer.handle(breakdown(0.8));
    expect(calls).toHaveLength(1);
    const body = calls[0]!.init.body as string;
    const headers = calls[0]!.init.headers as Record<string, string>;
    expect(calls[0]!.url).toBe("https://zabka.example/breakdowns");
    expect(JSON.parse(body).data).toEqual({
      storeId: "store-1",
      machineId: "m-1",
      status: "BROKEN",
      confidence: 0.8,
      at: "2026-10-28T10:00:00.000Z",
    });
    expect(verifySignature("partner-secret", body, headers["X-BottleMap-Signature"]!, clock.now)).toBe(true);
    status = 503;
    await expect(consumer.handle(breakdown(0.9))).rejects.toThrow(/503/);
  });

  it("uses the ingest adapter when it supports partner feedback", async () => {
    const { ctx } = await setup({ PARTNER_FORWARDING: "true" });
    const reported: unknown[] = [];
    ctx.services.partnerFeedback = { reportBreakdown: async (e) => void reported.push(e) };
    const fetchFn = async () => {
      throw new Error("should not be called");
    };
    await partnerForwardingConsumer(ctx, fetchFn).handle(breakdown(0.95));
    expect(reported).toEqual([expect.objectContaining({ machineId: "m-1", confidence: 0.95 })]);
  });
});

describe.skipIf(!hasInfra)("notifications repository (integration)", () => {
  let runtime: Runtime;
  beforeAll(async () => {
    runtime = await infraRuntime([]);
    await migrate(runtime.ctx.sql, () => {});
  });
  afterAll(() => runtime?.close());

  it("finds favourite and nearby recipients and claims sends atomically", async () => {
    const { sql } = runtime.ctx;
    const repo = createNotificationsRepo(sql);
    const [user] = await sql<
      { id: string }[]
    >`insert into users (device_id) values (${randomUUID()}) returning id`;
    const [store] = await sql<{ id: string }[]>`
      insert into stores (external_id, name, address, city, location, opening_hours)
      values (${randomUUID()}, 'Ż', 'Adres', 'Warszawa',
        ST_SetSRID(ST_MakePoint(21.01, 52.23), 4326)::geography, '[[],[],[],[],[],[],[]]')
      returning id`;
    const machineId = randomUUID();
    const uid = user!.id;
    expect(await repo.addFavourite(uid, store!.id)).toBe(true);
    expect(await repo.addFavourite(uid, randomUUID())).toBe(false);
    expect(await repo.favouriteRecipients(store!.id)).toContain(uid);
    await repo.setPrefs(uid, { favouriteBroken: false, nearbyFull: true, returnReminder: false });
    expect(await repo.favouriteRecipients(store!.id)).not.toContain(uid);

    const now = new Date();
    await repo.setLocation(uid, { lat: 52.235, lng: 21.01 }, now);
    expect(
      await repo.nearbyRecipients({ lat: 52.23, lng: 21.01 }, 1000, new Date(now.getTime() - 1000)),
    ).toContain(uid);
    expect(await repo.nearbyRecipients({ lat: 52.3, lng: 21.01 }, 1000, new Date(0))).not.toContain(uid);

    const since = new Date(now.getTime() - 30 * MIN);
    expect(await repo.claimSend([uid], machineId, "nearby_full", now, since)).toEqual([uid]);
    expect(await repo.claimSend([uid], machineId, "favourite_broken", now, since)).toEqual([]);
    expect((await repo.lastSent([uid], machineId)).get(uid)).toBeInstanceOf(Date);

    await repo.upsertPushToken(uid, `ExponentPushToken[${uid}]`, "ios");
    expect(await repo.tokensFor([uid])).toHaveLength(1);
    await repo.deleteTokens([`ExponentPushToken[${uid}]`]);
    expect(await repo.tokensFor([uid])).toHaveLength(0);

    const endpoint = `https://push.example/${uid}`;
    const subscription = { endpoint, expirationTime: null, keys: { p256dh: "p", auth: "a" } };
    await repo.upsertPushToken(uid, endpoint, "web", subscription);
    expect(await repo.tokensFor([uid])).toEqual([
      { userId: uid, token: endpoint, platform: "web", subscription },
    ]);
    await repo.deleteTokens([endpoint]);
  });
});
