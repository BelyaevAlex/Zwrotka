import type { DisplayStatus, TelemetrySample } from "@bottlemap/domain";
import type { Sql } from "../../db";
import { enqueue } from "../../events/outbox";
import type { EventMap } from "../../events/types";

export interface StatusRow {
  machineId: string;
  at: Date;
  status: DisplayStatus;
  confidence: number;
  queue: boolean;
  changed: boolean;
}

export interface HourlyRow {
  bucket: Date;
  nWorking: number;
  nFull: number;
  nBroken: number;
  nUnknown: number;
}

/** SQL used by the status module (small functions so the logic stays unit-testable). */
export interface StatusRepository {
  /** Appends to `status_events` and, when given, enqueues `status.changed` in the same transaction. */
  recordStatus(row: StatusRow, event: EventMap["status.changed"] | null): Promise<void>;
  insertTelemetry(sample: TelemetrySample): Promise<void>;
  /** Proximity weight stored with the report, if the report row exists. */
  reportProximity(reportId: string): Promise<number | null>;
  /** Rows from the `status_hourly` continuous aggregate in [from, to). */
  hourly(machineId: string, from: Date, to: Date): Promise<HourlyRow[]>;
  /** Reports per hour in [from, to). */
  reportCounts(machineId: string, from: Date, to: Date): Promise<{ bucket: Date; n: number }[]>;
  /** Latest recorded status before `at` (carried into empty hours). */
  statusBefore(machineId: string, at: Date): Promise<DisplayStatus | null>;
  /** Machines of the user's favourite stores. */
  favouriteMachineIds(userId: string): Promise<string[]>;
}

export function sqlStatusRepository(sql: Sql): StatusRepository {
  return {
    async recordStatus(row, event) {
      await sql.begin(async (tx) => {
        await tx`
          insert into status_events (machine_id, at, status, confidence, queue, changed)
          values (${row.machineId}, ${row.at}, ${row.status}, ${row.confidence}, ${row.queue}, ${row.changed})`;
        if (event) await enqueue(tx, "status.changed", event);
      });
    },

    async insertTelemetry(s) {
      await sql`
        insert into telemetry_samples (machine_id, at, fill_pct, full_flag, error, emptied)
        values (${s.machineId}, ${s.at}, ${s.fillPct ?? null}, ${s.full ?? null}, ${s.error ?? null}, ${s.emptied ?? null})`;
    },

    async reportProximity(reportId) {
      const [row] = await sql<{ proximity: number }[]>`select proximity from reports where id = ${reportId}`;
      return row?.proximity ?? null;
    },

    async hourly(machineId, from, to) {
      return sql<HourlyRow[]>`
        select bucket, n_working::int, n_full::int, n_broken::int, n_unknown::int
        from status_hourly
        where machine_id = ${machineId} and bucket >= ${from} and bucket < ${to}
        order by bucket`;
    },

    async reportCounts(machineId, from, to) {
      return sql<{ bucket: Date; n: number }[]>`
        select date_trunc('hour', at) as bucket, count(*)::int as n
        from reports
        where machine_id = ${machineId} and at >= ${from} and at < ${to}
        group by 1 order by 1`;
    },

    async statusBefore(machineId, at) {
      const [row] = await sql<{ status: DisplayStatus }[]>`
        select status from status_events
        where machine_id = ${machineId} and at < ${at} and at > ${at}::timestamptz - interval '7 days'
        order by at desc limit 1`;
      return row?.status ?? null;
    },

    async favouriteMachineIds(userId) {
      const rows = await sql<{ id: string }[]>`
        select m.id from favourites f join machines m on m.store_id = f.store_id and m.active
        where f.user_id = ${userId}`;
      return rows.map((r) => r.id);
    },
  };
}
