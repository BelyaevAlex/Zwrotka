import type { FastifyInstance, FastifyRequest } from "fastify";
import type { ModuleContext } from "../../context";
import { notFound, unauthorized } from "../../http/errors";
import { requireUser } from "../../http/auth";
import { generateKey, generateWebhookSecret, isUuid } from "./keys";
import type { ApiKeyRow, DeliveryRow, PublicApiRepo, WebhookRow } from "./repository";

const iso = (d: Date | string | null): string | null => (d === null ? null : new Date(d).toISOString());

export const apiKeyDto = (k: ApiKeyRow) => ({
  id: k.id,
  name: k.name,
  prefix: k.prefix,
  tier: k.tier,
  createdAt: iso(k.createdAt)!,
  revokedAt: iso(k.revokedAt),
});

export const webhookDto = (w: WebhookRow) => ({
  id: w.id,
  url: w.url,
  events: w.events,
  createdAt: iso(w.createdAt)!,
});

export const deliveryDto = (d: DeliveryRow) => ({
  id: d.id,
  event: d.event,
  attempt: d.attempt,
  status: d.status,
  responseStatus: d.responseStatus,
  nextAttemptAt: iso(d.nextAttemptAt),
  createdAt: iso(d.createdAt)!,
});

const userId = (request: FastifyRequest): string => {
  if (!request.user) throw unauthorized();
  return request.user.id;
};

const keyIdParams = { type: "object", properties: { keyId: { type: "string" } } };
const webhookIdParams = { type: "object", properties: { webhookId: { type: "string" } } };

/** GET routes of the developer portal. */
export async function developerReadRoutes(app: FastifyInstance, repo: () => PublicApiRepo): Promise<void> {
  app.get("/v1/developer/keys", { preHandler: requireUser }, async (request) => ({
    items: (await repo().listKeys(userId(request))).map(apiKeyDto),
  }));

  app.get("/v1/developer/webhooks", { preHandler: requireUser }, async (request) => ({
    items: (await repo().listWebhooks(userId(request))).map(webhookDto),
  }));

  app.get<{ Params: { webhookId: string } }>(
    "/v1/developer/webhooks/:webhookId/deliveries",
    { preHandler: requireUser, schema: { params: webhookIdParams } },
    async (request) => {
      const { webhookId } = request.params;
      if (!isUuid(webhookId) || !(await repo().getWebhook(webhookId, userId(request)))) {
        throw notFound("Webhook");
      }
      return { items: (await repo().listDeliveries(webhookId, 100)).map(deliveryDto) };
    },
  );
}

/** Mutating routes of the developer portal. */
export async function developerWriteRoutes(
  app: FastifyInstance,
  ctx: ModuleContext,
  repo: () => PublicApiRepo,
): Promise<void> {
  app.post<{ Body: { name: string } }>(
    "/v1/developer/keys",
    {
      preHandler: requireUser,
      schema: {
        body: {
          type: "object",
          additionalProperties: false,
          required: ["name"],
          properties: { name: { type: "string", minLength: 1, maxLength: 80 } },
        },
      },
    },
    async (request, reply) => {
      const { key, prefix, hash } = generateKey();
      const row = await repo().insertKey({
        ownerUserId: userId(request),
        name: request.body.name,
        prefix,
        hash,
      });
      return reply.status(201).send({ ...apiKeyDto(row), secret: key });
    },
  );

  app.post<{ Params: { keyId: string } }>(
    "/v1/developer/keys/:keyId/rotate",
    { preHandler: requireUser, schema: { params: keyIdParams } },
    async (request) => {
      const { keyId } = request.params;
      const { key, prefix, hash } = generateKey();
      const row = isUuid(keyId) ? await repo().rotateKey(keyId, userId(request), prefix, hash) : null;
      if (!row) throw notFound("API key");
      return { ...apiKeyDto(row), secret: key };
    },
  );

  app.delete<{ Params: { keyId: string } }>(
    "/v1/developer/keys/:keyId",
    { preHandler: requireUser, schema: { params: keyIdParams } },
    async (request, reply) => {
      const { keyId } = request.params;
      if (!isUuid(keyId) || !(await repo().revokeKey(keyId, userId(request), ctx.now()))) {
        throw notFound("API key");
      }
      return reply.status(204).send();
    },
  );

  app.post<{ Body: { url: string; events: string[] } }>(
    "/v1/developer/webhooks",
    { preHandler: requireUser, schema: { body: { $ref: "openapi#/components/schemas/WebhookCreate" } } },
    async (request, reply) => {
      const secret = generateWebhookSecret();
      const row = await repo().insertWebhook({
        ownerUserId: userId(request),
        url: request.body.url,
        events: [...new Set(request.body.events)],
        secret,
      });
      return reply.status(201).send({ ...webhookDto(row), secret });
    },
  );

  app.delete<{ Params: { webhookId: string } }>(
    "/v1/developer/webhooks/:webhookId",
    { preHandler: requireUser, schema: { params: webhookIdParams } },
    async (request, reply) => {
      const { webhookId } = request.params;
      if (!isUuid(webhookId) || !(await repo().deleteWebhook(webhookId, userId(request), ctx.now()))) {
        throw notFound("Webhook");
      }
      return reply.status(204).send();
    },
  );
}
