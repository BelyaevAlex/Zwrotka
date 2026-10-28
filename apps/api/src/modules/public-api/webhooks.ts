import { createHmac, timingSafeEqual } from "node:crypto";
import type { Job, ModuleContext } from "../../context";
import type { Consumer } from "../../events/consumer";
import type { EventEnvelope } from "../../events/types";
import type { AttemptUpdate, DueDelivery, PublicApiRepo } from "./repository";

export const SIGNATURE_HEADER = "X-BottleMap-Signature";

/** Maps internal events to public webhook event names (design D11). */
export const WEBHOOK_EVENTS = {
  "status.changed": "machine.status_changed",
  "prediction.changed": "machine.prediction_changed",
} as const;

export const RETRY = {
  firstDelayMs: 30_000,
  maxDelayMs: 4 * 3600_000,
  /** After this long since creation a failing delivery is moved to the dead-letter state. */
  giveUpAfterMs: 24 * 3600_000,
  timeoutMs: 10_000,
  leaseMs: 60_000,
  batchSize: 50,
};

/** `t=<unix seconds>,v1=<hex HMAC-SHA256 of "<t>.<body>">` (Stripe-style, replay-resistant). */
export function signPayload(secret: string, body: string, at: Date): string {
  const t = Math.floor(at.getTime() / 1000);
  const v1 = createHmac("sha256", secret).update(`${t}.${body}`).digest("hex");
  return `t=${t},v1=${v1}`;
}

/** Reference verifier for partners (also used in tests). */
export function verifySignature(
  secret: string,
  body: string,
  header: string,
  now: Date,
  toleranceS = 300,
): boolean {
  const parts = Object.fromEntries(header.split(",").map((p) => p.split("=", 2) as [string, string]));
  const t = Number(parts.t);
  if (!Number.isFinite(t) || !parts.v1) return false;
  if (Math.abs(now.getTime() / 1000 - t) > toleranceS) return false;
  const expected = Buffer.from(createHmac("sha256", secret).update(`${t}.${body}`).digest("hex"));
  const given = Buffer.from(parts.v1);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

/** Exponential backoff: 30 s, 1 min, 2 min, … capped at 4 h. */
export const backoffMs = (attempt: number): number =>
  Math.min(RETRY.maxDelayMs, RETRY.firstDelayMs * 2 ** Math.max(0, attempt - 1));

/** Outcome of one attempt; `attempt` is the number of attempts made so far, including this one. */
export function nextState(
  d: Pick<DueDelivery, "attempt" | "createdAt">,
  responseStatus: number | null,
  now: Date,
): AttemptUpdate {
  const attempt = d.attempt + 1;
  if (responseStatus !== null && responseStatus >= 200 && responseStatus < 300) {
    return { status: "delivered", attempt, responseStatus, nextAttemptAt: null };
  }
  const next = new Date(now.getTime() + backoffMs(attempt));
  if (next.getTime() - new Date(d.createdAt).getTime() > RETRY.giveUpAfterMs) {
    return { status: "dead", attempt, responseStatus, nextAttemptAt: null };
  }
  return { status: "failed", attempt, responseStatus, nextAttemptAt: next };
}

export function webhookPayload(event: EventEnvelope): {
  name: string;
  body: { id: string; type: string; createdAt: string; data: unknown };
} | null {
  const name = WEBHOOK_EVENTS[event.type as keyof typeof WEBHOOK_EVENTS];
  if (!name) return null;
  return { name, body: { id: event.id, type: name, createdAt: event.createdAt, data: event.payload } };
}

export function webhookConsumer(ctx: ModuleContext, repo: () => PublicApiRepo): Consumer {
  return {
    group: "public-api.webhooks",
    types: ["status.changed", "prediction.changed"],
    async handle(event) {
      const p = webhookPayload(event);
      if (!p) return;
      await repo().enqueueDeliveries(p.name, event.id, p.body, ctx.now());
    },
  };
}

export type Fetch = (url: string, init: RequestInit) => Promise<{ status: number }>;

/** Sends one delivery; returns the HTTP status or null on network error / timeout. */
export async function deliver(d: DueDelivery, fetchFn: Fetch, now: Date): Promise<number | null> {
  const body = JSON.stringify(d.payload);
  try {
    const res = await fetchFn(d.url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "user-agent": "BottleMap-Webhooks/1",
        [SIGNATURE_HEADER]: signPayload(d.secret, body, now),
        "X-BottleMap-Event": d.event,
        "X-BottleMap-Delivery": d.id,
      },
      body,
      signal: AbortSignal.timeout(RETRY.timeoutMs),
    });
    return res.status;
  } catch {
    return null;
  }
}

export async function runDeliveries(
  ctx: ModuleContext,
  repo: PublicApiRepo,
  fetchFn: Fetch,
): Promise<number> {
  const now = ctx.now();
  const due = await repo.claimDueDeliveries(now, new Date(now.getTime() + RETRY.leaseMs), RETRY.batchSize);
  await Promise.all(
    due.map(async (d) => {
      const status = await deliver(d, fetchFn, ctx.now());
      const update = nextState(d, status, ctx.now());
      if (update.status === "dead")
        ctx.log.warn({ deliveryId: d.id, webhookId: d.webhookId }, "webhook dead");
      await repo.recordAttempt(d.id, update);
    }),
  );
  return due.length;
}

export function deliveryJob(ctx: ModuleContext, repo: () => PublicApiRepo, fetchFn: Fetch): Job {
  return {
    name: "public-api.webhook-delivery",
    everyMs: 5_000,
    run: async () => {
      while ((await runDeliveries(ctx, repo(), fetchFn)) === RETRY.batchSize);
    },
  };
}
