import { randomUUID } from "node:crypto";
import { assertMatchesContract } from "@bottlemap/contracts/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/app";
import { migrate } from "../src/db/migrate";
import { signSession } from "../src/http/auth";
import { createAccountModule } from "../src/modules/account";
import {
  createAccountRepo,
  type AccountRepo,
  type ProfileUpdate,
  type UserRow,
} from "../src/modules/account/repository";
import type { Runtime } from "../src/runtime";
import { hasInfra, infraRuntime, stubRuntime } from "./helpers";

const USER_ID = "22222222-2222-4222-8222-222222222222";

class MemoryRepo implements AccountRepo {
  users = new Map<string, UserRow & { deletedAt: Date | null; deviceId: string | null }>();
  personal = new Map<string, Record<string, unknown>>();

  async getUser(id: string) {
    const u = this.users.get(id);
    return u && !u.deletedAt ? u : null;
  }
  async updateUser(id: string, update: ProfileUpdate) {
    const u = await this.getUser(id);
    if (!u) return null;
    for (const [k, v] of Object.entries(update)) if (v !== undefined) Object.assign(u, { [k]: v });
    return u;
  }
  async exportUser(id: string) {
    const u = await this.getUser(id);
    return { profile: u ?? null, ...(u ? this.personal.get(id) : {}) };
  }
  async eraseUser(id: string, at: Date) {
    const u = this.users.get(id);
    if (!u) return;
    Object.assign(u, { deviceId: null, displayName: null, district: null, deletedAt: u.deletedAt ?? at });
    this.personal.delete(id);
  }
}

async function setup(zappka = false) {
  const repo = new MemoryRepo();
  repo.users.set(USER_ID, {
    id: USER_ID,
    deviceId: "device-123456",
    displayName: "Ola",
    district: "Mokotów",
    anonymousReports: false,
    zappkaLinked: false,
    googleLinked: false,
    email: null,
    createdAt: new Date("2026-01-02T03:04:05Z"),
    deletedAt: null,
  });
  repo.personal.set(USER_ID, { favourites: [{ storeId: "s1" }], reports: [{ id: "r1" }] });
  const runtime = await stubRuntime([createAccountModule({ repo })]);
  runtime.ctx.capabilities.zappka = zappka;
  const app = await buildApp(runtime, "all");
  const token = await signSession(runtime.ctx.config.SESSION_SECRET, USER_ID);
  return { app, repo, auth: { authorization: `Bearer ${token}` } };
}

describe("account (/v1/me)", () => {
  it("returns the profile with zappkaAvailable from adapter capabilities (contract)", async () => {
    for (const zappka of [false, true]) {
      const { app, auth } = await setup(zappka);
      const res = await app.inject({ url: "/v1/me", headers: auth });
      expect(res.statusCode).toBe(200);
      assertMatchesContract("/v1/me", "get", 200, res.json());
      expect(res.json()).toMatchObject({
        id: USER_ID,
        displayName: "Ola",
        zappkaAvailable: zappka,
        memberSince: "2026-01-02T03:04:05.000Z",
      });
    }
  });

  it("updates the profile (contract) and validates the body", async () => {
    const { app, auth } = await setup();
    const res = await app.inject({
      method: "PATCH",
      url: "/v1/me",
      headers: auth,
      payload: { displayName: null, anonymousReports: true },
    });
    expect(res.statusCode).toBe(200);
    assertMatchesContract("/v1/me", "patch", 200, res.json());
    expect(res.json()).toMatchObject({ displayName: null, anonymousReports: true, district: "Mokotów" });
    const bad = await app.inject({ method: "PATCH", url: "/v1/me", headers: auth, payload: { foo: 1 } });
    expect(bad.statusCode).toBe(400);
  });

  it("requires authentication", async () => {
    const { app } = await setup();
    expect((await app.inject({ url: "/v1/me" })).statusCode).toBe(401);
    expect((await app.inject({ url: "/v1/me/export" })).statusCode).toBe(401);
    expect((await app.inject({ method: "DELETE", url: "/v1/me" })).statusCode).toBe(401);
  });

  it("exports all personal data as a JSON download (contract)", async () => {
    const { app, auth } = await setup();
    const res = await app.inject({ url: "/v1/me/export", headers: auth });
    expect(res.statusCode).toBe(200);
    assertMatchesContract("/v1/me/export", "get", 200, res.json());
    expect(res.headers["content-disposition"]).toContain("attachment");
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(res.json()).toMatchObject({ profile: { id: USER_ID }, favourites: [{ storeId: "s1" }] });
  });

  it("erases personal data and the account then disappears", async () => {
    const { app, auth, repo } = await setup();
    const res = await app.inject({ method: "DELETE", url: "/v1/me", headers: auth });
    expect(res.statusCode).toBe(204);
    assertMatchesContract("/v1/me", "delete", 204, res.body);
    expect(repo.users.get(USER_ID)).toMatchObject({ displayName: null, deviceId: null });
    // The session token is revoked on erasure, so the old token no longer authenticates.
    expect((await app.inject({ url: "/v1/me", headers: auth })).statusCode).toBe(401);
    expect((await app.inject({ url: "/v1/me/export", headers: auth })).statusCode).toBe(401);
    expect((await app.inject({ method: "DELETE", url: "/v1/me", headers: auth })).statusCode).toBe(401);
  });
});

describe.skipIf(!hasInfra)("account repository (integration)", () => {
  let runtime: Runtime;
  beforeAll(async () => {
    runtime = await infraRuntime([]);
    await migrate(runtime.ctx.sql, () => {});
  });
  afterAll(() => runtime?.close());

  it("exports and then erases personal data, anonymising the ledger", async () => {
    const { sql } = runtime.ctx;
    const repo = createAccountRepo(sql);
    const [user] = await sql<{ id: string }[]>`
      insert into users (device_id, display_name) values (${randomUUID()}, 'Ola') returning id`;
    const uid = user!.id;
    await sql`insert into notification_prefs (user_id) values (${uid})`;
    await sql`insert into push_tokens (token, user_id, platform) values (${`tok-${uid}`}, ${uid}, 'ios')`;
    const sourceEventId = `test-${uid}`;
    await sql`
      insert into points_ledger (user_id, delta, reason, source_event_id, status)
      values (${uid}, 10, 'report', ${sourceEventId}, 'confirmed')`;

    expect(await repo.updateUser(uid, { district: "Wola" })).toMatchObject({ district: "Wola" });
    const exported = await repo.exportUser(uid);
    expect(exported.profile).toMatchObject({ displayName: "Ola" });
    expect(exported.pushTokens).toHaveLength(1);
    expect(exported.pointsLedger).toHaveLength(1);

    await repo.eraseUser(uid, new Date());
    expect(await repo.getUser(uid)).toBeNull();
    expect(await sql`select 1 from push_tokens where user_id = ${uid}`).toHaveLength(0);
    const [ledger] = await sql<{ userId: string | null }[]>`
      select user_id from points_ledger where source_event_id = ${sourceEventId}`;
    expect(ledger?.userId).toBeNull();
    const [row] = await sql<{ displayName: string | null; deletedAt: Date | null }[]>`
      select display_name, deleted_at from users where id = ${uid}`;
    expect(row).toMatchObject({ displayName: null });
    expect(row?.deletedAt).toBeInstanceOf(Date);
  });
});
