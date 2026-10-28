/** SQL for the `prediction` module; logic lives in `profiles.ts` and `outcomes.ts`. */
import type { DisplayStatus } from "@bottlemap/domain";
import type { Sql } from "../../db";
import { enqueue } from "../../events/outbox";
import type { EventMap } from "../../events/types";

export interface Transition {
  machineId: string;
  at: Date;
  status: DisplayStatus;
}

export type OutcomeKind = "emptied" | "available";

export interface NewOutcome {
  machineId: string;
  predictedAt: Date;
  horizonMin: number;
  kind: OutcomeKind;
  probability: number;
}

export interface ResolvedOutcome {
  kind: OutcomeKind;
  probability: number;
  outcome: boolean;
}

export interface PredictionRepo {
  /**
   * Status changes (`status_events.changed`) since `since`, ordered by machine and time, plus the
   * last change before `since` per machine so the first interval has a known state. Streamed.
   */
  transitions(since: Date): AsyncIterable<Transition>;
  insertOutcomes(rows: NewOutcome[]): Promise<void>;
  /**
   * Resolves predictions whose horizon elapsed by `now` against `status_events`:
   * emptied = a change to WORKING within the horizon; available = WORKING at the horizon.
   * Predictions without observable data are discarded. Returns the resolved rows.
   */
  resolveDue(now: Date, limit: number): Promise<ResolvedOutcome[]>;
  /** Deletes resolved outcomes older than `before`. */
  pruneOutcomes(before: Date): Promise<void>;
  publishChanged(payload: EventMap["prediction.changed"]): Promise<void>;
}

export function pgPredictionRepo(sql: Sql): PredictionRepo {
  return {
    async *transitions(since) {
      const cursor = sql<Transition[]>`
        select machine_id, at, status from (
          select machine_id, at, status from status_events where changed and at >= ${since}
          union all
          (select distinct on (machine_id) machine_id, at, status from status_events
           where changed and at < ${since} and at >= ${since}::timestamptz - interval '30 days'
           order by machine_id, at desc)
        ) t
        order by machine_id, at`.cursor(2000);
      for await (const rows of cursor) yield* rows;
    },

    async insertOutcomes(rows) {
      if (rows.length === 0) return;
      await sql`insert into prediction_outcomes ${sql(
        rows.map((r) => ({
          machine_id: r.machineId,
          predicted_at: r.predictedAt,
          horizon_min: r.horizonMin,
          kind: r.kind,
          probability: r.probability,
        })),
      )}`;
    },

    async resolveDue(now, limit) {
      return sql.begin(async (tx) => {
        const due = tx`
          select id from prediction_outcomes
          where outcome is null and predicted_at + make_interval(mins => horizon_min) <= ${now}
          order by predicted_at
          limit ${limit}
          for update skip locked`;
        const observed = await tx<{ id: string; outcome: boolean | null }[]>`
          select p.id,
            case p.kind
              when 'emptied' then exists (
                select 1 from status_events e
                where e.machine_id = p.machine_id and e.changed and e.status = 'WORKING'
                  and e.at > p.predicted_at and e.at <= p.predicted_at + make_interval(mins => p.horizon_min))
              else (
                select e.status = 'WORKING' from status_events e
                where e.machine_id = p.machine_id
                  and e.at <= p.predicted_at + make_interval(mins => p.horizon_min)
                  and e.at > p.predicted_at - interval '1 day'
                order by e.at desc limit 1)
            end as outcome
          from prediction_outcomes p
          where p.id in (${due})`;
        const known = observed.filter((o) => o.outcome !== null);
        const unknown = observed.filter((o) => o.outcome === null).map((o) => o.id);
        if (unknown.length) await tx`delete from prediction_outcomes where id in ${tx(unknown)}`;
        if (known.length === 0) return [];
        return tx<ResolvedOutcome[]>`
          update prediction_outcomes p set outcome = v.outcome::boolean, resolved_at = ${now}
          from (values ${tx(known.map((o) => [o.id, o.outcome ? "true" : "false"]))}) as v(id, outcome)
          where p.id = v.id::bigint
          returning p.kind, p.probability, p.outcome`;
      }) as Promise<ResolvedOutcome[]>;
    },

    async pruneOutcomes(before) {
      await sql`delete from prediction_outcomes where outcome is not null and resolved_at < ${before}`;
    },

    publishChanged: (payload) => enqueue(sql, "prediction.changed", payload),
  };
}
