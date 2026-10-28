import { randomUUID } from "node:crypto";
import { assertMatchesContract } from "@bottlemap/contracts/testing";
import type { VoucherLayout } from "@bottlemap/domain";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/app";
import { migrate } from "../src/db/migrate";
import { signSession } from "../src/http/auth";
import { createVouchersModule } from "../src/modules/vouchers";
import { parseVoucherLayouts } from "../src/modules/vouchers/layouts";
import {
  createVoucherRepo,
  type NewVoucher,
  type VoucherPatch,
  type VoucherRepo,
  type VoucherRow,
} from "../src/modules/vouchers/repository";
import type { Runtime } from "../src/runtime";
import { hasInfra, infraRuntime, stubRuntime } from "./helpers";

const NOW = new Date("2026-10-28T10:00:00Z");
const USER_ID = "33333333-3333-4333-8333-333333333333";
const OTHER_USER_ID = "44444444-4444-4444-8444-444444444444";
/** Group separator, i.e. how a scanner reports FNC1 in a GS1-128 code. */
const GS = "\u001d";
/** 12,50 zł (AI 3902), valid through 31.12.2026 (AI 17). */
const GS1_CODE = `]C139021250${GS}17261231`;

class MemoryVoucherRepo implements VoucherRepo {
  rows = new Map<string, VoucherRow>();

  async findByCode(userId: string, code: string) {
    return [...this.rows.values()].find((r) => r.userId === userId && r.code === code) ?? null;
  }
  async insert(voucher: NewVoucher) {
    const row: VoucherRow = { id: randomUUID(), ...voucher };
    this.rows.set(row.id, row);
    return row;
  }
  async get(userId: string, id: string) {
    const row = this.rows.get(id);
    return row && row.userId === userId ? row : null;
  }
  async list(userId: string, limit: number) {
    return [...this.rows.values()]
      .filter((r) => r.userId === userId)
      .sort((a, b) => b.scannedAt.getTime() - a.scannedAt.getTime())
      .slice(0, limit);
  }
  async update(userId: string, id: string, patch: VoucherPatch) {
    const row = await this.get(userId, id);
    if (!row) return null;
    for (const [key, value] of Object.entries(patch)) {
      if (value !== undefined) Object.assign(row, { [key]: value });
    }
    return row;
  }
  async remove(userId: string, id: string) {
    const row = await this.get(userId, id);
    if (!row) return false;
    this.rows.delete(id);
    return true;
  }
}

async function setup(layouts?: VoucherLayout[]) {
  const repo = new MemoryVoucherRepo();
  const runtime = await stubRuntime(
    [createVouchersModule({ repo, ...(layouts ? { layouts } : {}) })],
    () => NOW,
  );
  const app = await buildApp(runtime, "all");
  const token = await signSession(runtime.ctx.config.SESSION_SECRET, USER_ID);
  const auth = { authorization: `Bearer ${token}` };
  const scan = (payload: Record<string, unknown>) =>
    app.inject({ method: "POST", url: "/v1/vouchers", headers: auth, payload });
  return { app, repo, auth, scan };
}

describe("vouchers (scan)", () => {
  it("stores a GS1 code with the amount and the expiry date it carries (contract)", async () => {
    const { scan } = await setup();
    const res = await scan({ code: GS1_CODE, symbology: "CODE128" });
    expect(res.statusCode).toBe(201);
    assertMatchesContract("/v1/vouchers", "post", 201, res.json());
    expect(res.json()).toMatchObject({
      code: GS1_CODE,
      status: "active",
      amountGrosze: 1250,
      amountSource: "barcode",
      expiresAt: "2026-12-31T22:59:59.999Z",
      expiresAtSource: "barcode",
      expiresInDays: 64,
      expiringSoon: false,
      usedAt: null,
    });
    // The bon can be scanned at the till straight from the screen.
    expect(res.json().barcode).toMatchObject({ renderable: true, symbology: "CODE128" });
    expect(res.json().barcode.svg).toContain("<svg xmlns=");
  });

  it("estimates the expiry date when nothing carries one, and says it is an estimate", async () => {
    const { scan } = await setup();
    const res = await scan({ code: "1234567890123456", symbology: "ITF" });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({
      amountGrosze: null,
      amountSource: null,
      expiresAtSource: "estimated",
      expiresInDays: 90,
      symbology: "ITF",
    });
    expect(res.json().barcode).toMatchObject({ renderable: true, symbology: "ITF" });
  });

  it("reads the amount, the date and the count off the text the phone read", async () => {
    const { scan } = await setup();
    const res = await scan({
      code: "1234567890123456",
      symbology: "ITF",
      text: "ZABKA\nBon za opakowania\nKwota: 12,50 zl\n25 szt.\nWazny do 31.10.2026",
    });
    expect(res.json()).toMatchObject({
      amountGrosze: 1250,
      amountSource: "text",
      expiresAtSource: "text",
      expiresInDays: 3,
      expiringSoon: true,
      containerCount: 25,
    });
  });

  it("prefers what the user confirmed in the app", async () => {
    const { scan } = await setup();
    const res = await scan({
      code: GS1_CODE,
      symbology: "CODE128",
      amountGrosze: 1500,
      expiresOn: "2026-11-02",
      note: "Żabka Mokotów",
    });
    expect(res.json()).toMatchObject({
      amountGrosze: 1500,
      amountSource: "manual",
      expiresAt: "2026-11-02T22:59:59.999Z",
      expiresAtSource: "manual",
      note: "Żabka Mokotów",
    });
  });

  it("is a no-op when the same bon is scanned again (contract)", async () => {
    const { scan, repo } = await setup();
    const first = await scan({ code: GS1_CODE, symbology: "CODE128", amountGrosze: 1500 });
    // Spaces and dashes come from the scanner, not from the barcode, so the code matches anyway.
    const again = await scan({ code: ` ${GS1_CODE} `, symbology: "CODE128", amountGrosze: 900 });
    expect(again.statusCode).toBe(200);
    assertMatchesContract("/v1/vouchers", "post", 200, again.json());
    expect(again.json().id).toBe(first.json().id);
    expect(again.json().amountGrosze).toBe(1500);
    expect(repo.rows.size).toBe(1);
  });

  it("rejects a value no barcode can carry", async () => {
    const { scan } = await setup();
    // Control characters (other than the GS1 separator) cannot come off a barcode.
    const res = await scan({ code: "\u0007\u0007", symbology: "QR" });
    expect(res.statusCode).toBe(422);
    expect(res.json().code).toBe("UNSUPPORTED_CODE");
    const blank = await scan({ code: "   ", symbology: "ITF" });
    expect(blank.statusCode).toBe(422);
  });

  it("validates the body against the contract", async () => {
    const { scan } = await setup();
    expect((await scan({ code: "123", symbology: "FOO" })).statusCode).toBe(400);
    expect((await scan({ symbology: "ITF" })).statusCode).toBe(400);
    expect((await scan({ code: "", symbology: "ITF" })).statusCode).toBe(400);
    expect((await scan({ code: "123", symbology: "ITF", amountGrosze: 0 })).statusCode).toBe(400);
    expect((await scan({ code: "123", symbology: "ITF", expiresOn: "31.12.2026" })).statusCode).toBe(400);
    // A date the pattern accepts but the calendar does not.
    const bad = await scan({ code: "123", symbology: "ITF", expiresOn: "2026-02-30" });
    expect(bad.statusCode).toBe(400);
    expect(bad.json().detail).toContain("2026-02-30");
  });

  it("uses a configured layout for a plain numeric code", async () => {
    const layouts = parseVoucherLayouts(
      JSON.stringify([
        {
          id: "demo-18",
          issuer: "DEMO",
          symbology: "ITF",
          length: 18,
          prefix: "77",
          amount: { at: 2, len: 6 },
          issuedOn: { at: 8, len: 6, format: "YYMMDD" },
          serial: { at: 14, len: 4 },
          validityDays: 30,
        },
      ]),
    );
    const { scan } = await setup(layouts);
    const res = await scan({ code: "77 0012 5026 1020 7781", symbology: "ITF" });
    expect(res.json()).toMatchObject({
      code: "770012502610207781",
      issuer: "DEMO",
      amountGrosze: 1250,
      amountSource: "barcode",
      expiresAtSource: "barcode",
      expiresInDays: 22,
      expiringSoon: false,
    });
  });
});

describe("vouchers (list)", () => {
  async function wallet() {
    const ctx = await setup();
    const expiring = await ctx.scan({ code: "11111111", symbology: "ITF", expiresOn: "2026-10-30" });
    const later = await ctx.scan({ code: "22222222", symbology: "ITF", expiresOn: "2026-12-20" });
    const expired = await ctx.scan({ code: "33333333", symbology: "ITF", expiresOn: "2026-10-27" });
    const used = await ctx.scan({ code: "44444444", symbology: "ITF", expiresOn: "2026-11-15" });
    await ctx.app.inject({
      method: "PATCH",
      url: `/v1/vouchers/${used.json().id}`,
      headers: ctx.auth,
      payload: { status: "used" },
    });
    return {
      ...ctx,
      ids: {
        expiring: expiring.json().id,
        later: later.json().id,
        expired: expired.json().id,
        used: used.json().id,
      },
    };
  }

  it("returns the vouchers expiring first, with a summary (contract)", async () => {
    const { app, auth, ids } = await wallet();
    const res = await app.inject({ url: "/v1/vouchers?status=active,used,expired", headers: auth });
    expect(res.statusCode).toBe(200);
    assertMatchesContract("/v1/vouchers", "get", 200, res.json());
    expect(res.json().items.map((v: { id: string }) => v.id)).toEqual([
      ids.expiring,
      ids.later,
      ids.used,
      ids.expired,
    ]);
    expect(res.json().summary).toMatchObject({
      activeCount: 2,
      expiringSoonCount: 1,
      usedCount: 1,
      expiredCount: 1,
      nextExpiresAt: "2026-10-30T22:59:59.999Z",
    });
    expect(res.headers["cache-control"]).toBe("no-store");
  });

  it("sums only the active vouchers whose amount is known", async () => {
    const { app, auth, scan } = await setup();
    await scan({ code: "11111111", symbology: "ITF", amountGrosze: 1250 });
    await scan({ code: "22222222", symbology: "ITF", amountGrosze: 300 });
    await scan({ code: "33333333", symbology: "ITF" });
    const res = await app.inject({ url: "/v1/vouchers", headers: auth });
    expect(res.json().summary).toMatchObject({ activeCount: 3, activeAmountGrosze: 1550 });
  });

  it("hides expired vouchers by default and filters on request", async () => {
    const { app, auth, ids } = await wallet();
    const byDefault = await app.inject({ url: "/v1/vouchers", headers: auth });
    expect(byDefault.json().items.map((v: { id: string }) => v.id)).not.toContain(ids.expired);
    const onlyActive = await app.inject({ url: "/v1/vouchers?status=active", headers: auth });
    expect(onlyActive.json().items.map((v: { status: string }) => v.status)).toEqual(["active", "active"]);
    // The summary still counts everything, so the header can warn about expiring bons.
    expect(onlyActive.json().summary).toMatchObject({ usedCount: 1, expiredCount: 1 });
    const limited = await app.inject({ url: "/v1/vouchers?limit=1", headers: auth });
    expect(limited.json().items).toHaveLength(1);
    expect((await app.inject({ url: "/v1/vouchers?status=gone", headers: auth })).statusCode).toBe(400);
  });

  it("leaves the barcode SVG out of the list and includes it in the detail (contract)", async () => {
    const { app, auth, ids } = await wallet();
    const list = await app.inject({ url: "/v1/vouchers", headers: auth });
    expect(list.json().items[0].barcode.svg).toBeUndefined();
    const one = await app.inject({ url: `/v1/vouchers/${ids.expiring}`, headers: auth });
    expect(one.statusCode).toBe(200);
    assertMatchesContract("/v1/vouchers/{voucherId}", "get", 200, one.json());
    expect(one.json().barcode.svg).toContain("<svg xmlns=");
  });
});

describe("vouchers (one)", () => {
  it("marks a voucher used and active again (contract)", async () => {
    const { app, auth, scan } = await setup();
    const id = (await scan({ code: GS1_CODE, symbology: "CODE128" })).json().id;
    const patch = (payload: Record<string, unknown>) =>
      app.inject({ method: "PATCH", url: `/v1/vouchers/${id}`, headers: auth, payload });

    const used = await patch({ status: "used" });
    expect(used.statusCode).toBe(200);
    assertMatchesContract("/v1/vouchers/{voucherId}", "patch", 200, used.json());
    expect(used.json()).toMatchObject({ status: "used", expiringSoon: false });
    expect(used.json().usedAt).toBe(NOW.toISOString());
    expect((await patch({ status: "active" })).json()).toMatchObject({ status: "active", usedAt: null });
  });

  it("corrects what was read off the bon", async () => {
    const { app, auth, scan } = await setup();
    const id = (await scan({ code: GS1_CODE, symbology: "CODE128" })).json().id;
    const res = await app.inject({
      method: "PATCH",
      url: `/v1/vouchers/${id}`,
      headers: auth,
      payload: { amountGrosze: 480, expiresOn: "2026-10-29", note: "ostatni dzień" },
    });
    expect(res.json()).toMatchObject({
      amountGrosze: 480,
      amountSource: "manual",
      expiresAtSource: "manual",
      expiresInDays: 1,
      expiringSoon: true,
      note: "ostatni dzień",
    });
    const cleared = await app.inject({
      method: "PATCH",
      url: `/v1/vouchers/${id}`,
      headers: auth,
      payload: { amountGrosze: null, note: null },
    });
    expect(cleared.json()).toMatchObject({ amountGrosze: null, amountSource: null, note: null });
    const empty = await app.inject({
      method: "PATCH",
      url: `/v1/vouchers/${id}`,
      headers: auth,
      payload: {},
    });
    expect(empty.statusCode).toBe(400);
  });

  it("serves the barcode as an SVG image", async () => {
    const { app, auth, scan } = await setup();
    const id = (await scan({ code: GS1_CODE, symbology: "CODE128" })).json().id;
    const res = await app.inject({ url: `/v1/vouchers/${id}/barcode.svg`, headers: auth });
    expect(res.statusCode).toBe(200);
    expect(res.headers["content-type"]).toContain("image/svg+xml");
    expect(res.headers["cache-control"]).toBe("private, no-store");
    expect(res.body).toContain("<svg xmlns=");
  });

  it("says so when a code cannot be drawn as a barcode", async () => {
    const { app, auth, scan } = await setup();
    // A QR payload with characters Code 128 cannot carry; only the paper bon works.
    const scanned = await scan({ code: "bon żabka 12,50", symbology: "QR" });
    expect(scanned.json().barcode).toMatchObject({ renderable: false });
    expect(scanned.json().barcode.svg).toBeUndefined();
    const res = await app.inject({ url: `/v1/vouchers/${scanned.json().id}/barcode.svg`, headers: auth });
    expect(res.statusCode).toBe(409);
    expect(res.json().code).toBe("CODE_NOT_RENDERABLE");
  });

  it("deletes a voucher (contract)", async () => {
    const { app, auth, scan } = await setup();
    const id = (await scan({ code: GS1_CODE, symbology: "CODE128" })).json().id;
    const res = await app.inject({ method: "DELETE", url: `/v1/vouchers/${id}`, headers: auth });
    expect(res.statusCode).toBe(204);
    assertMatchesContract("/v1/vouchers/{voucherId}", "delete", 204, res.body);
    expect((await app.inject({ url: `/v1/vouchers/${id}`, headers: auth })).statusCode).toBe(404);
    expect(
      (await app.inject({ method: "DELETE", url: `/v1/vouchers/${id}`, headers: auth })).statusCode,
    ).toBe(404);
  });

  it("never shows another user's voucher", async () => {
    const { app, repo, auth, scan } = await setup();
    const mine = (await scan({ code: GS1_CODE, symbology: "CODE128" })).json().id;
    const theirs = (
      await repo.insert({
        userId: OTHER_USER_ID,
        code: "99999999",
        symbology: "ITF",
        parsedBy: null,
        issuer: null,
        serial: null,
        amountGrosze: 500,
        amountSource: null,
        containerCount: null,
        issuedAt: null,
        expiresAt: null,
        expiresAtSource: null,
        storeId: null,
        machineId: null,
        note: null,
        scannedAt: NOW,
        usedAt: null,
      })
    ).id;

    expect((await app.inject({ url: `/v1/vouchers/${theirs}`, headers: auth })).statusCode).toBe(404);
    expect(
      (await app.inject({ method: "DELETE", url: `/v1/vouchers/${theirs}`, headers: auth })).statusCode,
    ).toBe(404);
    const list = await app.inject({ url: "/v1/vouchers?status=active,used,expired", headers: auth });
    expect(list.json().items.map((v: { id: string }) => v.id)).toEqual([mine]);
  });

  it("requires authentication", async () => {
    const { app } = await setup();
    const id = "55555555-5555-4555-8555-555555555555";
    expect((await app.inject({ url: "/v1/vouchers" })).statusCode).toBe(401);
    expect((await app.inject({ method: "POST", url: "/v1/vouchers", payload: {} })).statusCode).toBe(401);
    expect((await app.inject({ url: `/v1/vouchers/${id}` })).statusCode).toBe(401);
    expect((await app.inject({ url: `/v1/vouchers/${id}/barcode.svg` })).statusCode).toBe(401);
    expect((await app.inject({ method: "DELETE", url: `/v1/vouchers/${id}` })).statusCode).toBe(401);
  });
});

describe("voucher layout configuration", () => {
  it("accepts an empty configuration", () => {
    expect(parseVoucherLayouts("[]")).toEqual([]);
  });

  it("refuses a configuration that would mis-read a bon", () => {
    expect(() => parseVoucherLayouts("{")).toThrow(/not valid JSON/);
    expect(() => parseVoucherLayouts('[{"id":"a"}]')).toThrow(/length/);
    // A slice reaching past the end of the code would read an empty string.
    expect(() => parseVoucherLayouts('[{"id":"a","length":10,"amount":{"at":8,"len":6}}]')).toThrow(
      /reaches past/,
    );
    expect(() => parseVoucherLayouts('[{"id":"a","length":10,"validityDays":30}]')).toThrow(/needs issuedOn/);
    expect(() => parseVoucherLayouts('[{"id":"a","length":10},{"id":"a","length":12}]')).toThrow(
      /two layouts with id/,
    );
    expect(() =>
      parseVoucherLayouts('[{"id":"a","length":10,"issuedOn":{"at":0,"len":6,"format":"YY-MM"}}]'),
    ).toThrow(/VOUCHER_LAYOUTS is invalid/);
  });
});

describe.skipIf(!hasInfra)("voucher repository (integration)", () => {
  let runtime: Runtime;
  beforeAll(async () => {
    runtime = await infraRuntime([]);
    await migrate(runtime.ctx.sql, () => {});
  });
  afterAll(() => runtime?.close());

  it("stores, finds, updates and deletes a voucher", async () => {
    const { sql } = runtime.ctx;
    const repo = createVoucherRepo(sql);
    const [user] = await sql<{ id: string }[]>`
      insert into users (device_id) values (${randomUUID()}) returning id`;
    const uid = user!.id;
    const code = `BON-${uid}`;

    const inserted = await repo.insert({
      userId: uid,
      code,
      symbology: "CODE128",
      parsedBy: "gs1",
      issuer: null,
      serial: "7781",
      amountGrosze: 1250,
      amountSource: "barcode",
      containerCount: 25,
      issuedAt: null,
      expiresAt: new Date("2026-12-31T22:59:59.999Z"),
      expiresAtSource: "barcode",
      storeId: null,
      machineId: null,
      note: null,
      scannedAt: NOW,
      usedAt: null,
    });
    expect(inserted).toMatchObject({ code, amountGrosze: 1250, containerCount: 25, serial: "7781" });
    expect(await repo.findByCode(uid, code)).toMatchObject({ id: inserted.id });
    // The same code cannot be stored twice for one user.
    await expect(repo.insert({ ...inserted, userId: uid })).rejects.toThrow();

    const used = await repo.update(uid, inserted.id, { usedAt: NOW, amountGrosze: 999 }, NOW);
    expect(used).toMatchObject({ amountGrosze: 999 });
    expect(used?.usedAt).toBeInstanceOf(Date);
    expect(await repo.list(uid, 10)).toHaveLength(1);
    expect(await repo.update(OTHER_USER_ID, inserted.id, { usedAt: null }, NOW)).toBeNull();
    expect(await repo.remove(OTHER_USER_ID, inserted.id)).toBe(false);
    expect(await repo.remove(uid, inserted.id)).toBe(true);
    expect(await repo.get(uid, inserted.id)).toBeNull();
  });
});
