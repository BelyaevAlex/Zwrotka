import { HOUR, MINUTE } from "./time";

export const POINTS = {
  report: 10,
  /** Pending points confirm automatically after this time without contradiction. */
  autoConfirmAfterMs: 2 * HOUR,
} as const;

export type LedgerStatus = "pending" | "confirmed" | "reversed";

export interface LedgerEntry {
  delta: number;
  status: LedgerStatus;
}

/** Spendable balance counts confirmed entries; debits (negative deltas) count even while pending. */
export function balance(entries: LedgerEntry[]): { confirmed: number; pending: number } {
  let confirmed = 0;
  let pending = 0;
  for (const e of entries) {
    if (e.status === "confirmed" || (e.status === "pending" && e.delta < 0)) confirmed += e.delta;
    else if (e.status === "pending") pending += e.delta;
  }
  return { confirmed, pending };
}

export const LEVELS = [
  { id: "bronze", name: "Brązowy", min: 0 },
  { id: "silver", name: "Srebrny", min: 500 },
  { id: "gold", name: "Złoty", min: 1000 },
  { id: "platinum", name: "Platynowy", min: 1500 },
] as const;

export type LevelId = (typeof LEVELS)[number]["id"];

/** Level from confirmed lifetime points (earned, not net of redemptions). */
export function levelFor(lifetimePoints: number) {
  let idx = 0;
  for (let i = 0; i < LEVELS.length; i++) if (lifetimePoints >= LEVELS[i]!.min) idx = i;
  const level = LEVELS[idx]!;
  const next = LEVELS[idx + 1];
  return {
    id: level.id,
    name: level.name,
    next: next ? { id: next.id, name: next.name, missing: next.min - lifetimePoints } : null,
    progress: next ? (lifetimePoints - level.min) / (next.min - level.min) : 1,
  };
}

// ---------------------------------------------------------------------------
// Notification debouncing (spec: notifications)
// ---------------------------------------------------------------------------

export const NOTIFY = {
  perMachineCooldownMs: 30 * MINUTE,
  flapWindowMs: 5 * MINUTE,
  minBrokenConfidence: 0.7,
  nearbyRadiusM: 1000,
} as const;

/**
 * Called once a status change has persisted for the flap window. Returns whether to notify.
 * `stillSameStatus` is false when the status changed back during the flap window.
 */
export function shouldNotify(args: {
  now: Date;
  changedAt: Date;
  stillSameStatus: boolean;
  lastSentAt?: Date;
}): boolean {
  if (!args.stillSameStatus) return false;
  if (args.now.getTime() - args.changedAt.getTime() < NOTIFY.flapWindowMs) return false;
  if (args.lastSentAt && args.now.getTime() - args.lastSentAt.getTime() < NOTIFY.perMachineCooldownMs)
    return false;
  return true;
}
