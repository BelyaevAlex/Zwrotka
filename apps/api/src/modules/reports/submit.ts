import type { MachineStatus, ReportAccepted, ReportRequest } from "@bottlemap/contracts";
import {
  POINTS,
  coarsen,
  penalise,
  proximityWeight,
  trustMean,
  validateReport,
  type ReportRejection,
} from "@bottlemap/domain";
import { ApiError, notFound } from "../../http/errors";
import type { CatalogService, StatusService } from "../../services";
import type { ReportsRepo } from "./repo";

export interface SubmitDeps {
  repo: ReportsRepo;
  catalog: () => CatalogService;
  status: () => StatusService;
  now: () => Date;
}

const REJECTION_TITLES: Record<ReportRejection, string> = {
  TOO_FAR: "You are too far from the store",
  LOW_ACCURACY: "Location accuracy is too low",
  COOLDOWN: "You reported this machine a moment ago",
  DAILY_LIMIT: "Daily report limit reached",
  IMPOSSIBLE_TRAVEL: "Location is inconsistent with your previous report",
};

export const rejection = (code: ReportRejection) => new ApiError(422, code, REJECTION_TITLES[code]);

/** Photo keys issued by `POST /v1/uploads/photo` are scoped to the uploading user. */
export const uploadPrefix = (userId: string) => `uploads/${userId}/`;

/** Status returned when the status module has no snapshot for the machine yet. */
export const unknownStatus = (machineId: string, now: Date): MachineStatus => ({
  machineId,
  status: "UNKNOWN",
  confidence: 0,
  queue: false,
  sources: [],
  computedAt: now.toISOString(),
});

/** Zero Beta parameters: `penalise(ZERO)` / `applyVerdict(ZERO, v)` give additive deltas. */
export const ZERO_TRUST = { alpha: 0, beta: 0 } as const;

/**
 * POST /v1/reports (spec: status-reporting). Validates anti-fraud rules inside a per-user
 * transaction and writes the report together with its `report.submitted` outbox event.
 */
export async function submitReport(
  deps: SubmitDeps,
  userId: string,
  body: ReportRequest,
): Promise<ReportAccepted> {
  const machine = await deps.catalog().getMachine(body.machineId);
  if (!machine) throw notFound("Machine");
  if (body.photoKey && !body.photoKey.startsWith(uploadPrefix(userId))) {
    throw new ApiError(400, "INVALID_PHOTO_KEY", "Photo key was not issued to this user");
  }
  const now = deps.now();

  const outcome = await deps.repo.inUserTransaction(userId, async (tx) => {
    const reporter = await tx.reporterContext(userId, machine.machineId, now);
    const validation = validateReport({
      now,
      storeLocation: machine.storeLocation,
      location: body.location,
      accuracyM: body.accuracyM,
      lastReportForMachineAt: reporter.lastReportForMachineAt,
      reportsToday: reporter.reportsToday,
      previousReport: reporter.previousReport,
    });
    if (!validation.ok) {
      // Spoofed locations cost trust; the penalty must commit even though the report is rejected.
      if (validation.code === "IMPOSSIBLE_TRAVEL") await tx.adjustTrust(userId, penalise(ZERO_TRUST));
      return { ok: false as const, code: validation.code };
    }
    const reportId = await tx.insertReport({
      userId,
      machineId: machine.machineId,
      kind: body.kind,
      at: now,
      location: body.location,
      coarseLocation: coarsen(body.location),
      accuracyM: body.accuracyM,
      distanceM: validation.distanceM,
      proximity: proximityWeight(validation.distanceM),
      trustAtReport: trustMean(reporter.trust),
      anonymous: reporter.anonymous,
      photoKey: body.photoKey,
      comment: body.comment,
    });
    return { ok: true as const, reportId };
  });

  if (!outcome.ok) throw rejection(outcome.code);
  const status = (await deps.status().get(machine.machineId)) ?? unknownStatus(machine.machineId, now);
  return { reportId: outcome.reportId, pendingPoints: POINTS.report, status };
}
