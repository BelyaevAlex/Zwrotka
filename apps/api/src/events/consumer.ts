import type { Redis } from "ioredis";
import { EVENT_STREAM, type EventEnvelope, type EventType } from "./types";

export interface Consumer {
  /** Consumer group name; one group per module concern, e.g. "status.fusion". */
  group: string;
  /** Event types this consumer handles; others are acknowledged and skipped. */
  types: readonly EventType[];
  /** Must be idempotent: events are delivered at least once. */
  handle(event: EventEnvelope): Promise<void>;
}

export interface ConsumerOptions {
  consumerName: string;
  blockMs?: number;
  batchSize?: number;
  /** Messages pending longer than this are reclaimed from dead consumers. */
  claimIdleMs?: number;
  signal?: AbortSignal;
  onError?: (err: unknown, event: EventEnvelope) => void;
}

function parse(fields: string[]): EventEnvelope {
  const m: Record<string, string> = {};
  for (let i = 0; i < fields.length; i += 2) m[fields[i]!] = fields[i + 1]!;
  return { id: m.id!, type: m.type as EventType, payload: JSON.parse(m.payload!), createdAt: m.createdAt! };
}

export async function ensureGroup(redis: Redis, group: string): Promise<void> {
  try {
    await redis.xgroup("CREATE", EVENT_STREAM, group, "0", "MKSTREAM");
  } catch (err) {
    if (!String(err).includes("BUSYGROUP")) throw err;
  }
}

/** Processes one batch; returns the number of messages handled. Exposed for tests. */
export async function consumeOnce(redis: Redis, consumer: Consumer, opts: ConsumerOptions): Promise<number> {
  const { consumerName, batchSize = 100, claimIdleMs = 60_000 } = opts;
  const handleEntries = async (entries: [string, string[]][]) => {
    for (const [streamId, fields] of entries) {
      const event = parse(fields);
      if (consumer.types.includes(event.type)) {
        try {
          await consumer.handle(event);
        } catch (err) {
          opts.onError?.(err, event);
          continue; // left pending; reclaimed and retried later
        }
      }
      await redis.xack(EVENT_STREAM, consumer.group, streamId);
    }
    return entries.length;
  };

  // Reclaim messages abandoned by crashed consumers.
  const claimed = (await redis.xautoclaim(
    EVENT_STREAM,
    consumer.group,
    consumerName,
    claimIdleMs,
    "0-0",
    "COUNT",
    batchSize,
  )) as [string, [string, string[]][]];
  let handled = await handleEntries(claimed[1] ?? []);

  const res = (await redis.xreadgroup(
    "GROUP",
    consumer.group,
    consumerName,
    "COUNT",
    batchSize,
    "BLOCK",
    opts.blockMs ?? 5000,
    "STREAMS",
    EVENT_STREAM,
    ">",
  )) as [string, [string, string[]][]][] | null;
  if (res) handled += await handleEntries(res[0]![1]);
  return handled;
}

/** Runs a consumer until the signal aborts. Uses a dedicated connection because XREADGROUP blocks. */
export async function runConsumer(redis: Redis, consumer: Consumer, opts: ConsumerOptions): Promise<void> {
  const conn = redis.duplicate();
  await ensureGroup(conn, consumer.group);
  try {
    while (!opts.signal?.aborted) await consumeOnce(conn, consumer, opts);
  } finally {
    conn.disconnect();
  }
}
