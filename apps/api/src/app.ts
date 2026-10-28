import cors from "@fastify/cors";
import { openapiDocument } from "@bottlemap/contracts";
import Fastify, { type FastifyInstance } from "fastify";
import { registerAuth, registerDeviceAuthRoute } from "./http/auth";
import { ApiError, registerErrorHandler } from "./http/errors";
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
export async function buildApp(runtime: Runtime, role: Role): Promise<FastifyInstance> {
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
  await app.register(cors, {
    origin: true,
    exposedHeaders: [
      "ETag",
      "RateLimit-Limit",
      "RateLimit-Remaining",
      "RateLimit-Reset",
      "Retry-After",
      "Deprecation",
      "Sunset",
    ],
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
    for (const m of modules) await m.writeRoutes?.(app, ctx);
  }
  return app;
}
