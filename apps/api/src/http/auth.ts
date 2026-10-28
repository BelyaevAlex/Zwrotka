import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { SignJWT, jwtVerify } from "jose";
import type { ModuleContext } from "../context";
import {
  CSRF_COOKIE,
  CSRF_HEADER,
  SESSION_COOKIE,
  csrfMatches,
  parseCookies,
  sessionCookies,
} from "./cookies";
import { ApiError, unauthorized } from "./errors";

declare module "fastify" {
  interface FastifyRequest {
    /** Set when a valid session (bearer token or `bm_session` cookie) is present. */
    user?: { id: string };
    /** How `user` was authenticated; cookie sessions are subject to the CSRF check. */
    authVia?: "bearer" | "cookie";
    /** Set by the public-api module when a valid X-Api-Key is present. */
    apiKey?: { id: string; tier: "free" | "partner" };
  }
}

const ISSUER = "bottlemap";

export async function signSession(secret: string, userId: string): Promise<string> {
  return new SignJWT({})
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(userId)
    .setIssuer(ISSUER)
    .setIssuedAt()
    .setExpirationTime("180d")
    .sign(new TextEncoder().encode(secret));
}

export async function verifySession(secret: string, token: string): Promise<string | null> {
  try {
    const { payload } = await jwtVerify(token, new TextEncoder().encode(secret), { issuer: ISSUER });
    return payload.sub ?? null;
  } catch {
    return null;
  }
}

const deletedKey = (userId: string) => `user:deleted:${userId}`;
/** Session tokens live 180 days; keep the revocation marker a little longer. */
const DELETED_MARKER_TTL_S = 181 * 24 * 3600;

/** Revokes all session tokens of an erased user (GDPR deletion). */
export async function markUserDeleted(redis: ModuleContext["redis"], userId: string): Promise<void> {
  await redis.set(deletedKey(userId), "1", "EX", DELETED_MARKER_TTL_S);
}

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);
/** Bootstrapping must work even with a stale or revoked cookie, so it ignores the cookie. */
const COOKIE_EXEMPT_ROUTES = new Set(["/v1/auth/device"]);

const invalidToken = () => new ApiError(401, "INVALID_TOKEN", "Invalid or expired session token");

/**
 * Decodes the session into `request.user`: `Authorization: Bearer` first, otherwise the
 * `bm_session` cookie (design P5). Cookie-authenticated mutations must carry `X-CSRF-Token`
 * equal to the `bm_csrf` cookie (double submit). Does not reject anonymous requests.
 */
export function registerAuth(app: FastifyInstance, ctx: ModuleContext): void {
  app.decorateRequest("user", undefined);
  app.decorateRequest("authVia", undefined);
  app.decorateRequest("apiKey", undefined);
  app.addHook("onRequest", async (request) => {
    const header = request.headers.authorization;
    let token: string;
    let via: "bearer" | "cookie";
    let cookies: Record<string, string> = {};
    if (header?.startsWith("Bearer ")) {
      token = header.slice(7);
      via = "bearer";
    } else {
      if (COOKIE_EXEMPT_ROUTES.has(request.routeOptions.url ?? "")) return;
      cookies = parseCookies(request.headers.cookie);
      const cookie = cookies[SESSION_COOKIE];
      if (!cookie) return;
      token = cookie;
      via = "cookie";
    }
    const userId = await verifySession(ctx.config.SESSION_SECRET, token);
    if (!userId) throw invalidToken();
    if (await ctx.redis.exists(deletedKey(userId))) throw invalidToken();
    if (via === "cookie" && !SAFE_METHODS.has(request.method)) {
      const sent = request.headers[CSRF_HEADER];
      if (!csrfMatches(typeof sent === "string" ? sent : undefined, cookies[CSRF_COOKIE])) {
        throw new ApiError(403, "CSRF_TOKEN_INVALID", "Missing or invalid CSRF token");
      }
    }
    request.user = { id: userId };
    request.authVia = via;
  });
}

/** preHandler: requires a signed-in app user. */
export async function requireUser(request: FastifyRequest, _reply: FastifyReply): Promise<void> {
  if (!request.user) throw unauthorized();
}

/** preHandler for public read endpoints: the first-party app (bearer) or a third party (API key). */
export async function requireClient(request: FastifyRequest, _reply: FastifyReply): Promise<void> {
  if (!request.user && !request.apiKey) {
    throw new ApiError(401, "UNAUTHORIZED", "API key or session token required");
  }
}

/** Audience for response shaping (assumption A6: some fields only for the first-party app). */
export const audienceOf = (request: FastifyRequest): "app" | "public" => (request.user ? "app" : "public");

/** Registers POST /v1/auth/device (anonymous account bound to a device). */
export function registerDeviceAuthRoute(app: FastifyInstance, ctx: ModuleContext): void {
  app.post<{ Body: { deviceId: string } }>(
    "/v1/auth/device",
    {
      schema: { body: { $ref: "openapi#/components/schemas/DeviceBootstrapRequest" } },
    },
    async (request, reply) => {
      const { deviceId } = request.body;
      const [user] = await ctx.sql<{ id: string }[]>`
        insert into users (device_id) values (${deviceId})
        on conflict (device_id) do update set device_id = excluded.device_id
        returning id`;
      await ctx.sql`insert into user_trust (user_id) values (${user!.id}) on conflict do nothing`;
      await ctx.sql`insert into notification_prefs (user_id) values (${user!.id}) on conflict do nothing`;
      const token = await signSession(ctx.config.SESSION_SECRET, user!.id);
      // The web app keeps the session in an httpOnly cookie; native/dev clients use the bearer token.
      reply.header("set-cookie", sessionCookies(ctx.config, token));
      return { token, userId: user!.id };
    },
  );
}
