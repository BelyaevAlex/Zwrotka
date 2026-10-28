import { assertMatchesContract } from "@bottlemap/contracts/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/app";
import { signSession, verifySession } from "../src/http/auth";
import { CSRF_COOKIE, CSRF_HEADER, SESSION_COOKIE } from "../src/http/cookies";
import type { GoogleIdentity, GoogleVerifier } from "../src/http/google";
import { accountModule } from "../src/modules/account";
import type { Runtime } from "../src/runtime";
import { hasInfra, infraRuntime } from "./helpers";

const ALICE: GoogleIdentity = {
  sub: "google-sub-alice",
  email: "alice@example.com",
  emailVerified: true,
  name: "Alice Example",
};
const BOB: GoogleIdentity = {
  sub: "google-sub-bob",
  email: "bob@example.com",
  emailVerified: true,
  name: "Bob Example",
};

/** Stands in for Google: "valid-<sub>" verifies, anything else is rejected. */
const verifier: GoogleVerifier = async (idToken) => {
  for (const identity of [ALICE, BOB]) {
    if (idToken === `valid-${identity.sub}`) return identity;
  }
  throw new Error("bad token");
};

/**
 * Sign-in with Google against a real database, because what matters is which user row the
 * session ends up pointing at — linking versus creating cannot be observed without one.
 */
describe.skipIf(!hasInfra)("POST /v1/auth/google (integration)", () => {
  let runtime: Runtime;

  beforeAll(async () => {
    // /v1/me comes from the account module, which is what reports the signed-in state.
    runtime = await infraRuntime([accountModule]);
    await runtime.ctx.sql`delete from users where google_sub in (${ALICE.sub}, ${BOB.sub})`;
  });
  afterAll(async () => {
    if (!runtime) return;
    await runtime.ctx.sql`delete from users where google_sub in (${ALICE.sub}, ${BOB.sub})`;
    await runtime.ctx.sql`delete from users where device_id = 'device-google-link-1'`;
    await runtime.close();
  });

  const app = () => buildApp(runtime, "all", { googleVerifier: verifier });

  const signIn = (
    instance: Awaited<ReturnType<typeof buildApp>>,
    idToken: string,
    headers: Record<string, string> = {},
  ) => instance.inject({ method: "POST", url: "/v1/auth/google", payload: { idToken }, headers });

  it("issues a session and sets the session cookies", async () => {
    const instance = await app();
    const res = await signIn(instance, `valid-${ALICE.sub}`);
    expect(res.statusCode).toBe(200);
    assertMatchesContract("/v1/auth/google", "post", 200, res.json());

    const { token, userId, email } = res.json();
    expect(email).toBe(ALICE.email);
    expect(await verifySession(runtime.ctx.config.SESSION_SECRET, token)).toBe(userId);

    const cookies = res.headers["set-cookie"] as string[];
    expect(cookies.some((c) => c.startsWith(`${SESSION_COOKIE}=`) && c.includes("HttpOnly"))).toBe(true);
    expect(cookies.some((c) => c.startsWith(`${CSRF_COOKIE}=`))).toBe(true);
    await instance.close();
  });

  it("signs the same person back into the same account", async () => {
    const instance = await app();
    const first = await signIn(instance, `valid-${ALICE.sub}`);
    const second = await signIn(instance, `valid-${ALICE.sub}`);
    expect(second.json().userId).toBe(first.json().userId);
    await instance.close();
  });

  it("links the anonymous account in hand instead of starting a second one", async () => {
    const instance = await app();
    // An anonymous device account, as every client has before signing in.
    const device = await instance.inject({
      method: "POST",
      url: "/v1/auth/device",
      payload: { deviceId: "device-google-link-1" },
    });
    const anonymousId = device.json().userId;

    const csrf = "csrf-token-for-the-double-submit-check";
    const res = await signIn(instance, `valid-${BOB.sub}`, {
      cookie: `${SESSION_COOKIE}=${device.json().token}; ${CSRF_COOKIE}=${csrf}`,
      [CSRF_HEADER]: csrf,
    });
    expect(res.statusCode).toBe(200);
    // Same user: points and reports earned while anonymous stay reachable.
    expect(res.json().userId).toBe(anonymousId);

    const [row] = await runtime.ctx.sql<{ email: string | null; deviceId: string | null }[]>`
      select email, device_id from users where id = ${anonymousId}`;
    expect(row?.email).toBe(BOB.email);
    expect(row?.deviceId).toBe("device-google-link-1");
    await instance.close();
  });

  it("reports the signed-in state on /v1/me", async () => {
    const instance = await app();
    const session = await signIn(instance, `valid-${ALICE.sub}`);
    const me = await instance.inject({
      url: "/v1/me",
      headers: { authorization: `Bearer ${session.json().token}` },
    });
    expect(me.statusCode).toBe(200);
    assertMatchesContract("/v1/me", "get", 200, me.json());
    expect(me.json().googleLinked).toBe(true);
    expect(me.json().email).toBe(ALICE.email);
    await instance.close();
  });

  it("rejects a token Google did not issue", async () => {
    const instance = await app();
    const res = await signIn(instance, "forged-token-pretending-to-be-google");
    expect(res.statusCode).toBe(401);
    expect(res.json().code).toBe("INVALID_GOOGLE_TOKEN");
    await instance.close();
  });

  it("is not registered at all when no client id is configured", async () => {
    // Guards the decision to disable rather than accept unverifiable tokens. The client id is
    // cleared explicitly so the assertion does not depend on the developer's own .env.
    const bare = await buildApp(
      {
        ...runtime,
        ctx: { ...runtime.ctx, config: { ...runtime.ctx.config, GOOGLE_CLIENT_ID: undefined } },
      },
      "all",
    );
    const res = await bare.inject({
      method: "POST",
      url: "/v1/auth/google",
      payload: { idToken: `valid-${ALICE.sub}` },
    });
    expect(res.statusCode).toBe(404);
    await bare.close();
  });

  it("rejects a malformed body before any verification", async () => {
    const instance = await app();
    const res = await instance.inject({ method: "POST", url: "/v1/auth/google", payload: {} });
    expect(res.statusCode).toBe(400);
    await instance.close();
  });
});

describe("session signing", () => {
  it("round-trips a user id", async () => {
    const secret = "a-test-secret-long-enough-for-hs256-aaaa";
    const token = await signSession(secret, "u-1");
    expect(await verifySession(secret, token)).toBe("u-1");
    expect(await verifySession("another-secret-long-enough-for-hs256", token)).toBeNull();
  });
});
