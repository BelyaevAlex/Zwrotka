import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { SignJWT, jwtVerify } from "jose";
import type { ModuleContext } from "../context";
import { ApiError, unauthorized } from "./errors";

declare module "fastify" {
  interface FastifyRequest {
    /** Set when a valid bearer session token is present. */
    user?: { id: string };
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

/** Decodes `Authorization: Bearer` into `request.user`. Does not reject anonymous requests. */
export function registerAuth(app: FastifyInstance, ctx: ModuleContext): void {
  app.decorateRequest("user", undefined);
  app.decorateRequest("apiKey", undefined);
  app.addHook("onRequest", async (request) => {
    const header = request.headers.authorization;
    if (!header?.startsWith("Bearer ")) return;
    const userId = await verifySession(ctx.config.SESSION_SECRET, header.slice(7));
    if (!userId) throw new ApiError(401, "INVALID_TOKEN", "Invalid or expired session token");
    if (await ctx.redis.exists(deletedKey(userId))) {
      throw new ApiError(401, "INVALID_TOKEN", "Invalid or expired session token");
    }
    request.user = { id: userId };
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
    async (request) => {
      const { deviceId } = request.body;
      const [user] = await ctx.sql<{ id: string }[]>`
        insert into users (device_id) values (${deviceId})
        on conflict (device_id) do update set device_id = excluded.device_id
        returning id`;
      await ctx.sql`insert into user_trust (user_id) values (${user!.id}) on conflict do nothing`;
      await ctx.sql`insert into notification_prefs (user_id) values (${user!.id}) on conflict do nothing`;
      return { token: await signSession(ctx.config.SESSION_SECRET, user!.id), userId: user!.id };
    },
  );
}
