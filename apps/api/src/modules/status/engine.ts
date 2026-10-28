import type { MachineStatus } from "@bottlemap/contracts";
import {
  fuseStatus,
  NEW_USER_TRUST,
  REPORT_KINDS,
  trustMean,
  type ReportKind,
  type TelemetrySample,
} from "@bottlemap/domain";
import type { ModuleContext } from "../../context";
import type { EventMap } from "../../events/types";
import type { StatusRepository } from "./repository";
import { toDto, type StatusStore } from "./store";

export interface RecomputeResult {
  status: MachineStatus;
  changed: boolean;
}

/** Fields that matter to live viewers (computedAt alone does not warrant a push). */
const visible = (s: MachineStatus) => JSON.stringify({ ...s, computedAt: undefined });

/**
 * Status fusion pipeline (task 7.1/7.2): gathers evidence from Redis, runs the pure domain
 * `fuseStatus`, persists the result and announces changes.
 */
export class StatusEngine {
  constructor(
    private readonly ctx: ModuleContext,
    private readonly store: StatusStore,
    private readonly repo: StatusRepository,
  ) {}

  async recompute(machineId: string, now: Date = this.ctx.now()): Promise<RecomputeResult> {
    const withTelemetry = this.ctx.capabilities.telemetry;
    const [prev, reports, telemetry] = await Promise.all([
      this.store.get(machineId),
      this.store.reports(machineId, now),
      withTelemetry ? this.store.telemetry(machineId) : Promise.resolve(undefined),
    ]);
    const snapshot = fuseStatus({ machineId, now, reports, telemetry });
    const status = toDto(snapshot, withTelemetry);

    const previous = prev?.status.status ?? "UNKNOWN";
    const changed = previous !== status.status || (prev?.status.queue ?? false) !== status.queue;
    const storeId =
      prev?.storeId || (await this.ctx.services.catalog?.getMachine(machineId))?.storeId || "unknown";

    const at = status.computedAt;
    await this.repo.recordStatus(
      {
        machineId,
        at: now,
        status: status.status,
        confidence: status.confidence,
        queue: status.queue,
        changed,
      },
      changed
        ? {
            machineId,
            storeId,
            previous,
            status: status.status,
            confidence: status.confidence,
            queue: status.queue,
            at,
          }
        : null,
    );

    const evidenceTimes = [
      ...reports.map((r) => r.at.getTime()),
      ...(telemetry ? [telemetry.at.getTime()] : []),
    ];
    const lastEvidenceAt = evidenceTimes.length > 0 ? Math.max(...evidenceTimes) : null;
    await this.store.write(status, storeId, lastEvidenceAt, now);
    if (!prev || visible(prev.status) !== visible(status)) await this.store.publish(status);
    return { status, changed };
  }

  async onTelemetry(payload: EventMap["telemetry.sample"]): Promise<void> {
    // Capability off (A3 false): telemetry weight is zero, samples are ignored.
    if (!this.ctx.capabilities.telemetry) return;
    const sample: TelemetrySample = {
      machineId: payload.machineId,
      at: new Date(payload.at),
      ...(payload.fillPct !== undefined ? { fillPct: payload.fillPct } : {}),
      ...(payload.full !== undefined ? { full: payload.full } : {}),
      ...(payload.error !== undefined ? { error: payload.error } : {}),
      ...(payload.emptied ? { emptied: true } : {}),
    };
    await this.repo.insertTelemetry(sample);
    if (await this.store.setTelemetry(sample)) await this.recompute(payload.machineId);
  }

  async onReport(payload: EventMap["report.submitted"]): Promise<void> {
    if (!REPORT_KINDS.includes(payload.kind as ReportKind)) return;
    const trust = this.ctx.services.trust
      ? await this.ctx.services.trust.trustOf(payload.userId)
      : trustMean(NEW_USER_TRUST);
    const proximity = (await this.repo.reportProximity(payload.reportId)) ?? 1;
    await this.store.addReport(payload.machineId, payload.reportId, {
      kind: payload.kind as ReportKind,
      at: new Date(payload.at),
      trust,
      proximity,
    });
    await this.recompute(payload.machineId);
  }

  /** Recomputes every machine with evidence from the last 24 h so old evidence fades (task 7.2). */
  async decayAll(concurrency = 20): Promise<number> {
    const ids = await this.store.activeMachines();
    const now = this.ctx.now();
    for (let i = 0; i < ids.length; i += concurrency) {
      await Promise.all(ids.slice(i, i + concurrency).map((id) => this.recompute(id, now)));
    }
    return ids.length;
  }
}
