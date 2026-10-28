import type { LatLng, ReportKind } from "./models";
import { distanceM } from "./geo";
import { HOUR, MINUTE } from "./time";

/** Reporter trust as a Beta(α, β) distribution. */
export interface Trust {
  alpha: number;
  beta: number;
}

/** New users start with mean trust 0.4. */
export const NEW_USER_TRUST: Trust = { alpha: 2, beta: 3 };

export const trustMean = (t: Trust) => t.alpha / (t.alpha + t.beta);

export type Verdict = "confirmed" | "contradicted" | "inconclusive";

export function applyVerdict(t: Trust, verdict: Verdict): Trust {
  if (verdict === "confirmed") return { ...t, alpha: t.alpha + 1 };
  if (verdict === "contradicted") return { ...t, beta: t.beta + 1 };
  return t;
}

export const IMPOSSIBLE_TRAVEL_PENALTY = 2;

export function penalise(t: Trust, amount = IMPOSSIBLE_TRAVEL_PENALTY): Trust {
  return { ...t, beta: t.beta + amount };
}

// ---------------------------------------------------------------------------
// Report validation (spec: status-reporting)
// ---------------------------------------------------------------------------

export const REPORT_RULES = {
  maxDistanceM: 75,
  maxAccuracyM: 50,
  cooldownMs: 10 * MINUTE,
  maxPerDay: 20,
  maxSpeedKmh: 150,
  /** Below this distance, apparent speed is GPS noise rather than travel. */
  minTravelCheckM: 1000,
} as const;

export type ReportRejection = "TOO_FAR" | "LOW_ACCURACY" | "COOLDOWN" | "DAILY_LIMIT" | "IMPOSSIBLE_TRAVEL";

export interface ReportValidationInput {
  now: Date;
  storeLocation: LatLng;
  location: LatLng;
  accuracyM: number;
  /** Time of this user's last report for the same machine. */
  lastReportForMachineAt?: Date;
  reportsToday: number;
  previousReport?: { at: Date; location: LatLng };
}

export type ReportValidation = { ok: true; distanceM: number } | { ok: false; code: ReportRejection };

export function validateReport(input: ReportValidationInput): ReportValidation {
  const d = distanceM(input.location, input.storeLocation);
  if (input.accuracyM > REPORT_RULES.maxAccuracyM) return { ok: false, code: "LOW_ACCURACY" };
  if (d > REPORT_RULES.maxDistanceM) return { ok: false, code: "TOO_FAR" };
  if (
    input.lastReportForMachineAt &&
    input.now.getTime() - input.lastReportForMachineAt.getTime() < REPORT_RULES.cooldownMs
  ) {
    return { ok: false, code: "COOLDOWN" };
  }
  if (input.reportsToday >= REPORT_RULES.maxPerDay) return { ok: false, code: "DAILY_LIMIT" };
  if (
    input.previousReport &&
    isImpossibleTravel(input.previousReport, { at: input.now, location: input.location })
  ) {
    return { ok: false, code: "IMPOSSIBLE_TRAVEL" };
  }
  return { ok: true, distanceM: d };
}

export function isImpossibleTravel(
  a: { at: Date; location: LatLng },
  b: { at: Date; location: LatLng },
): boolean {
  const d = distanceM(a.location, b.location);
  if (d < REPORT_RULES.minTravelCheckM) return false;
  const hours = Math.max(Math.abs(b.at.getTime() - a.at.getTime()), 1) / HOUR;
  return d / 1000 / hours > REPORT_RULES.maxSpeedKmh;
}

// ---------------------------------------------------------------------------
// Judging a report 30 minutes later (design D7)
// ---------------------------------------------------------------------------

export const JUDGE = {
  windowBeforeMs: 15 * MINUTE,
  windowAfterMs: 30 * MINUTE,
  confirmAt: 0.6,
  contradictAt: 1.0,
  telemetryWeight: 2,
} as const;

export interface OtherEvidence {
  kind: ReportKind;
  at: Date;
  /** Trust of the other reporter; ignored for telemetry. */
  trust: number;
  source: "report" | "telemetry";
}

/**
 * Compares a report with independent evidence around it. Different machine states conflict;
 * QUEUE never conflicts and can only be confirmed by another QUEUE report.
 */
export function judgeReport(report: { kind: ReportKind; at: Date }, others: OtherEvidence[]): Verdict {
  const from = report.at.getTime() - JUDGE.windowBeforeMs;
  const to = report.at.getTime() + JUDGE.windowAfterMs;
  let support = 0;
  let oppose = 0;
  for (const e of others) {
    const at = e.at.getTime();
    if (at < from || at > to) continue;
    const w = e.source === "telemetry" ? JUDGE.telemetryWeight : e.trust;
    if (e.kind === report.kind) support += w;
    else if (report.kind !== "QUEUE" && e.kind !== "QUEUE") oppose += w;
  }
  if (support >= JUDGE.confirmAt && support > oppose) return "confirmed";
  if (oppose >= JUDGE.contradictAt && oppose > 2 * support) return "contradicted";
  return "inconclusive";
}
