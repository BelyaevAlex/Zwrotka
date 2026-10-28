import type { MachineStatus, StatusFeedEntry } from "@bottlemap/contracts";
import { FUSION, type StatusSnapshot, type TelemetrySample, type WeightedReport } from "@bottlemap/domain";
import type { Redis } from "ioredis";

/** Redis layout of the status read model (design D4). */
export const STATUS_KEYS = {
  /** HASH: json (MachineStatus), entry (compact feed entry), store (store id). */
  status: (machineId: string) => `status:${machineId}`,
  /** SET of machine ids that have a status hash (feed source). */
  index: "status:index",
  /** ZSET machineId → latest evidence (epoch ms); the decay job walks it. */
  active: "status:active",
  /** HASH reportId → evidence JSON for the last 24 h. */
  evidence: (machineId: string) => `status:ev:${machineId}`,
  /** HASH with the latest telemetry sample. */
  telemetry: (machineId: string) => `status:tel:${machineId}`,
  feedCache: "status:feed:cache",
  history: (machineId: string) => `status:history:${machineId}`,
  /** Pub/sub channel carrying MachineStatus JSON for SSE fan-out. */
  live: (machineId: string) => `status:live:${machineId}`,
} as const;

export interface StoredStatus {
  status: MachineStatus;
  storeId: string;
}

const round3 = (n: number) => Math.round(n * 1000) / 1000;

/** Contract DTO from a fusion snapshot. `fillPct` only when telemetry is a capability (spec: no invented %). */
export function toDto(snapshot: StatusSnapshot, withFill: boolean): MachineStatus {
  return {
    machineId: snapshot.machineId,
    status: snapshot.status,
    confidence: round3(Math.min(1, Math.max(0, snapshot.confidence))),
    queue: snapshot.queue,
    ...(withFill && snapshot.fillPct !== undefined ? { fillPct: Math.round(snapshot.fillPct) } : {}),
    ...(snapshot.confirmedAt ? { confirmedAt: snapshot.confirmedAt.toISOString() } : {}),
    sources: snapshot.sources,
    computedAt: snapshot.computedAt.toISOString(),
  };
}

/** Compact feed entry: [machineId, status, confidencePct, queue 0|1, confirmedAtEpochSec | null]. */
export function toFeedEntry(s: MachineStatus): StatusFeedEntry {
  return [
    s.machineId,
    s.status,
    Math.round(s.confidence * 100),
    s.queue ? 1 : 0,
    s.confirmedAt ? Math.floor(Date.parse(s.confirmedAt) / 1000) : null,
  ];
}

interface EvidenceJson {
  kind: WeightedReport["kind"];
  at: string;
  trust: number;
  proximity: number;
}

export class StatusStore {
  constructor(private readonly redis: Redis) {}

  async get(machineId: string): Promise<StoredStatus | null> {
    const [json, storeId] = await this.redis.hmget(STATUS_KEYS.status(machineId), "json", "store");
    return json ? { status: JSON.parse(json) as MachineStatus, storeId: storeId ?? "" } : null;
  }

  async getMany(machineIds: string[]): Promise<Map<string, MachineStatus>> {
    const out = new Map<string, MachineStatus>();
    if (machineIds.length === 0) return out;
    const pipeline = this.redis.pipeline();
    for (const id of machineIds) pipeline.hget(STATUS_KEYS.status(id), "json");
    const results = (await pipeline.exec()) ?? [];
    machineIds.forEach((id, i) => {
      const json = results[i]?.[1] as string | null | undefined;
      if (json) out.set(id, JSON.parse(json) as MachineStatus);
    });
    return out;
  }

  async write(
    status: MachineStatus,
    storeId: string,
    lastEvidenceAt: number | null,
    now: Date,
  ): Promise<void> {
    const pipeline = this.redis.pipeline();
    pipeline.hset(STATUS_KEYS.status(status.machineId), {
      json: JSON.stringify(status),
      entry: JSON.stringify(toFeedEntry(status)),
      store: storeId,
    });
    pipeline.sadd(STATUS_KEYS.index, status.machineId);
    if (lastEvidenceAt !== null && now.getTime() - lastEvidenceAt <= FUSION.maxEvidenceAgeMs) {
      pipeline.zadd(STATUS_KEYS.active, lastEvidenceAt, status.machineId);
    } else {
      pipeline.zrem(STATUS_KEYS.active, status.machineId);
    }
    await pipeline.exec();
  }

  async addReport(machineId: string, reportId: string, report: WeightedReport): Promise<void> {
    const json: EvidenceJson = {
      kind: report.kind,
      at: report.at.toISOString(),
      trust: report.trust,
      proximity: report.proximity,
    };
    await this.redis.hset(STATUS_KEYS.evidence(machineId), reportId, JSON.stringify(json));
  }

  /** Reports from the last 24 h; older ones are pruned. */
  async reports(machineId: string, now: Date): Promise<WeightedReport[]> {
    const raw = await this.redis.hgetall(STATUS_KEYS.evidence(machineId));
    const out: WeightedReport[] = [];
    const stale: string[] = [];
    for (const [id, value] of Object.entries(raw)) {
      const e = JSON.parse(value) as EvidenceJson;
      const at = new Date(e.at);
      if (now.getTime() - at.getTime() > FUSION.maxEvidenceAgeMs) stale.push(id);
      else out.push({ kind: e.kind, at, trust: e.trust, proximity: e.proximity });
    }
    if (stale.length > 0) await this.redis.hdel(STATUS_KEYS.evidence(machineId), ...stale);
    return out;
  }

  /** Stores the sample if it is newer than the current one. Returns false for out-of-order samples. */
  async setTelemetry(sample: TelemetrySample): Promise<boolean> {
    const current = await this.telemetry(sample.machineId);
    if (current && current.at.getTime() >= sample.at.getTime()) return false;
    const key = STATUS_KEYS.telemetry(sample.machineId);
    await this.redis.del(key);
    await this.redis.hset(key, {
      at: sample.at.toISOString(),
      ...(sample.fillPct !== undefined ? { fillPct: String(sample.fillPct) } : {}),
      ...(sample.full !== undefined ? { full: sample.full ? "1" : "0" } : {}),
      ...(sample.error !== undefined ? { error: sample.error ? "1" : "0" } : {}),
      ...(sample.emptied ? { emptied: "1" } : {}),
    });
    return true;
  }

  async telemetry(machineId: string): Promise<TelemetrySample | undefined> {
    const h = await this.redis.hgetall(STATUS_KEYS.telemetry(machineId));
    if (!h.at) return undefined;
    return {
      machineId,
      at: new Date(h.at),
      ...(h.fillPct !== undefined ? { fillPct: Number(h.fillPct) } : {}),
      ...(h.full !== undefined ? { full: h.full === "1" } : {}),
      ...(h.error !== undefined ? { error: h.error === "1" } : {}),
      ...(h.emptied === "1" ? { emptied: true } : {}),
    };
  }

  async activeMachines(): Promise<string[]> {
    return this.redis.zrange(STATUS_KEYS.active, 0, -1);
  }

  /** Compact entries for the given machines, or for all machines with a status. Sorted by id. */
  async feedEntries(machineIds?: string[]): Promise<StatusFeedEntry[]> {
    const ids = (machineIds ?? (await this.redis.smembers(STATUS_KEYS.index))).slice().sort();
    const entries: StatusFeedEntry[] = [];
    for (let i = 0; i < ids.length; i += 1000) {
      const pipeline = this.redis.pipeline();
      for (const id of ids.slice(i, i + 1000)) pipeline.hget(STATUS_KEYS.status(id), "entry");
      for (const [, value] of (await pipeline.exec()) ?? []) {
        if (typeof value === "string") entries.push(JSON.parse(value) as StatusFeedEntry);
      }
    }
    return entries;
  }

  async publish(status: MachineStatus): Promise<void> {
    await this.redis.publish(STATUS_KEYS.live(status.machineId), JSON.stringify(status));
  }
}
