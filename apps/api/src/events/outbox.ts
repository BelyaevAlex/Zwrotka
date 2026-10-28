import type { Redis } from "ioredis";
import type { Sql, Tx } from "../db";
import { EVENT_STREAM, type EventMap, type EventType } from "./types";

/**
 * Writes an event in the same transaction as the state change that caused it, so the two
 * can never be lost apart (design D4).
 */
export async function enqueue<T extends EventType>(
  tx: Tx | Sql,
  type: T,
  payload: EventMap[T],
): Promise<void> {
  await tx`insert into outbox (type, payload) values (${type}, ${tx.json(payload as never)})`;
}

/**
 * Publishes unpublished outbox rows to the Redis stream in id order. Safe to run from several
 * workers at once: rows are claimed with `for update skip locked`.
 */
export async function relayOutbox(sql: Sql, redis: Redis, batchSize = 500): Promise<number> {
  return sql.begin(async (tx) => {
    const rows = await tx<{ id: string; type: string; payload: unknown; createdAt: Date }[]>`
      select id, type, payload, created_at from outbox
      where published_at is null
      order by id
      limit ${batchSize}
      for update skip locked`;
    if (rows.length === 0) return 0;
    const pipeline = redis.pipeline();
    for (const r of rows) {
      pipeline.xadd(
        EVENT_STREAM,
        "MAXLEN",
        "~",
        "1000000",
        "*",
        "id",
        r.id,
        "type",
        r.type,
        "payload",
        JSON.stringify(r.payload),
        "createdAt",
        r.createdAt.toISOString(),
      );
    }
    const results = await pipeline.exec();
    const failed = results?.find(([err]) => err);
    if (failed) throw failed[0];
    await tx`update outbox set published_at = now() where id in ${tx(rows.map((r) => r.id))}`;
    return rows.length;
  });
}

/** Deletes published rows older than `days`. */
export async function pruneOutbox(sql: Sql, days = 7): Promise<void> {
  await sql`delete from outbox where published_at < now() - make_interval(days => ${days})`;
}
