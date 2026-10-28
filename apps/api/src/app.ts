import cors from "@fastify/cors";
import { openapiDocument } from "@bottlemap/contracts";
import Fastify, { type FastifyInstance, type FastifyRequest } from "fastify";
import {
  registerAuth,
  registerDeviceAuthRoute,
  registerGoogleAuthRoute,
  registerLogoutRoute,
} from "./http/auth";
import { ApiError, registerErrorHandler } from "./http/errors";
import { googleVerifier, type GoogleVerifier } from "./http/google";
import type { Runtime } from "./runtime";

export type Role = "read" | "write" | "all";

/** Rewrites document-local refs so route schemas can use `openapi#/components/schemas/X`. */
function rebase(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(rebase);
  if (!node || typeof node !== "object") return node;
  return Object.fromEntries(
    Object.entries(node).map(([k, v]) => [
      k,
      k === "$ref" && typeof v === "string" && v.startsWith("#/") ? `openapi${v}` : rebase(v),
    ]),
  );
}

/**
 * Builds the HTTP app for a process role. read-api serves GET/SSE, write-api serves mutations;
 * the edge routes by method. "all" is for local development and tests.
 */
export interface BuildAppOptions {
  /** Overrides Google ID token verification; tests inject a fake so they need no network. */
  googleVerifier?: GoogleVerifier;
}

export async function buildApp(
  runtime: Runtime,
  role: Role,
  opts: BuildAppOptions = {},
): Promise<FastifyInstance> {
  const { ctx, modules } = runtime;
  const app = Fastify({
    loggerInstance: ctx.log,
    trustProxy: true,
    ajv: {
      customOptions: { strict: false, removeAdditional: false, coerceTypes: "array", allErrors: true },
      plugins: [(await import("ajv-formats")).default as never],
    },
  });

  app.addSchema({ $id: "openapi", components: rebase(openapiDocument.components) as object });
  // Credentialed CORS (cookie session) only for the app's own origins; any other origin may still
  // call public endpoints with an API key, but the browser will not send or accept cookies.
  const appOrigins = new Set(ctx.config.APP_ORIGINS);
  const corsOptions = {
    origin: true,
    allowedHeaders: [
      "Content-Type",
      "Authorization",
      "X-Api-Key",
      "X-CSRF-Token",
      "If-None-Match",
      "Idempotency-Key",
      "Last-Event-ID",
    ],
    exposedHeaders: [
      "ETag",
      "RateLimit-Limit",
      "RateLimit-Remaining",
      "RateLimit-Reset",
      "Retry-After",
      "Deprecation",
      "Sunset",
    ],
  };
  await app.register(cors, {
    delegator: async (request: FastifyRequest) => ({
      ...corsOptions,
      credentials: appOrigins.has(request.headers.origin ?? ""),
    }),
  });
  registerErrorHandler(app);

  // Only the Cloudflare edge may reach the origin, so the WAF and rate limits cannot be bypassed.
  const edgeSecret = ctx.config.EDGE_SHARED_SECRET;
  if (edgeSecret) {
    app.addHook("onRequest", async (request) => {
      if (request.url === "/healthz") return;
      if (request.headers["x-bottlemap-edge"] !== edgeSecret) {
        throw new ApiError(403, "FORBIDDEN_ORIGIN", "Requests must come through the BottleMap edge");
      }
    });
  }
  registerAuth(app, ctx);

  app.get("/healthz", async () => ({ ok: true, role }));

  for (const m of modules) await m.httpPlugins?.(app, ctx);
  if (role !== "write") for (const m of modules) await m.readRoutes?.(app, ctx);
  if (role !== "read") {
    registerDeviceAuthRoute(app, ctx);
    registerLogoutRoute(app, ctx);
    // Without a client id an ID token cannot be tied to this app, so the route would accept
    // tokens minted for anyone. It stays unregistered rather than being insecure.
    const verifier =
      opts.googleVerifier ??
      (ctx.config.GOOGLE_CLIENT_ID ? googleVerifier(ctx.config.GOOGLE_CLIENT_ID) : undefined);
    if (verifier) registerGoogleAuthRoute(app, ctx, verifier);
    else ctx.log.info("GOOGLE_CLIENT_ID is not set — sign-in with Google is disabled");
    for (const m of modules) await m.writeRoutes?.(app, ctx);
  }
  return app;
}
