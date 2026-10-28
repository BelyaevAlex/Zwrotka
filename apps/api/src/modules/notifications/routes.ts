import type { PushTokenRequest } from "@bottlemap/contracts";
import { coarsen, type LatLng } from "@bottlemap/domain";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { need, type ModuleContext } from "../../context";
import { requireUser } from "../../http/auth";
import { ApiError, notFound, unauthorized } from "../../http/errors";
import type { NotificationPrefs, NotificationsRepo } from "./repository";

const userId = (request: FastifyRequest): string => {
  if (!request.user) throw unauthorized();
  return request.user.id;
};

const storeParams = { type: "object", properties: { storeId: { type: "string", minLength: 1 } } };

export async function notificationReadRoutes(
  app: FastifyInstance,
  ctx: ModuleContext,
  repo: () => NotificationsRepo,
): Promise<void> {
  app.get("/v1/me/favourites", { preHandler: requireUser }, async (request) => {
    const ids = await repo().listFavouriteStoreIds(userId(request));
    const catalog = need(ctx, "catalog");
    const stores = await Promise.all(ids.map((id) => catalog.getStoreDetail(id, "app")));
    return {
      items: stores.flatMap((s) => {
        if (!s) return [];
        const { openingHours: _openingHours, ...summary } = s;
        return [summary];
      }),
    };
  });

  app.get("/v1/me/notification-preferences", { preHandler: requireUser }, async (request) =>
    repo().getPrefs(userId(request)),
  );
}

export async function notificationWriteRoutes(
  app: FastifyInstance,
  ctx: ModuleContext,
  repo: () => NotificationsRepo,
): Promise<void> {
  app.put<{ Params: { storeId: string } }>(
    "/v1/me/favourites/:storeId",
    { preHandler: requireUser, schema: { params: storeParams } },
    async (request, reply) => {
      if (!(await repo().addFavourite(userId(request), request.params.storeId))) throw notFound("Store");
      return reply.status(204).send();
    },
  );

  app.delete<{ Params: { storeId: string } }>(
    "/v1/me/favourites/:storeId",
    { preHandler: requireUser, schema: { params: storeParams } },
    async (request, reply) => {
      await repo().removeFavourite(userId(request), request.params.storeId);
      return reply.status(204).send();
    },
  );

  app.put<{ Body: NotificationPrefs }>(
    "/v1/me/notification-preferences",
    {
      preHandler: requireUser,
      schema: { body: { $ref: "openapi#/components/schemas/NotificationPreferences" } },
    },
    async (request) => repo().setPrefs(userId(request), request.body),
  );

  app.post<{ Body: PushTokenRequest }>(
    "/v1/me/push-tokens",
    {
      preHandler: requireUser,
      schema: { body: { $ref: "openapi#/components/schemas/PushTokenRequest" } },
    },
    async (request, reply) => {
      const { token, platform, subscription } = request.body;
      if (platform === "web") {
        if (!subscription) {
          throw new ApiError(400, "VALIDATION_ERROR", "Invalid request", "subscription is required for web");
        }
        if (subscription.endpoint !== token) {
          throw new ApiError(
            400,
            "VALIDATION_ERROR",
            "Invalid request",
            "token must equal subscription.endpoint for web",
          );
        }
      }
      await repo().upsertPushToken(
        userId(request),
        token,
        platform,
        platform === "web" ? subscription : undefined,
      );
      return reply.status(204).send();
    },
  );

  /**
   * The app calls this only while location permission is granted ("Podczas używania" / "Zawsze"),
   * so the call itself is the consent. Only a ~100 m coarsened point is stored; it is ignored after
   * 24 h and deleted after 7 days without refresh.
   */
  app.put<{ Body: LatLng }>(
    "/v1/me/location",
    { preHandler: requireUser, schema: { body: { $ref: "openapi#/components/schemas/LatLng" } } },
    async (request, reply) => {
      await repo().setLocation(userId(request), coarsen(request.body), ctx.now());
      return reply.status(204).send();
    },
  );

  app.delete("/v1/me/location", { preHandler: requireUser }, async (request, reply) => {
    await repo().clearLocation(userId(request));
    return reply.status(204).send();
  });
}
