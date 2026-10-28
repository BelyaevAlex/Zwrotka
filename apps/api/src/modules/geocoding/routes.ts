import type { FastifyInstance } from "fastify";
import { requireClient } from "../../http/auth";
import type { Geocoder } from "./types";

const LIMIT = { type: "integer", minimum: 1, maximum: 20, default: 8 };

/** Addresses change rarely, and the same prefix is retyped constantly while typing. */
const GEOCODE_CACHE_CONTROL = "public, max-age=3600, stale-while-revalidate=86400";

export function registerGeocodingRoutes(app: FastifyInstance, geocoder: Geocoder): void {
  app.get<{ Querystring: { q: string; limit: number } }>(
    "/v1/geocode",
    {
      preHandler: requireClient,
      schema: {
        querystring: {
          type: "object",
          required: ["q"],
          properties: {
            q: { type: "string", minLength: 2, maxLength: 120 },
            limit: LIMIT,
          },
        },
      },
    },
    async (request, reply) => {
      const { q, limit } = request.query;
      const items = await geocoder.search(q, limit);
      reply.header("Cache-Control", GEOCODE_CACHE_CONTROL);
      return { items };
    },
  );
}
