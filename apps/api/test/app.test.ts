import { assertMatchesContract } from "@bottlemap/contracts/testing";
import type { Redis } from "ioredis";
import RedisMock from "ioredis-mock";
import { describe, expect, it } from "vitest";
import { buildApp } from "../src/app";
import { loadConfig } from "../src/config";
import type { BottleMapModule } from "../src/context";
import type { Sql } from "../src/db";
import { markUserDeleted, requireUser, signSession } from "../src/http/auth";
import { parseCookies } from "../src/http/cookies";
import { createRuntime } from "../src/runtime";
import { stubRuntime } from "./helpers";

describe("HTTP skeleton", () => {
  it("serves health per role", async () => {
    const app = await buildApp(await stubRuntime(), "read");
    const res = await app.inject("/healthz");
    expect(res.json()).toEqual({ ok: true, role: "read" });
  });

  it("returns problem+json for unknown routes", async () => {
    const app = await buildApp(await stubRuntime(), "all");
    const res = await app.inject("/v1/nope");
    expect(res.statusCode).toBe(404);
    expect(res.headers["content-type"]).toContain("application/problem+json");
    expect(res.json()).toMatchObject({ status: 404, code: "NOT_FOUND" });
  });

  it("validates request bodies against the OpenAPI contract", async () => {
    const app = await buildApp(await stubRuntime(), "write");
    const res = await app.inject({ method: "POST", url: "/v1/auth/device", payload: { deviceId: "x" } });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ code: "VALIDATION_ERROR" });
    expect(res.json().errors[0].param).toBe("deviceId");
  });

  it("does not expose write routes on the read process", async () => {
    const app = await buildApp(await stubRuntime(), "read");
    const res = await app.inject({
      method: "POST",
      url: "/v1/auth/device",
      payload: { deviceId: "device-123" },
    });
    expect(res.statusCode).toBe(404);
  });

  it("rejects an invalid bearer token and accepts a valid one", async () => {
    const runtime = await stubRuntime();
    const app = await buildApp(runtime, "all");
    const bad = await app.inject({ url: "/healthz", headers: { authorization: "Bearer nope" } });
    expect(bad.statusCode).toBe(401);
    expect(bad.json().code).toBe("INVALID_TOKEN");
    const token = await signSession(runtime.ctx.config.SESSION_SECRET, "user-1");
    const ok = await app.inject({ url: "/healthz", headers: { authorization: `Bearer ${token}` } });
    expect(ok.statusCode).toBe(200);
  });
});

describe("session revocation", () => {
  it("rejects tokens of erased users", async () => {
    const { markUserDeleted } = await import("../src/http/auth");
    const runtime = await stubRuntime();
    const app = await buildApp(runtime, "all");
    const token = await signSession(runtime.ctx.config.SESSION_SECRET, "user-gone");
    await markUserDeleted(runtime.ctx.redis, "user-gone");
    const res = await app.inject({ url: "/healthz", headers: { authorization: `Bearer ${token}` } });
    expect(res.statusCode).toBe(401);
  });
});

describe("edge origin check", () => {
  it("rejects requests without the edge secret when configured", async () => {
    const runtime = await stubRuntime();
    runtime.ctx.config.EDGE_SHARED_SECRET = "edge-secret";
    const app = await buildApp(runtime, "all");
    expect((await app.inject("/healthz")).statusCode).toBe(200);
    const blocked = await app.inject("/v1/nope");
    expect(blocked.statusCode).toBe(403);
    expect(blocked.json().code).toBe("FORBIDDEN_ORIGIN");
    const allowed = await app.inject({ url: "/v1/nope", headers: { "x-bottlemap-edge": "edge-secret" } });
    expect(allowed.statusCode).toBe(404);
  });
});

describe("cookie session and CSRF (design P5)", () => {
  const echo: BottleMapModule = {
    name: "echo",
    async writeRoutes(app) {
      app.get("/test/me", { preHandler: requireUser }, async (r) => ({ id: r.user!.id, via: r.authVia }));
      app.post("/test/me", { preHandler: requireUser }, async (r) => ({ id: r.user!.id, via: r.authVia }));
    },
  };

  async function setup(env: Record<string, string> = {}) {
    const config = loadConfig({ NODE_ENV: "test", ...env });
    const sql = (async () => [{ id: "user-1" }]) as unknown as Sql;
    (sql as unknown as { end: () => Promise<void> }).end = async () => {};
    const runtime = await createRuntime({
      config,
      sql,
      redis: new RedisMock() as unknown as Redis,
      modules: [echo],
    });
    return { runtime, app: await buildApp(runtime, "all") };
  }

  const cookieHeader = (setCookie: string | string[] | undefined) =>
    ([] as string[])
      .concat(setCookie ?? [])
      .map((c) => c.split(";")[0])
      .join("; ");

  it("sets httpOnly session and readable CSRF cookies on device bootstrap", async () => {
    const { app } = await setup();
    const res = await app.inject({
      method: "POST",
      url: "/v1/auth/device",
      payload: { deviceId: "device-123" },
    });
    expect(res.statusCode).toBe(200);
    assertMatchesContract("/v1/auth/device", "post", 200, res.json());
    const cookies = res.headers["set-cookie"] as string[];
    expect(cookies).toHaveLength(2);
    const [session, csrf] = cookies as [string, string];
    expect(session).toMatch(new RegExp(`^bm_session=${res.json().token};`));
    expect(session).toContain("HttpOnly");
    expect(session).toContain("SameSite=Lax");
    expect(session).toContain("Path=/");
    expect(session).toContain(`Max-Age=${180 * 24 * 3600}`);
    expect(session).not.toContain("Secure");
    expect(session).not.toContain("Domain=");
    expect(csrf).toMatch(/^bm_csrf=[A-Za-z0-9_-]{43};/);
    expect(csrf).not.toContain("HttpOnly");
  });

  it("marks cookies Secure in production and applies COOKIE_DOMAIN", async () => {
    const { app } = await setup({
      NODE_ENV: "production",
      COOKIE_DOMAIN: ".bottlemap.pl",
      SESSION_SECRET: "test-production-session-secret-0123456789abcdef",
    });
    const res = await app.inject({
      method: "POST",
      url: "/v1/auth/device",
      payload: { deviceId: "device-123" },
    });
    for (const c of res.headers["set-cookie"] as string[]) {
      expect(c).toContain("Secure");
      expect(c).toContain("Domain=.bottlemap.pl");
    }
  });

  it("authenticates by cookie and requires X-CSRF-Token on mutations", async () => {
    const { app } = await setup();
    const boot = await app.inject({
      method: "POST",
      url: "/v1/auth/device",
      payload: { deviceId: "device-123" },
    });
    const cookie = cookieHeader(boot.headers["set-cookie"]);
    const csrf = /bm_csrf=([^;]+)/.exec(cookie)![1]!;

    const get = await app.inject({ url: "/test/me", headers: { cookie } });
    expect(get.json()).toEqual({ id: "user-1", via: "cookie" });

    const noToken = await app.inject({ method: "POST", url: "/test/me", headers: { cookie } });
    expect(noToken.statusCode).toBe(403);
    expect(noToken.json().code).toBe("CSRF_TOKEN_INVALID");
    const wrong = await app.inject({
      method: "POST",
      url: "/test/me",
      headers: { cookie, "x-csrf-token": "x".repeat(43) },
    });
    expect(wrong.statusCode).toBe(403);
    const ok = await app.inject({
      method: "POST",
      url: "/test/me",
      headers: { cookie, "x-csrf-token": csrf },
    });
    expect(ok.statusCode).toBe(200);
    expect(ok.json()).toEqual({ id: "user-1", via: "cookie" });

    // A stale cookie never blocks re-bootstrapping.
    const again = await app.inject({
      method: "POST",
      url: "/v1/auth/device",
      headers: { cookie: "bm_session=garbage" },
      payload: { deviceId: "device-123" },
    });
    expect(again.statusCode).toBe(200);
  });

  it("prefers the bearer token and exempts it from CSRF", async () => {
    const { app, runtime } = await setup();
    const token = await signSession(runtime.ctx.config.SESSION_SECRET, "user-2");
    const res = await app.inject({
      method: "POST",
      url: "/test/me",
      headers: { authorization: `Bearer ${token}`, cookie: "bm_session=garbage" },
    });
    expect(res.json()).toEqual({ id: "user-2", via: "bearer" });
  });

  it("rejects invalid and revoked session cookies", async () => {
    const { app, runtime } = await setup();
    const bad = await app.inject({ url: "/test/me", headers: { cookie: "bm_session=garbage" } });
    expect(bad.statusCode).toBe(401);
    expect(bad.json().code).toBe("INVALID_TOKEN");
    const token = await signSession(runtime.ctx.config.SESSION_SECRET, "user-gone");
    await markUserDeleted(runtime.ctx.redis, "user-gone");
    const revoked = await app.inject({ url: "/test/me", headers: { cookie: `bm_session=${token}` } });
    expect(revoked.statusCode).toBe(401);
  });

  it("allows credentials only for configured app origins", async () => {
    const { app } = await setup({ APP_ORIGINS: "https://app.bottlemap.pl" });
    const preflight = (origin: string) =>
      app.inject({
        method: "OPTIONS",
        url: "/test/me",
        headers: {
          origin,
          "access-control-request-method": "POST",
          "access-control-request-headers": "content-type,x-csrf-token",
        },
      });
    const own = await preflight("https://app.bottlemap.pl");
    expect(own.headers["access-control-allow-origin"]).toBe("https://app.bottlemap.pl");
    expect(own.headers["access-control-allow-credentials"]).toBe("true");
    expect(String(own.headers["access-control-allow-headers"])).toContain("X-CSRF-Token");
    const other = await preflight("https://partner.example");
    expect(other.headers["access-control-allow-origin"]).toBe("https://partner.example");
    expect(other.headers["access-control-allow-credentials"]).toBeUndefined();
  });
});

describe("cookie parsing", () => {
  it("parses, decodes and keeps the first occurrence", () => {
    expect(parseCookies('a=1; b="x%20y"; a=2; bad; =v')).toEqual({ a: "1", b: "x y" });
    expect(parseCookies(undefined)).toEqual({});
  });
});
