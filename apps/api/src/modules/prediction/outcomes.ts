import type { MachineStatus, Prediction } from "@bottlemap/contracts";
import { brier } from "@bottlemap/domain";
import type { Redis } from "ioredis";
import type { NewOutcome, OutcomeKind, PredictionRepo, ResolvedOutcome } from "./repo";

/** Predictions are recorded and scored at this horizon (the default the app shows). */
export const TRACKED_HORIZON_MIN = 60;
export const CALIBRATION_BINS = 10;
export const OUTCOME_RETENTION_DAYS = 90;

export const calibrationKey = (month: string) => `prediction:calibration:${month}`;
const monthOf = (d: Date) => d.toISOString().slice(0, 7);
const binOf = (p: number) => Math.min(CALIBRATION_BINS - 1, Math.floor(p * CALIBRATION_BINS));

/** The probability worth scoring for a machine's current status, if any. */
export function trackedOutcome(
  status: MachineStatus["status"],
  prediction: Prediction,
  now: Date,
): NewOutcome | null {
  const base = { machineId: prediction.machineId, predictedAt: now, horizonMin: prediction.horizonMin };
  if (status === "FULL" && prediction.pEmptied !== null)
    return { ...base, kind: "emptied", probability: prediction.pEmptied };
  if (status === "WORKING" && prediction.pAvailable !== null)
    return { ...base, kind: "available", probability: prediction.pAvailable };
  return null;
}

/**
 * Adds resolved outcomes to the month's calibration counters in Redis: per kind the count and
 * Brier sum, plus a 10-bin reliability diagram (mean predicted vs observed frequency).
 */
export async function recordCalibration(redis: Redis, rows: ResolvedOutcome[], now: Date): Promise<void> {
  if (rows.length === 0) return;
  const key = calibrationKey(monthOf(now));
  const m = redis.multi();
  for (const r of rows) {
    const b = binOf(r.probability);
    m.hincrby(key, `${r.kind}:n`, 1)
      .hincrbyfloat(key, `${r.kind}:brier`, brier(r.probability, r.outcome))
      .hincrby(key, `${r.kind}:bin${b}:n`, 1)
      .hincrbyfloat(key, `${r.kind}:bin${b}:p`, r.probability)
      .hincrby(key, `${r.kind}:bin${b}:o`, r.outcome ? 1 : 0);
  }
  m.expire(key, 400 * 24 * 3600);
  await m.exec();
}

export interface CalibrationReport {
  n: number;
  /** Mean Brier score (0 is perfect, 0.25 is a coin flip). */
  brier: number | null;
  bins: { from: number; to: number; n: number; meanPredicted: number; observed: number }[];
}

/** The model's calibration metric for a month, per outcome kind. */
export async function readCalibration(
  redis: Redis,
  now: Date,
): Promise<Record<OutcomeKind, CalibrationReport>> {
  const h = await redis.hgetall(calibrationKey(monthOf(now)));
  const num = (f: string) => Number(h[f] ?? 0);
  const report = (kind: OutcomeKind): CalibrationReport => {
    const n = num(`${kind}:n`);
    const bins = [];
    for (let b = 0; b < CALIBRATION_BINS; b++) {
      const bn = num(`${kind}:bin${b}:n`);
      if (bn === 0) continue;
      bins.push({
        from: b / CALIBRATION_BINS,
        to: (b + 1) / CALIBRATION_BINS,
        n: bn,
        meanPredicted: num(`${kind}:bin${b}:p`) / bn,
        observed: num(`${kind}:bin${b}:o`) / bn,
      });
    }
    return { n, brier: n > 0 ? num(`${kind}:brier`) / n : null, bins };
  };
  return { emptied: report("emptied"), available: report("available") };
}

/** Outcome job (task 10.3): resolves elapsed predictions and updates the calibration metric. */
export async function resolveOutcomes(repo: PredictionRepo, redis: Redis, now: Date): Promise<number> {
  let total = 0;
  for (;;) {
    const rows = await repo.resolveDue(now, 1000);
    await recordCalibration(redis, rows, now);
    total += rows.length;
    if (rows.length < 1000) break;
  }
  await repo.pruneOutcomes(new Date(now.getTime() - OUTCOME_RETENTION_DAYS * 24 * 3600 * 1000));
  return total;
}
