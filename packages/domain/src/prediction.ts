import type { DisplayStatus, MachineState, StateInterval } from "./models";
import { HOUR, HOURS_PER_WEEK, MINUTE, hourOfWeek } from "./time";

/**
 * Hour-of-week hazard profile for one state transition (e.g. FULL → WORKING = emptied).
 * hazard[h] is the expected number of transitions per hour spent in the source state
 * during hour-of-week h.
 */
export interface HazardProfile {
  events: number[];
  exposureHours: number[];
  totalEvents: number;
}

export const PREDICTION = {
  windowWeeks: 8,
  /** EWMA: weight of a week k weeks ago is decay^k. */
  weeklyDecay: 0.75,
  /** Pseudo exposure hours given to the district prior when shrinking. */
  shrinkHours: 2,
  minMachineEvents: 5,
  minDistrictEvents: 5,
} as const;

const emptyProfile = (): HazardProfile => ({
  events: new Array(HOURS_PER_WEEK).fill(0),
  exposureHours: new Array(HOURS_PER_WEEK).fill(0),
  totalEvents: 0,
});

/**
 * Builds a weighted hazard profile for transitions `from → to` out of a state timeline.
 * Intervals must be sorted by time and non-overlapping.
 */
export function buildHazardProfile(
  timeline: StateInterval[],
  from: MachineState,
  to: MachineState,
  now: Date,
): HazardProfile {
  const profile = emptyProfile();
  const windowStart = now.getTime() - PREDICTION.windowWeeks * 7 * 24 * HOUR;
  const weight = (t: number) => PREDICTION.weeklyDecay ** Math.floor((now.getTime() - t) / (7 * 24 * HOUR));

  for (let i = 0; i < timeline.length; i++) {
    const iv = timeline[i]!;
    if (iv.state !== from) continue;
    const start = Math.max(iv.from.getTime(), windowStart);
    const end = Math.min(iv.to.getTime(), now.getTime());
    // Exposure, split across hour-of-week buckets.
    for (let t = start; t < end;) {
      const next = Math.min(end, (Math.floor(t / HOUR) + 1) * HOUR);
      profile.exposureHours[hourOfWeek(new Date(t))]! += ((next - t) / HOUR) * weight(t);
      t = next;
    }
    const following = timeline[i + 1];
    const endsAt = iv.to.getTime();
    if (following?.state === to && endsAt >= windowStart && endsAt <= now.getTime()) {
      profile.events[hourOfWeek(iv.to)]! += weight(endsAt);
      profile.totalEvents += 1;
    }
  }
  return profile;
}

/** Sums machine profiles, e.g. for a district prior. */
export function mergeProfiles(profiles: HazardProfile[]): HazardProfile {
  const out = emptyProfile();
  for (const p of profiles) {
    for (let h = 0; h < HOURS_PER_WEEK; h++) {
      out.events[h]! += p.events[h]!;
      out.exposureHours[h]! += p.exposureHours[h]!;
    }
    out.totalEvents += p.totalEvents;
  }
  return out;
}

export type PredictionBasis = "profile" | "district_prior" | "insufficient_data";

/** Per-bucket hazard rates (events / hour) after empirical-Bayes shrinkage towards the district. */
export function shrunkHazard(
  machine: HazardProfile,
  district: HazardProfile,
): { rates: number[]; basis: PredictionBasis } {
  const districtOk = district.totalEvents >= PREDICTION.minDistrictEvents;
  const machineOk = machine.totalEvents >= PREDICTION.minMachineEvents;
  if (!districtOk && !machineOk)
    return { rates: new Array(HOURS_PER_WEEK).fill(0), basis: "insufficient_data" };

  const districtTotalRate =
    district.events.reduce((a, b) => a + b, 0) /
    Math.max(
      1e-9,
      district.exposureHours.reduce((a, b) => a + b, 0),
    );
  const districtRate = (h: number) =>
    district.exposureHours[h]! > 0 ? district.events[h]! / district.exposureHours[h]! : districtTotalRate;

  const rates = Array.from({ length: HOURS_PER_WEEK }, (_, h) => {
    const prior = districtOk ? districtRate(h) : 0;
    if (!machineOk) return prior;
    const m = PREDICTION.shrinkHours;
    return (machine.events[h]! + m * prior) / (machine.exposureHours[h]! + m);
  });
  return { rates, basis: machineOk ? "profile" : "district_prior" };
}

/** P(at least one transition within horizon) = 1 − exp(−∫ hazard). */
export function probabilityWithin(rates: number[], now: Date, horizonMin: number): number {
  let integral = 0;
  let t = now.getTime();
  const end = t + horizonMin * MINUTE;
  while (t < end) {
    const next = Math.min(end, (Math.floor(t / HOUR) + 1) * HOUR);
    integral += rates[hourOfWeek(new Date(t))]! * ((next - t) / HOUR);
    t = next;
  }
  return 1 - Math.exp(-integral);
}

export interface MachineProfiles {
  /** FULL → WORKING */
  emptied: { rates: number[]; basis: PredictionBasis };
  /** WORKING → FULL */
  filled: { rates: number[]; basis: PredictionBasis };
  /** BROKEN → WORKING */
  repaired: { rates: number[]; basis: PredictionBasis };
}

export interface Prediction {
  machineId: string;
  horizonMin: number;
  pAvailable: number | null;
  pEmptied: number | null;
  basis: PredictionBasis;
}

/** `predict(machineId, horizonMin)` evaluated against cached profiles (spec: refill-prediction). */
export function predict(
  machineId: string,
  horizonMin: number,
  current: DisplayStatus,
  profiles: MachineProfiles,
  now: Date,
): Prediction {
  const base = { machineId, horizonMin };
  switch (current) {
    case "FULL": {
      const { rates, basis } = profiles.emptied;
      if (basis === "insufficient_data") return { ...base, pAvailable: null, pEmptied: null, basis };
      const p = probabilityWithin(rates, now, horizonMin);
      return { ...base, pAvailable: p, pEmptied: p, basis };
    }
    case "WORKING": {
      const { rates, basis } = profiles.filled;
      if (basis === "insufficient_data") return { ...base, pAvailable: null, pEmptied: null, basis };
      return { ...base, pAvailable: 1 - probabilityWithin(rates, now, horizonMin), pEmptied: null, basis };
    }
    case "BROKEN": {
      const { rates, basis } = profiles.repaired;
      if (basis === "insufficient_data") return { ...base, pAvailable: null, pEmptied: null, basis };
      return { ...base, pAvailable: probabilityWithin(rates, now, horizonMin), pEmptied: null, basis };
    }
    default:
      return { ...base, pAvailable: null, pEmptied: null, basis: "insufficient_data" };
  }
}

/** Brier score of a probability against an observed binary outcome (lower is better). */
export const brier = (p: number, outcome: boolean) => (p - (outcome ? 1 : 0)) ** 2;
