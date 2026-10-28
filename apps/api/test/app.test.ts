import { describe, expect, it } from "vitest";
import { buildApp } from "../src/app";
import { signSession } from "../src/http/auth";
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
