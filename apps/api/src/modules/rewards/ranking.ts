import type { DistrictRanking } from "@bottlemap/contracts";
import { TIME_ZONE } from "@bottlemap/domain";
import type { Redis } from "ioredis";
import type { RewardsRepo } from "./repo";

const monthFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: TIME_ZONE,
  year: "numeric",
  month: "2-digit",
});

/** "YYYY-MM" of `date` in Europe/Warsaw. */
export function warsawMonth(date: Date): string {
  const parts = Object.fromEntries(monthFormatter.formatToParts(date).map((p) => [p.type, p.value]));
  return `${parts.year}-${parts.month}`;
}

export const rankingKey = (month: string) => `ranking:districts:${month}`;
const RANKING_TTL_S = 40 * 24 * 3600;

/**
 * Rebuilds the monthly district ranking ZSET from the ledger (task 9.2). A full rebuild into a
 * temporary key followed by RENAME is idempotent and atomic for readers.
 */
export async function rebuildDistrictRanking(repo: RewardsRepo, redis: Redis, now: Date): Promise<number> {
  const month = warsawMonth(now);
  const rows = await repo.monthlyDistrictPoints(month);
  const key = rankingKey(month);
  if (rows.length === 0) {
    await redis.del(key);
    return 0;
  }
  const tmp = `${key}:building`;
  const members = rows.flatMap((r) => [r.points, r.district] as (string | number)[]);
  await redis
    .multi()
    .del(tmp)
    .zadd(tmp, ...members)
    .rename(tmp, key)
    .expire(key, RANKING_TTL_S)
    .exec();
  return rows.length;
}

/** GET /v1/rankings/districts — served from the ZSET projection, never from the ledger. */
export async function readDistrictRanking(redis: Redis, now: Date, limit: number): Promise<DistrictRanking> {
  const month = warsawMonth(now);
  const flat = await redis.zrevrange(rankingKey(month), 0, limit - 1, "WITHSCORES");
  const items: DistrictRanking["items"] = [];
  for (let i = 0; i < flat.length; i += 2) {
    const points = Math.round(Number(flat[i + 1]));
    items.push({ rank: items.length + 1, district: flat[i]!, points, relative: 0 });
  }
  const top = items[0]?.points ?? 0;
  for (const item of items) item.relative = top > 0 ? Math.max(0, item.points / top) : 0;
  return { month, items };
}
