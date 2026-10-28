import type { Sql } from "../../db";
import type { Tier } from "./rate-limit";

export interface ApiKeyRow {
  id: string;
  ownerUserId: string | null;
  name: string;
  prefix: string;
  hash: string;
  tier: Tier;
  createdAt: Date;
  revokedAt: Date | null;
}

export interface WebhookRow {
  id: string;
  ownerUserId: string | null;
  url: string;
  events: string[];
  secret: string;
  createdAt: Date;
}

export type DeliveryStatus = "pending" | "delivered" | "failed" | "dead";

export interface DeliveryRow {
  id: string;
  webhookId: string;
  event: string;
  attempt: number;
  status: DeliveryStatus;
  responseStatus: number | null;
  nextAttemptAt: Date | null;
  createdAt: Date;
}

export interface DueDelivery extends DeliveryRow {
  url: string;
  secret: string;
  payload: unknown;
}

export interface AttemptUpdate {
  status: DeliveryStatus;
  attempt: number;
  responseStatus: number | null;
  nextAttemptAt: Date | null;
}

/** All SQL of the public-api module. Tests use an in-memory implementation. */
export interface PublicApiRepo {
  findKeyByPrefix(prefix: string): Promise<ApiKeyRow | null>;
  listKeys(ownerUserId: string): Promise<ApiKeyRow[]>;
  insertKey(k: { ownerUserId: string; name: string; prefix: string; hash: string }): Promise<ApiKeyRow>;
  /** Replaces prefix and hash of an active key; null when not found, not owned or revoked. */
  rotateKey(id: string, ownerUserId: string, prefix: string, hash: string): Promise<ApiKeyRow | null>;
  revokeKey(id: string, ownerUserId: string, at: Date): Promise<boolean>;

  listWebhooks(ownerUserId: string): Promise<WebhookRow[]>;
  getWebhook(id: string, ownerUserId: string): Promise<WebhookRow | null>;
  insertWebhook(w: {
    ownerUserId: string;
    url: string;
    events: string[];
    secret: string;
  }): Promise<WebhookRow>;
  deleteWebhook(id: string, ownerUserId: string, at: Date): Promise<boolean>;
  listDeliveries(webhookId: string, limit: number): Promise<DeliveryRow[]>;

  /** Creates one delivery per active subscription; idempotent on (webhook, sourceEventId). */
  enqueueDeliveries(event: string, sourceEventId: string, payload: unknown, now: Date): Promise<number>;
  /** Claims due deliveries by pushing `next_attempt_at` to `leaseUntil` so other runners skip them. */
  claimDueDeliveries(now: Date, leaseUntil: Date, limit: number): Promise<DueDelivery[]>;
  recordAttempt(id: string, update: AttemptUpdate): Promise<void>;
}

export function createPublicApiRepo(sql: Sql): PublicApiRepo {
  const keyCols = sql`id, owner_user_id, name, prefix, hash, tier, created_at, revoked_at`;
  const hookCols = sql`id, owner_user_id, url, events, secret, created_at`;
  const deliveryCols = sql`d.id, d.webhook_id, d.event, d.attempt, d.status, d.response_status,
    d.next_attempt_at, d.created_at`;

  return {
    async findKeyByPrefix(prefix) {
      const [row] = await sql<ApiKeyRow[]>`select ${keyCols} from api_keys where prefix = ${prefix}`;
      return row ?? null;
    },
    listKeys: (owner) =>
      sql<ApiKeyRow[]>`select ${keyCols} from api_keys where owner_user_id = ${owner} order by created_at`,
    async insertKey(k) {
      const [row] = await sql<ApiKeyRow[]>`
        insert into api_keys (owner_user_id, name, prefix, hash)
        values (${k.ownerUserId}, ${k.name}, ${k.prefix}, ${k.hash})
        returning ${keyCols}`;
      return row!;
    },
    async rotateKey(id, owner, prefix, hash) {
      const [row] = await sql<ApiKeyRow[]>`
        update api_keys set prefix = ${prefix}, hash = ${hash}
        where id = ${id} and owner_user_id = ${owner} and revoked_at is null
        returning ${keyCols}`;
      return row ?? null;
    },
    async revokeKey(id, owner, at) {
      const rows = await sql`
        update api_keys set revoked_at = coalesce(revoked_at, ${at})
        where id = ${id} and owner_user_id = ${owner}
        returning id`;
      return rows.length > 0;
    },

    listWebhooks: (owner) =>
      sql<WebhookRow[]>`
        select ${hookCols} from webhooks
        where owner_user_id = ${owner} and deleted_at is null order by created_at`,
    async getWebhook(id, owner) {
      const [row] = await sql<WebhookRow[]>`
        select ${hookCols} from webhooks
        where id = ${id} and owner_user_id = ${owner} and deleted_at is null`;
      return row ?? null;
    },
    async insertWebhook(w) {
      const [row] = await sql<WebhookRow[]>`
        insert into webhooks (owner_user_id, url, events, secret)
        values (${w.ownerUserId}, ${w.url}, ${w.events}, ${w.secret})
        returning ${hookCols}`;
      return row!;
    },
    async deleteWebhook(id, owner, at) {
      const rows = await sql`
        update webhooks set deleted_at = ${at}
        where id = ${id} and owner_user_id = ${owner} and deleted_at is null
        returning id`;
      return rows.length > 0;
    },
    listDeliveries: (webhookId, limit) =>
      sql<DeliveryRow[]>`
        select ${deliveryCols} from webhook_deliveries d
        where d.webhook_id = ${webhookId}
        order by d.created_at desc limit ${limit}`,

    async enqueueDeliveries(event, sourceEventId, payload, now) {
      const rows = await sql`
        insert into webhook_deliveries (webhook_id, event, payload, source_event_id, next_attempt_at)
        select w.id, ${event}, ${sql.json(payload as never)}, ${sourceEventId}, ${now}
        from webhooks w
        where w.deleted_at is null and ${event} = any (w.events)
        on conflict (webhook_id, source_event_id) do nothing
        returning id`;
      return rows.length;
    },
    claimDueDeliveries: (now, leaseUntil, limit) =>
      sql<DueDelivery[]>`
        with due as (
          select d.id from webhook_deliveries d
          join webhooks w on w.id = d.webhook_id and w.deleted_at is null
          where d.status in ('pending', 'failed') and d.next_attempt_at <= ${now}
          order by d.next_attempt_at
          limit ${limit}
          for update of d skip locked
        )
        update webhook_deliveries d set next_attempt_at = ${leaseUntil}
        from due, webhooks w
        where d.id = due.id and w.id = d.webhook_id
        returning ${deliveryCols}, d.payload, w.url, w.secret`,
    async recordAttempt(id, u) {
      await sql`
        update webhook_deliveries
        set status = ${u.status}, attempt = ${u.attempt}, response_status = ${u.responseStatus},
            next_attempt_at = ${u.nextAttemptAt}
        where id = ${id}`;
    },
  };
}
