import type { FastifyError, FastifyInstance } from "fastify";
import { problemType } from "@bottlemap/contracts";

/** An error rendered as RFC 9457 problem+json with a stable machine-readable `code`. */
export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    public readonly title: string,
    public readonly detail?: string,
    public readonly headers: Record<string, string> = {},
  ) {
    super(detail ?? title);
  }
}

export const notFound = (what: string) => new ApiError(404, "NOT_FOUND", `${what} not found`);
export const unauthorized = () => new ApiError(401, "UNAUTHORIZED", "Authentication required");

export function registerErrorHandler(app: FastifyInstance): void {
  app.setErrorHandler((err: FastifyError | ApiError, request, reply) => {
    if (err instanceof ApiError) {
      for (const [k, v] of Object.entries(err.headers)) reply.header(k, v);
      return reply
        .status(err.status)
        .type("application/problem+json")
        .send({
          type: problemType(err.code),
          title: err.title,
          status: err.status,
          code: err.code,
          ...(err.detail ? { detail: err.detail } : {}),
          instance: request.url,
        });
    }
    if (err.validation) {
      return reply
        .status(400)
        .type("application/problem+json")
        .send({
          type: problemType("VALIDATION_ERROR"),
          title: "Invalid request",
          status: 400,
          code: "VALIDATION_ERROR",
          instance: request.url,
          errors: err.validation.map((v) => ({
            param:
              (v.params as { missingProperty?: string }).missingProperty ??
              (v.instancePath.replace(/^\//, "").replace(/\//g, ".") || err.validationContext || "request"),
            message: v.message ?? "invalid",
          })),
        });
    }
    const status = err.statusCode && err.statusCode >= 400 ? err.statusCode : 500;
    if (status >= 500) request.log.error({ err }, "unhandled error");
    return reply
      .status(status)
      .type("application/problem+json")
      .send({
        type: problemType(status >= 500 ? "INTERNAL" : (err.code ?? "ERROR")),
        title: status >= 500 ? "Internal server error" : err.message,
        status,
        code: status >= 500 ? "INTERNAL" : (err.code ?? "ERROR"),
        instance: request.url,
      });
  });

  app.setNotFoundHandler((request, reply) =>
    reply
      .status(404)
      .type("application/problem+json")
      .send({
        type: problemType("NOT_FOUND"),
        title: "Route not found",
        status: 404,
        code: "NOT_FOUND",
        instance: request.url,
      }),
  );
}
