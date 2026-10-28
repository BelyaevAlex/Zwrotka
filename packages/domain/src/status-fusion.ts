import type {
  DisplayStatus,
  EvidenceSource,
  MachineState,
  ReportKind,
  StatusSnapshot,
  TelemetrySample,
} from "./models";
import { MACHINE_STATES } from "./models";
import { HOUR, MINUTE } from "./time";

/** Decay time constants (design D6). */
export const TAU_MS: Record<ReportKind, number> = {
  WORKING: 60 * MINUTE,
  FULL: 60 * MINUTE,
  BROKEN: 6 * HOUR,
  QUEUE: 15 * MINUTE,
};
export const TAU_TELEMETRY_MS = 10 * MINUTE;

export const FUSION = {
  /** Pseudo-count of the hour-of-week prior (Dirichlet concentration). */
  priorStrength: 1,
  /** One fresh telemetry sample counts as this many fully trusted reports. */
  telemetryWeight: 2,
  /** A queue implies the machine accepts containers: share of a QUEUE report counted as WORKING. */
  queueImpliesWorking: 0.5,
  fullFillPct: 95,
  /** Below this the snapshot is UNKNOWN. */
  minConfidence: 0.5,
  /** Evidence older than this does not count as "recent". */
  maxEvidenceAgeMs: 24 * HOUR,
  /** Queue flag: score / (score + queueHalfPoint) ≥ 0.5. */
  queueHalfPoint: 0.3,
} as const;

export const DEFAULT_PRIOR: Record<MachineState, number> = { WORKING: 0.8, FULL: 0.15, BROKEN: 0.05 };

export interface WeightedReport {
  kind: ReportKind;
  at: Date;
  /** Reporter trust, mean of their Beta distribution (0–1). */
  trust: number;
  /** 1 at the machine, falling towards 0 at the proximity limit. */
  proximity: number;
}

export interface FusionInput {
  machineId: string;
  now: Date;
  /** Hour-of-week prior probabilities; defaults to DEFAULT_PRIOR. */
  prior?: Record<MachineState, number>;
  /** Latest telemetry sample, if the adapter provides telemetry. */
  telemetry?: TelemetrySample;
  reports: WeightedReport[];
}

/** Which machine state a telemetry sample is evidence for. */
export function telemetryState(sample: TelemetrySample): MachineState {
  if (sample.error) return "BROKEN";
  if (sample.emptied) return "WORKING";
  if (sample.full || (sample.fillPct !== undefined && sample.fillPct >= FUSION.fullFillPct)) return "FULL";
  return "WORKING";
}

const decay = (ageMs: number, tauMs: number) => Math.exp(-Math.max(0, ageMs) / tauMs);

/**
 * Fuses the prior, telemetry and crowdsourced reports into a status snapshot.
 *
 * Each state gets evidence E_s = telemetry + Σ trust · proximity · e^(−Δt/τ_s). Probabilities
 * are the Dirichlet posterior mean (α0 · prior_s + E_s) / (α0 + Σ E), so a single weak report
 * cannot produce high confidence and no evidence falls back to the prior.
 */
export function fuseStatus(input: FusionInput): StatusSnapshot {
  const { now, telemetry } = input;
  const prior = input.prior ?? DEFAULT_PRIOR;
  const t = now.getTime();

  const evidence: Record<MachineState, number> = { WORKING: 0, FULL: 0, BROKEN: 0 };
  const latestAgreeing: Partial<Record<MachineState, number>> = {};
  const sources = new Set<EvidenceSource>();
  let queueScore = 0;

  const note = (state: MachineState, at: number) => {
    if (latestAgreeing[state] === undefined || at > latestAgreeing[state]!) latestAgreeing[state] = at;
  };

  if (telemetry) {
    const at = telemetry.at.getTime();
    const state = telemetryState(telemetry);
    evidence[state] += FUSION.telemetryWeight * decay(t - at, TAU_TELEMETRY_MS);
    if (t - at <= FUSION.maxEvidenceAgeMs) {
      sources.add("telemetry");
      note(state, at);
    }
  }

  for (const r of input.reports) {
    const at = r.at.getTime();
    const age = t - at;
    if (age > FUSION.maxEvidenceAgeMs || age < 0) continue;
    const w = r.trust * r.proximity;
    sources.add("reports");
    if (r.kind === "QUEUE") {
      queueScore += w * decay(age, TAU_MS.QUEUE);
      evidence.WORKING += FUSION.queueImpliesWorking * w * decay(age, TAU_MS.WORKING);
      note("WORKING", at);
    } else {
      evidence[r.kind] += w * decay(age, TAU_MS[r.kind]);
      note(r.kind, at);
    }
  }

  const total = MACHINE_STATES.reduce((s, k) => s + evidence[k], 0);
  const denom = FUSION.priorStrength + total;
  const probabilities = Object.fromEntries(
    MACHINE_STATES.map((k) => [k, (FUSION.priorStrength * prior[k] + evidence[k]) / denom]),
  ) as Record<MachineState, number>;

  const best = MACHINE_STATES.reduce((a, b) => (probabilities[b] > probabilities[a] ? b : a));
  const confidence = probabilities[best];
  const hasRecentEvidence = sources.size > 0;
  const status: DisplayStatus = hasRecentEvidence && confidence >= FUSION.minConfidence ? best : "UNKNOWN";

  const queueConfidence = queueScore / (queueScore + FUSION.queueHalfPoint);
  const confirmedAt =
    status !== "UNKNOWN" && latestAgreeing[best] ? new Date(latestAgreeing[best]!) : undefined;
  const fillPct =
    telemetry?.fillPct !== undefined && t - telemetry.at.getTime() <= FUSION.maxEvidenceAgeMs
      ? telemetry.fillPct
      : undefined;

  return {
    machineId: input.machineId,
    status,
    confidence,
    probabilities,
    queue: queueConfidence >= 0.5,
    queueConfidence,
    ...(fillPct !== undefined ? { fillPct } : {}),
    ...(confirmedAt ? { confirmedAt } : {}),
    sources: [...sources].sort(),
    computedAt: now,
  };
}

/** Proximity weight: 1 within 25 m, linearly down to 0.5 at the 75 m limit. */
export function proximityWeight(distanceM: number, limitM = 75): number {
  if (distanceM <= 25) return 1;
  if (distanceM >= limitM) return 0.5;
  return 1 - (0.5 * (distanceM - 25)) / (limitM - 25);
}
