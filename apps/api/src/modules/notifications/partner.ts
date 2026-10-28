import { createHmac } from "node:crypto";
import type { ModuleContext } from "../../context";
import type { Consumer } from "../../events/consumer";
import type { EventMap } from "../../events/types";

/** Breakdowns at or above this confidence are forwarded to Żabka (spec: notifications, A7). */
export const PARTNER_MIN_CONFIDENCE = 0.8;

export type PartnerFetch = (url: string, init: RequestInit) => Promise<{ status: number }>;

/** Same scheme as public webhooks: `t=<unix>,v1=<hex HMAC-SHA256 of "<t>.<body>">`. */
export function signPartnerBody(secret: string, body: string, at: Date): string {
  const t = Math.floor(at.getTime() / 1000);
  return `t=${t},v1=${createHmac("sha256", secret).update(`${t}.${body}`).digest("hex")}`;
}

/**
 * Forwards breakdowns to Żabka through the adapter (`partnerFeedback`, when the ingest adapter
 * supports it) or, otherwise, a signed webhook to PARTNER_WEBHOOK_URL. Failures throw so the
 * event stays pending and is retried.
 */
export function partnerForwardingConsumer(ctx: ModuleContext, fetchFn: PartnerFetch): Consumer {
  return {
    group: "notifications.partner",
    types: ["status.changed"],
    async handle(event) {
      const p = event.payload as EventMap["status.changed"];
      if (p.status !== "BROKEN" || p.confidence < PARTNER_MIN_CONFIDENCE) return;
      const report = {
        storeId: p.storeId,
        machineId: p.machineId,
        status: p.status,
        confidence: p.confidence,
        at: p.at,
      };
      const adapter = ctx.services.partnerFeedback;
      if (adapter) return adapter.reportBreakdown(report);

      const { PARTNER_WEBHOOK_URL: url, PARTNER_WEBHOOK_SECRET: secret } = ctx.config;
      if (!url || !secret) {
        ctx.log.warn("partner forwarding enabled but no adapter support or PARTNER_WEBHOOK_URL/SECRET");
        return;
      }
      const body = JSON.stringify({ id: event.id, type: "machine.breakdown", data: report });
      const res = await fetchFn(url, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "X-BottleMap-Signature": signPartnerBody(secret, body, ctx.now()),
          "X-BottleMap-Event-Id": event.id,
        },
        body,
        signal: AbortSignal.timeout(10_000),
      });
      if (res.status < 200 || res.status >= 300) {
        throw new Error(`partner webhook responded ${res.status}`);
      }
    },
  };
}
