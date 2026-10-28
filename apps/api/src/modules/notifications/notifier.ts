import { LEVELS, NOTIFY, shouldNotify } from "@bottlemap/domain";
import type { Job, ModuleContext } from "../../context";
import type { Consumer } from "../../events/consumer";
import type { EventMap } from "../../events/types";
import type { PushMessage, PushSender } from "./push";
import type { NotificationKind, NotificationsRepo } from "./repository";

/** Last status per machine and since when it has held (`notify:latest`, field = machineId). */
const LATEST_KEY = "notify:latest";
/** Checks waiting for the flap window to pass (`notify:pending`, score = due time in ms). */
const PENDING_KEY = "notify:pending";
/** Nearby alerts only use locations refreshed within this window. */
export const LOCATION_MAX_AGE_MS = 24 * 3600_000;
const MAX_TRIES = 5;

interface Latest {
  status: string;
  since: string;
  at: string;
}

export interface PendingCheck {
  machineId: string;
  storeId: string;
  status: string;
  since: string;
  kind: Exclude<NotificationKind, "level_up">;
  tries?: number;
}

export interface NotifierDeps {
  repo: () => NotificationsRepo;
  sender: () => PushSender;
}

async function getLatest(ctx: ModuleContext, machineId: string): Promise<Latest | null> {
  const raw = await ctx.redis.hget(LATEST_KEY, machineId);
  return raw ? (JSON.parse(raw) as Latest) : null;
}

/** Records the status; returns since when it has held, or null for an out-of-order event. */
async function recordLatest(ctx: ModuleContext, p: EventMap["status.changed"]): Promise<string | null> {
  const cur = await getLatest(ctx, p.machineId);
  if (cur && Date.parse(cur.at) > Date.parse(p.at)) return null;
  const since = cur && cur.status === p.status ? cur.since : p.at;
  await ctx.redis.hset(LATEST_KEY, p.machineId, JSON.stringify({ status: p.status, since, at: p.at }));
  return since;
}

export function triggerKind(p: EventMap["status.changed"]): PendingCheck["kind"] | null {
  if (p.status === "BROKEN" && p.confidence >= NOTIFY.minBrokenConfidence) return "favourite_broken";
  if (p.status === "FULL") return "nearby_full";
  return null;
}

/** Remembers each status change and schedules a check once the flap window has passed. */
export function statusConsumer(ctx: ModuleContext): Consumer {
  return {
    group: "notifications.notifier",
    types: ["status.changed"],
    async handle(event) {
      const p = event.payload as EventMap["status.changed"];
      const since = await recordLatest(ctx, p);
      if (!since) return;
      const kind = triggerKind(p);
      if (!kind) return;
      const check: PendingCheck = {
        machineId: p.machineId,
        storeId: p.storeId,
        status: p.status,
        since,
        kind,
      };
      // Same member for the same (machine, status, since): redelivered events do not add checks.
      await ctx.redis.zadd(PENDING_KEY, Date.parse(since) + NOTIFY.flapWindowMs, JSON.stringify(check));
    },
  };
}

async function storeLabel(ctx: ModuleContext, storeId: string): Promise<string | null> {
  try {
    const store = await ctx.services.catalog?.getStoreDetail(storeId, "app");
    return store ? `${store.name}, ${store.address}` : null;
  } catch {
    return null;
  }
}

function messageFor(kind: PendingCheck["kind"], label: string | null): Omit<PushMessage, "to"> {
  if (kind === "favourite_broken") {
    return {
      title: "Awaria w ulubionych",
      body: label
        ? `Automat w sklepie ${label} jest niesprawny.`
        : "Jeden z ulubionych automatów jest niesprawny.",
    };
  }
  return {
    title: "Pełny automat w pobliżu",
    body: label ? `Automat w sklepie ${label} jest pełny.` : "Automat w pobliżu jest pełny.",
  };
}

async function sendTo(
  deps: NotifierDeps,
  userIds: string[],
  message: Omit<PushMessage, "to">,
): Promise<number> {
  const tokens = await deps.repo().tokensFor(userIds);
  if (tokens.length === 0) return 0;
  const { invalidTokens } = await deps
    .sender()
    .send(
      tokens.map((t) => ({ ...message, to: t.token, platform: t.platform, subscription: t.subscription })),
    );
  await deps.repo().deleteTokens(invalidTokens);
  return tokens.length - invalidTokens.length;
}

/** Runs one due check: flap suppression, recipients, 30 min cooldown, push. Returns messages sent. */
export async function processCheck(
  ctx: ModuleContext,
  deps: NotifierDeps,
  check: PendingCheck,
): Promise<number> {
  const now = ctx.now();
  const latest = await getLatest(ctx, check.machineId);
  const changedAt = new Date(check.since);
  const stillSameStatus = latest?.status === check.status && latest.since === check.since;
  if (!shouldNotify({ now, changedAt, stillSameStatus })) return 0;

  const repo = deps.repo();
  let recipients: string[];
  if (check.kind === "favourite_broken") {
    recipients = await repo.favouriteRecipients(check.storeId);
  } else {
    const machine = await ctx.services.catalog?.getMachine(check.machineId);
    if (!machine) {
      ctx.log.warn({ machineId: check.machineId }, "nearby alert skipped: machine location unknown");
      return 0;
    }
    recipients = await repo.nearbyRecipients(
      machine.storeLocation,
      NOTIFY.nearbyRadiusM,
      new Date(now.getTime() - LOCATION_MAX_AGE_MS),
    );
  }
  if (recipients.length === 0) return 0;

  const lastSent = await repo.lastSent(recipients, check.machineId);
  const eligible = recipients.filter((u) =>
    shouldNotify({ now, changedAt, stillSameStatus: true, lastSentAt: lastSent.get(u) }),
  );
  const claimed = await repo.claimSend(
    eligible,
    check.machineId,
    check.kind,
    now,
    new Date(now.getTime() - NOTIFY.perMachineCooldownMs),
  );
  if (claimed.length === 0) return 0;
  const message = messageFor(check.kind, await storeLabel(ctx, check.storeId));
  return sendTo(deps, claimed, {
    ...message,
    url: `/store/${encodeURIComponent(check.storeId)}`,
    data: { kind: check.kind, machineId: check.machineId, storeId: check.storeId },
  });
}

/** Processes checks whose flap window has passed. Each check is removed before processing. */
export async function runDueChecks(ctx: ModuleContext, deps: NotifierDeps, limit = 100): Promise<number> {
  const now = ctx.now().getTime();
  const members = await ctx.redis.zrangebyscore(PENDING_KEY, "-inf", now, "LIMIT", 0, limit);
  for (const member of members) {
    if ((await ctx.redis.zrem(PENDING_KEY, member)) !== 1) continue; // taken by another runner
    const check = JSON.parse(member) as PendingCheck;
    try {
      await processCheck(ctx, deps, check);
    } catch (err) {
      const tries = (check.tries ?? 0) + 1;
      ctx.log.error({ err, check }, "notification check failed");
      if (tries < MAX_TRIES) {
        await ctx.redis.zadd(PENDING_KEY, now + 60_000 * tries, JSON.stringify({ ...check, tries }));
      }
    }
  }
  return members.length;
}

export function flapCheckJob(ctx: ModuleContext, deps: NotifierDeps): Job {
  return {
    name: "notifications.flap-check",
    everyMs: 10_000,
    run: async () => void (await runDueChecks(ctx, deps)),
  };
}

export function pruneLocationsJob(ctx: ModuleContext, deps: NotifierDeps): Job {
  return {
    name: "notifications.prune-locations",
    everyMs: 3_600_000,
    run: async () => {
      await deps.repo().pruneLocations(new Date(ctx.now().getTime() - 7 * LOCATION_MAX_AGE_MS));
    },
  };
}

/** Push on level-up (event from rewards); deduplicated per event id. */
export function levelUpConsumer(ctx: ModuleContext, deps: NotifierDeps): Consumer {
  return {
    group: "notifications.level-up",
    types: ["rewards.level_up"],
    async handle(event) {
      const p = event.payload as EventMap["rewards.level_up"];
      const fresh = await ctx.redis.set(`notify:event:${event.id}`, "1", "EX", 86_400, "NX");
      if (!fresh) return;
      const level = LEVELS.find((l) => l.id === p.level);
      try {
        await sendTo(deps, [p.userId], {
          title: "Nowy poziom!",
          body: `Gratulacje! Osiągasz poziom ${level?.name ?? p.level}.`,
          url: "/rewards",
          data: { kind: "level_up", level: p.level },
        });
      } catch (err) {
        await ctx.redis.del(`notify:event:${event.id}`); // allow the retry
        throw err;
      }
    },
  };
}
