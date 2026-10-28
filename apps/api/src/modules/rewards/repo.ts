/**
 * SQL for the `rewards` module (append-only points ledger, design D8). Business rules live in
 * `ledger.ts`, `redeem.ts` and `ranking.ts` and are unit-tested against an in-memory fake.
 */
import type { LevelId } from "@bottlemap/domain";
import type { Sql, Tx } from "../../db";
import { enqueue } from "../../events/outbox";

export interface PointsTotals {
  /** Spendable: confirmed entries plus pending debits (domain `balance`). */
  confirmed: number;
  pending: number;
  /** Confirmed points earned (credits only), the basis for levels. */
  lifetime: number;
  /** Reports that earned points and were not reversed. */
  reports: number;
}

export interface RewardRow {
  id: string;
  title: string;
  cost: number;
  partner: string;
}

export interface StoredRedemption {
  id: string;
  rewardId: string;
  balanceAfter: number;
  fulfilment: { method: "coupon" | "zappka"; couponCode?: string; reference?: string };
}

/** Operations inside the per-user redemption transaction. */
export interface RedeemTx {
  findRedemption(userId: string, idempotencyKey: string): Promise<StoredRedemption | null>;
  getReward(rewardId: string): Promise<RewardRow | null>;
  totals(userId: string): Promise<PointsTotals>;
  isZappkaLinked(userId: string): Promise<boolean>;
  /** Writes a confirmed debit; returns the ledger entry id. */
  debit(userId: string, amount: number, sourceEventId: string): Promise<string>;
  /** Assigns a free Żabka-issued coupon code, or null when the pool is empty. */
  takeCoupon(rewardId: string): Promise<string | null>;
  insertRedemption(r: {
    userId: string;
    rewardId: string;
    idempotencyKey: string;
    ledgerEntryId: string;
    fulfilment: StoredRedemption["fulfilment"];
    balanceAfter: number;
  }): Promise<string>;
}

export interface RewardsRepo {
  /** Inserts a pending credit; returns false when `sourceEventId` was already recorded. */
  addPending(entry: {
    userId: string;
    delta: number;
    reason: string;
    sourceEventId: string;
    fallbackDistrict: string | null;
  }): Promise<boolean>;
  /** Moves a pending entry to confirmed / reversed; returns its user id if it changed. */
  settle(sourceEventId: string, status: "confirmed" | "reversed"): Promise<string | null>;
  /** Confirms pending credits created at or before `before`; returns affected user ids. */
  autoConfirm(before: Date): Promise<string[]>;
  totals(userId: string): Promise<PointsTotals>;
  /**
   * Raises the stored level if `rank` is higher and enqueues `rewards.level_up` in the same
   * transaction (never for the initial bronze level). Returns true if an event was emitted.
   */
  raiseLevel(userId: string, level: LevelId, rank: number): Promise<boolean>;
  /** Confirmed points per district earned in the given Europe/Warsaw month ("YYYY-MM"). */
  monthlyDistrictPoints(month: string): Promise<{ district: string; points: number }[]>;
  listRewards(): Promise<RewardRow[]>;
  inRedeemTransaction<T>(userId: string, fn: (tx: RedeemTx) => Promise<T>): Promise<T>;
  setZappkaLinked(userId: string): Promise<void>;
}

const totalsQuery = async (sql: Sql | Tx, userId: string): Promise<PointsTotals> => {
  const [row] = await sql<PointsTotals[]>`
    select
      coalesce(sum(delta) filter (where status = 'confirmed' or (status = 'pending' and delta < 0)), 0)::int
        as confirmed,
      coalesce(sum(delta) filter (where status = 'pending' and delta >= 0), 0)::int as pending,
      coalesce(sum(delta) filter (where status = 'confirmed' and delta > 0), 0)::int as lifetime,
      count(*) filter (where reason = 'report' and status <> 'reversed')::int as reports
    from points_ledger where user_id = ${userId}`;
  return row!;
};

function redeemOps(tx: Tx): RedeemTx {
  return {
    async findRedemption(userId, key) {
      const [row] = await tx<StoredRedemption[]>`
        select id, reward_id, coalesce(balance_after, 0) as balance_after, fulfilment from redemptions
        where user_id = ${userId} and idempotency_key = ${key}`;
      return row ?? null;
    },
    async getReward(rewardId) {
      const [row] = await tx<RewardRow[]>`
        select id, title, cost, partner from rewards where id = ${rewardId} and active`;
      return row ?? null;
    },
    totals: (userId) => totalsQuery(tx, userId),
    async isZappkaLinked(userId) {
      const [row] = await tx<
        { zappkaLinked: boolean }[]
      >`select zappka_linked from users where id = ${userId}`;
      return row?.zappkaLinked ?? false;
    },
    async debit(userId, amount, sourceEventId) {
      const [row] = await tx<{ id: string }[]>`
        insert into points_ledger (user_id, delta, reason, source_event_id, status)
        values (${userId}, ${-amount}, 'redemption', ${sourceEventId}, 'confirmed')
        returning id`;
      return row!.id;
    },
    async takeCoupon(rewardId) {
      const [row] = await tx<{ code: string }[]>`
        update reward_coupons set assigned_at = now()
        where code = (
          select code from reward_coupons
          where reward_id = ${rewardId} and assigned_at is null
          limit 1 for update skip locked
        )
        returning code`;
      return row?.code ?? null;
    },
    async insertRedemption(r) {
      const [row] = await tx<{ id: string }[]>`
        insert into redemptions (user_id, reward_id, idempotency_key, ledger_entry_id, fulfilment, balance_after)
        values (${r.userId}, ${r.rewardId}, ${r.idempotencyKey}, ${r.ledgerEntryId},
                ${tx.json(r.fulfilment as never)}, ${r.balanceAfter})
        returning id`;
      return row!.id;
    },
  };
}

export function pgRewardsRepo(sql: Sql): RewardsRepo {
  return {
    async addPending(e) {
      const rows = await sql`
        insert into points_ledger (user_id, delta, reason, source_event_id, status, district)
        values (
          ${e.userId}, ${e.delta}, ${e.reason}, ${e.sourceEventId}, 'pending',
          coalesce((select district from users where id = ${e.userId}), ${e.fallbackDistrict})
        )
        on conflict (source_event_id) do nothing
        returning id`;
      return rows.length > 0;
    },

    async settle(sourceEventId, status) {
      const [row] = await sql<{ userId: string | null }[]>`
        update points_ledger set status = ${status}, updated_at = now()
        where source_event_id = ${sourceEventId} and status = 'pending'
        returning user_id`;
      return row?.userId ?? null;
    },

    async autoConfirm(before) {
      const rows = await sql<{ userId: string }[]>`
        update points_ledger set status = 'confirmed', updated_at = now()
        where status = 'pending' and delta > 0 and created_at <= ${before}
        returning user_id`;
      return [...new Set(rows.map((r) => r.userId).filter(Boolean))];
    },

    totals: (userId) => totalsQuery(sql, userId),

    async raiseLevel(userId, level, rank) {
      return sql.begin(async (tx) => {
        const rows = await tx`
          insert into user_levels (user_id, level, rank) values (${userId}, ${level}, ${rank})
          on conflict (user_id) do update set level = excluded.level, rank = excluded.rank, updated_at = now()
            where user_levels.rank < excluded.rank
          returning user_id`;
        if (rows.length === 0 || rank === 0) return false;
        await enqueue(tx, "rewards.level_up", { userId, level });
        return true;
      }) as Promise<boolean>;
    },

    async monthlyDistrictPoints(month) {
      return sql<{ district: string; points: number }[]>`
        select district, sum(delta)::int as points from points_ledger
        where status = 'confirmed' and reason = 'report' and delta > 0 and district is not null
          and created_at >= (${month} || '-01')::timestamp at time zone 'Europe/Warsaw'
          and created_at < ((${month} || '-01')::timestamp + interval '1 month') at time zone 'Europe/Warsaw'
        group by district`;
    },

    async listRewards() {
      return sql<RewardRow[]>`select id, title, cost, partner from rewards where active order by cost, id`;
    },

    inRedeemTransaction(userId, fn) {
      return sql.begin(async (tx) => {
        await tx`select pg_advisory_xact_lock(hashtext(${"redeem:" + userId}))`;
        return fn(redeemOps(tx));
      }) as Promise<never>;
    },

    async setZappkaLinked(userId) {
      await sql`update users set zappka_linked = true where id = ${userId}`;
    },
  };
}
