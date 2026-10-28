import { randomBytes } from "node:crypto";
import type { PointsSummary, Redemption, Reward } from "@bottlemap/contracts";
import { levelFor } from "@bottlemap/domain";
import { ApiError, notFound } from "../../http/errors";
import type { ZappkaService } from "../../services";
import type { RewardsRepo, StoredRedemption } from "./repo";

export interface RedeemDeps {
  repo: RewardsRepo;
  /** Present only when the adapter supports Żappka (assumption A5). */
  zappka: () => ZappkaService | undefined;
  /** Outside production an empty coupon pool falls back to locally generated codes. */
  allowGeneratedCoupons: boolean;
}

/** Ledger idempotency key of a redemption debit. */
export const redemptionSourceId = (userId: string, idempotencyKey: string) =>
  `redeem:${userId}:${idempotencyKey}`;

const toResponse = (r: StoredRedemption): Redemption => ({
  redemptionId: r.id,
  rewardId: r.rewardId,
  balance: r.balanceAfter,
  fulfilment: {
    method: r.fulfilment.method,
    ...(r.fulfilment.couponCode ? { couponCode: r.fulfilment.couponCode } : {}),
  },
});

const generatedCoupon = () => `DEV-${randomBytes(4).toString("hex").toUpperCase()}`;

/**
 * POST /v1/rewards/{rewardId}/redeem (task 9.3). Runs under a per-user lock in one transaction:
 * a retry with the same Idempotency-Key replays the stored result, so the ledger is debited
 * exactly once. Fulfilment happens inside the transaction — if it fails nothing is debited, and
 * Żappka fulfilment is itself idempotent on the same key, so a retry after a lost commit is safe.
 */
export async function redeemReward(
  deps: RedeemDeps,
  userId: string,
  rewardId: string,
  idempotencyKey: string,
): Promise<Redemption> {
  return deps.repo.inRedeemTransaction(userId, async (tx) => {
    const existing = await tx.findRedemption(userId, idempotencyKey);
    if (existing) {
      if (existing.rewardId !== rewardId) {
        throw new ApiError(
          409,
          "IDEMPOTENCY_KEY_REUSED",
          "Idempotency-Key was already used for a different reward",
        );
      }
      return toResponse(existing);
    }

    const reward = await tx.getReward(rewardId);
    if (!reward) throw notFound("Reward");
    const { confirmed } = await tx.totals(userId);
    if (confirmed < reward.cost) {
      throw new ApiError(
        422,
        "INSUFFICIENT_POINTS",
        "Not enough points",
        `Brakuje ${reward.cost - confirmed} pkt`,
      );
    }

    const ledgerEntryId = await tx.debit(userId, reward.cost, redemptionSourceId(userId, idempotencyKey));
    let fulfilment: StoredRedemption["fulfilment"];
    const zappka = deps.zappka();
    if (zappka && (await tx.isZappkaLinked(userId))) {
      const { reference } = await zappka.fulfilReward(userId, rewardId, idempotencyKey);
      fulfilment = { method: "zappka", reference };
    } else {
      const code = (await tx.takeCoupon(rewardId)) ?? (deps.allowGeneratedCoupons ? generatedCoupon() : null);
      if (!code) throw new ApiError(409, "OUT_OF_STOCK", "This reward is temporarily unavailable");
      fulfilment = { method: "coupon", couponCode: code };
    }

    const balanceAfter = confirmed - reward.cost;
    const id = await tx.insertRedemption({
      userId,
      rewardId,
      idempotencyKey,
      ledgerEntryId,
      fulfilment,
      balanceAfter,
    });
    return toResponse({ id, rewardId, balanceAfter, fulfilment });
  });
}

/** GET /v1/me/points (task 9.2): balance, level and statistics projected from the ledger. */
export async function pointsSummary(repo: RewardsRepo, userId: string): Promise<PointsSummary> {
  const totals = await repo.totals(userId);
  const level = levelFor(totals.lifetime);
  return {
    balance: totals.confirmed,
    pending: totals.pending,
    lifetime: totals.lifetime,
    level: {
      id: level.id,
      name: level.name,
      progress: Math.min(1, Math.max(0, level.progress)),
      next: level.next,
    },
    // Deposit value and containers returned need machine telemetry per user; omitted until available.
    stats: { reports: totals.reports },
  };
}

/** GET /v1/rewards: catalog with affordability ("Brakuje 260") for a signed-in user. */
export async function listRewards(
  repo: RewardsRepo,
  userId: string | undefined,
): Promise<{ items: Reward[] }> {
  const [rewards, totals] = await Promise.all([
    repo.listRewards(),
    userId ? repo.totals(userId) : Promise.resolve(null),
  ]);
  return {
    items: rewards.map((r) => {
      const affordable = totals !== null && totals.confirmed >= r.cost;
      return {
        ...r,
        affordable,
        ...(totals !== null && !affordable ? { missing: r.cost - totals.confirmed } : {}),
      };
    }),
  };
}
