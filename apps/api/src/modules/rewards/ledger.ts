import { LEVELS, POINTS, levelFor } from "@bottlemap/domain";
import type { Consumer } from "../../events/consumer";
import type { EventEnvelope } from "../../events/types";
import type { CatalogService } from "../../services";
import type { RewardsRepo } from "./repo";

/** Ledger idempotency key for a report's points: one entry per report, however often redelivered. */
export const reportSourceId = (reportId: string) => `report:${reportId}`;

/** Emits `rewards.level_up` when confirmed lifetime points crossed a level threshold. */
export async function checkLevelUp(repo: RewardsRepo, userId: string): Promise<boolean> {
  const { lifetime } = await repo.totals(userId);
  const level = levelFor(lifetime);
  const rank = LEVELS.findIndex((l) => l.id === level.id);
  return repo.raiseLevel(userId, level.id, rank);
}

/**
 * Ledger writer (task 9.1): `report.submitted` → pending credit; `report.judged` → confirmed
 * or reversed. Inconclusive verdicts stay pending until the 2 h auto-confirm job.
 */
export function ledgerConsumer(repo: RewardsRepo, catalog: () => CatalogService): Consumer {
  return {
    group: "rewards.ledger",
    types: ["report.submitted", "report.judged"],
    async handle(event: EventEnvelope) {
      if (event.type === "report.submitted") {
        const p = (event as EventEnvelope<"report.submitted">).payload;
        const machine = await catalog().getMachine(p.machineId);
        await repo.addPending({
          userId: p.userId,
          delta: POINTS.report,
          reason: "report",
          sourceEventId: reportSourceId(p.reportId),
          fallbackDistrict: machine?.district ?? null,
        });
        return;
      }
      const p = (event as EventEnvelope<"report.judged">).payload;
      if (p.verdict === "inconclusive") return;
      const userId = await repo.settle(
        reportSourceId(p.reportId),
        p.verdict === "confirmed" ? "confirmed" : "reversed",
      );
      if (userId && p.verdict === "confirmed") await checkLevelUp(repo, userId);
    },
  };
}

/** Pending points confirm after 2 h without contradiction (spec: rewards). */
export async function autoConfirmPending(repo: RewardsRepo, now: Date): Promise<number> {
  const users = await repo.autoConfirm(new Date(now.getTime() - POINTS.autoConfirmAfterMs));
  for (const userId of users) await checkLevelUp(repo, userId);
  return users.length;
}
