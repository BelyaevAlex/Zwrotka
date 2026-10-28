import {
  HOUR,
  JUDGE,
  MINUTE,
  applyVerdict,
  judgeReport,
  telemetryState,
  type OtherEvidence,
  type ReportKind,
  type TelemetrySample,
  type Verdict,
} from "@bottlemap/domain";
import type { Evidence, ReportsRepo } from "./repo";
import { ZERO_TRUST } from "./submit";

/** Reports are judged this long after submission (design D7). */
export const JUDGE_DELAY_MS = 30 * MINUTE;
/** Raw coordinates are never kept longer than this, even if judging is delayed. */
export const RAW_LOCATION_MAX_AGE_MS = 2 * HOUR;

/** Maps stored evidence to the domain's judging input; telemetry uses the same mapping as fusion. */
export function toOtherEvidence(evidence: Evidence): OtherEvidence[] {
  return [
    ...evidence.reports.map((r) => ({ kind: r.kind, at: r.at, trust: r.trust, source: "report" as const })),
    ...evidence.telemetry.map((s) => ({
      kind: telemetryState(s),
      at: s.at,
      trust: 1,
      source: "telemetry" as const,
    })),
  ];
}

/** Telemetry this fresh at report time overrides the crowd (design P8). */
export const FRESH_TELEMETRY_MS = 10 * MINUTE;

/**
 * True when the latest telemetry sample taken in the 10 minutes before the report contradicts it,
 * e.g. FULL reported while the bin was at 20%. QUEUE never conflicts; BROKEN is not overridden
 * because a fill reading without an error flag does not prove the machine accepts bottles.
 */
export function contradictedByFreshTelemetry(
  report: { kind: ReportKind; at: Date },
  telemetry: TelemetrySample[],
): boolean {
  if (report.kind === "QUEUE" || report.kind === "BROKEN") return false;
  const t = report.at.getTime();
  let latest: TelemetrySample | undefined;
  for (const s of telemetry) {
    const age = t - s.at.getTime();
    if (age < 0 || age >= FRESH_TELEMETRY_MS) continue;
    if (!latest || s.at > latest.at) latest = s;
  }
  return latest !== undefined && telemetryState(latest) !== report.kind;
}

/** Fresh contradicting telemetry wins regardless of other reports; otherwise the domain rule. */
export function judgeWithTelemetry(report: { kind: ReportKind; at: Date }, evidence: Evidence): Verdict {
  if (contradictedByFreshTelemetry(report, evidence.telemetry)) return "contradicted";
  return judgeReport(report, toOtherEvidence(evidence));
}

/**
 * Trust evaluation job (task 8.3): judges each report 30 minutes after submission against
 * other users' reports and telemetry, updates the reporter's Beta trust and emits
 * `report.judged` (consumed by rewards to confirm or reverse pending points).
 */
export async function judgeDueReports(repo: ReportsRepo, now: Date, batch = 200): Promise<number> {
  const due = await repo.dueForJudging(new Date(now.getTime() - JUDGE_DELAY_MS), batch);
  let judged = 0;
  for (const report of due) {
    const from = new Date(report.at.getTime() - JUDGE.windowBeforeMs);
    const to = new Date(report.at.getTime() + JUDGE.windowAfterMs);
    const evidence = await repo.evidenceFor(report, from, to);
    const verdict = judgeWithTelemetry(report, evidence);
    if (await repo.saveVerdict(report, verdict, applyVerdict(ZERO_TRUST, verdict), now)) judged++;
  }
  return judged;
}

/** Location minimisation sweep (task 8.4): raw GPS is dropped once a report is judged. */
export function clearRawLocations(repo: ReportsRepo, now: Date): Promise<number> {
  return repo.clearRawLocations(new Date(now.getTime() - RAW_LOCATION_MAX_AGE_MS));
}
