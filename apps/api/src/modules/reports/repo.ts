/**
 * SQL for the `reports` module. Every query lives here so the business logic in `submit.ts`,
 * `judging.ts` and `photos.ts` can be unit-tested against an in-memory fake.
 */
import type { LatLng, ReportKind, TelemetrySample, Trust, Verdict } from "@bottlemap/domain";
import { NEW_USER_TRUST } from "@bottlemap/domain";
import type { Sql, Tx } from "../../db";
import { enqueue } from "../../events/outbox";

export interface ReporterContext {
  trust: Trust;
  /** Latest report by this user for the machine within the cooldown window. */
  lastReportForMachineAt?: Date;
  /** Reports by this user since local (Europe/Warsaw) midnight. */
  reportsToday: number;
  /** The user's most recent report (raw location if still kept, otherwise the coarse one). */
  previousReport?: { at: Date; location: LatLng };
  /** "Anonimowe zgłoszenia" setting at the time of the report. */
  anonymous: boolean;
}

export interface NewReport {
  userId: string;
  machineId: string;
  kind: ReportKind;
  at: Date;
  location: LatLng;
  coarseLocation: LatLng;
  accuracyM: number;
  distanceM: number;
  proximity: number;
  trustAtReport: number;
  anonymous: boolean;
  photoKey?: string;
  comment?: string;
}

/** Operations available inside the per-user submission transaction. */
export interface ReportsTx {
  reporterContext(userId: string, machineId: string, now: Date): Promise<ReporterContext>;
  /** Adds `delta` to the user's Beta parameters. */
  adjustTrust(userId: string, delta: Trust): Promise<void>;
  /** Inserts the report and its `report.submitted` outbox event; returns the report id. */
  insertReport(report: NewReport): Promise<string>;
}

export interface DueReport {
  id: string;
  userId: string | null;
  machineId: string;
  kind: ReportKind;
  at: Date;
}

export interface Evidence {
  reports: { kind: ReportKind; at: Date; trust: number }[];
  telemetry: TelemetrySample[];
}

export interface PendingPhoto {
  reportId: string;
  photoKey: string;
  at: Date;
}

export interface PublicReport {
  id: string;
  kind: ReportKind;
  at: Date;
  /** Null when the reporter enabled anonymous reports (or has no display name). */
  reporterName: string | null;
}

export interface ReportsRepo {
  /** Runs `fn` in one transaction holding a per-user advisory lock (cooldowns cannot race). */
  inUserTransaction<T>(userId: string, fn: (tx: ReportsTx) => Promise<T>): Promise<T>;
  getTrust(userId: string): Promise<Trust | null>;
  /** Unjudged reports submitted at or before `before`, oldest first. */
  dueForJudging(before: Date, limit: number): Promise<DueReport[]>;
  /** Independent evidence (other users' reports, telemetry) for the report's machine in [from, to]. */
  evidenceFor(report: DueReport, from: Date, to: Date): Promise<Evidence>;
  /**
   * Stores the verdict, clears the raw location, adds `trustDelta` to the reporter's trust and
   * enqueues `report.judged` — all in one transaction. Returns false if already judged.
   */
  saveVerdict(report: DueReport, verdict: Verdict, trustDelta: Trust, now: Date): Promise<boolean>;
  /** Clears raw coordinates of reports that were judged or are older than `olderThan`. */
  clearRawLocations(olderThan: Date): Promise<number>;
  pendingPhotos(limit: number): Promise<PendingPhoto[]>;
  setPhotoResult(reportId: string, status: "approved" | "rejected", photoKey: string | null): Promise<void>;
  /** Recent reports for a public view; reporter identity is withheld for anonymous reports. */
  recentPublicReports(machineId: string, limit: number): Promise<PublicReport[]>;
}

const point = (tx: Sql | Tx, p: LatLng) => tx`ST_SetSRID(ST_MakePoint(${p.lng}, ${p.lat}), 4326)::geography`;

function txOps(tx: Tx): ReportsTx {
  return {
    async reporterContext(userId, machineId, now) {
      const [row] = await tx<
        {
          alpha: number | null;
          beta: number | null;
          anonymous: boolean | null;
          lastForMachine: Date | null;
          today: number;
          prevAt: Date | null;
          prevLat: number | null;
          prevLng: number | null;
        }[]
      >`
        select
          t.alpha, t.beta,
          (select anonymous_reports from users where id = ${userId}) as anonymous,
          (select max(at) from reports
             where user_id = ${userId} and machine_id = ${machineId}
               and at > ${now}::timestamptz - interval '1 day') as last_for_machine,
          (select count(*)::int from reports
             where user_id = ${userId}
               and at >= date_trunc('day', ${now}::timestamptz at time zone 'Europe/Warsaw')
                         at time zone 'Europe/Warsaw') as today,
          p.at as prev_at,
          ST_Y(p.loc::geometry) as prev_lat,
          ST_X(p.loc::geometry) as prev_lng
        from (select 1) one
        left join user_trust t on t.user_id = ${userId}
        left join lateral (
          select at, coalesce(location_raw, location_coarse) as loc from reports
          where user_id = ${userId} order by at desc limit 1
        ) p on true`;
      const r = row!;
      return {
        trust: r.alpha !== null && r.beta !== null ? { alpha: r.alpha, beta: r.beta } : NEW_USER_TRUST,
        lastReportForMachineAt: r.lastForMachine ?? undefined,
        reportsToday: r.today,
        previousReport:
          r.prevAt && r.prevLat !== null && r.prevLng !== null
            ? { at: r.prevAt, location: { lat: r.prevLat, lng: r.prevLng } }
            : undefined,
        anonymous: r.anonymous ?? false,
      };
    },

    async adjustTrust(userId, delta) {
      await tx`
        insert into user_trust (user_id, alpha, beta)
        values (${userId}, ${NEW_USER_TRUST.alpha + delta.alpha}, ${NEW_USER_TRUST.beta + delta.beta})
        on conflict (user_id) do update
          set alpha = user_trust.alpha + ${delta.alpha}, beta = user_trust.beta + ${delta.beta}, updated_at = now()`;
    },

    async insertReport(r) {
      const [row] = await tx<{ id: string }[]>`
        insert into reports (
          user_id, machine_id, kind, at, location_raw, location_coarse, accuracy_m, distance_m,
          proximity, trust_at_report, photo_key, photo_status, comment, anonymous
        ) values (
          ${r.userId}, ${r.machineId}, ${r.kind}, ${r.at}, ${point(tx, r.location)},
          ${point(tx, r.coarseLocation)}, ${r.accuracyM}, ${r.distanceM}, ${r.proximity},
          ${r.trustAtReport}, ${r.photoKey ?? null}, ${r.photoKey ? "pending" : null},
          ${r.comment ?? null}, ${r.anonymous}
        ) returning id`;
      const reportId = row!.id;
      await enqueue(tx, "report.submitted", {
        reportId,
        userId: r.userId,
        machineId: r.machineId,
        kind: r.kind,
        at: r.at.toISOString(),
      });
      return reportId;
    },
  };
}

export function pgReportsRepo(sql: Sql): ReportsRepo {
  return {
    inUserTransaction(userId, fn) {
      return sql.begin(async (tx) => {
        await tx`select pg_advisory_xact_lock(hashtext(${"report:" + userId}))`;
        return fn(txOps(tx));
      }) as Promise<never>;
    },

    async getTrust(userId) {
      const [row] = await sql<Trust[]>`select alpha, beta from user_trust where user_id = ${userId}`;
      return row ?? null;
    },

    async dueForJudging(before, limit) {
      return sql<DueReport[]>`
        select id, user_id, machine_id, kind, at from reports
        where verdict is null and at <= ${before}
        order by at
        limit ${limit}`;
    },

    async evidenceFor(report, from, to) {
      const reports = await sql<{ kind: ReportKind; at: Date; trust: number }[]>`
        select r.kind, r.at, coalesce(t.alpha / (t.alpha + t.beta), r.trust_at_report) as trust
        from reports r
        left join user_trust t on t.user_id = r.user_id
        where r.machine_id = ${report.machineId}
          and r.id <> ${report.id}
          and r.user_id is distinct from ${report.userId}
          and r.at between ${from} and ${to}`;
      const samples = await sql<
        {
          at: Date;
          fillPct: number | null;
          fullFlag: boolean | null;
          error: boolean | null;
          emptied: boolean | null;
        }[]
      >`
        select at, fill_pct, full_flag, error, emptied from telemetry_samples
        where machine_id = ${report.machineId} and at between ${from} and ${to}`;
      return {
        reports: [...reports],
        telemetry: samples.map((s) => ({
          machineId: report.machineId,
          at: s.at,
          fillPct: s.fillPct ?? undefined,
          full: s.fullFlag ?? undefined,
          error: s.error ?? undefined,
          emptied: s.emptied ?? undefined,
        })),
      };
    },

    async saveVerdict(report, verdict, trustDelta, now) {
      return sql.begin(async (tx) => {
        const updated = await tx`
          update reports set verdict = ${verdict}, judged_at = ${now}, location_raw = null
          where id = ${report.id} and verdict is null
          returning id`;
        if (updated.length === 0) return false;
        if (report.userId) {
          if (trustDelta.alpha !== 0 || trustDelta.beta !== 0)
            await txOps(tx).adjustTrust(report.userId, trustDelta);
          await enqueue(tx, "report.judged", { reportId: report.id, userId: report.userId, verdict });
        }
        return true;
      }) as Promise<boolean>;
    },

    async clearRawLocations(olderThan) {
      const rows = await sql`
        update reports set location_raw = null
        where location_raw is not null and (verdict is not null or at < ${olderThan})
        returning id`;
      return rows.length;
    },

    async pendingPhotos(limit) {
      return sql<PendingPhoto[]>`
        select id as report_id, photo_key, at from reports
        where photo_status = 'pending' and photo_key is not null
        order by at
        limit ${limit}`;
    },

    async setPhotoResult(reportId, status, photoKey) {
      await sql`update reports set photo_status = ${status}, photo_key = ${photoKey} where id = ${reportId}`;
    },

    async recentPublicReports(machineId, limit) {
      return sql<PublicReport[]>`
        select r.id, r.kind, r.at,
          case when r.anonymous or u.anonymous_reports then null else u.display_name end as reporter_name
        from reports r
        left join users u on u.id = r.user_id
        where r.machine_id = ${machineId}
        order by r.at desc
        limit ${limit}`;
    },
  };
}
