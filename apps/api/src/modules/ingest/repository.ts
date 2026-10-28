import type { Sql } from "../../db";
import { enqueue } from "../../events/outbox";
import type { EventMap } from "../../events/types";

/** SQL owned by ingest: sync cursors (migration 0100) and telemetry publication. */
export interface IngestRepository {
  getCursor(name: string): Promise<Date | null>;
  setCursor(name: string, at: Date): Promise<void>;
  /** Publishes `telemetry.sample` events through the outbox in one transaction. */
  publishTelemetry(samples: EventMap["telemetry.sample"][]): Promise<void>;
}

export function sqlIngestRepository(sql: Sql): IngestRepository {
  return {
    async getCursor(name) {
      const [row] = await sql<{ at: Date }[]>`select at from ingest_sync_state where name = ${name}`;
      return row?.at ?? null;
    },
    async setCursor(name, at) {
      await sql`
        insert into ingest_sync_state (name, at) values (${name}, ${at})
        on conflict (name) do update set at = excluded.at`;
    },
    async publishTelemetry(samples) {
      if (samples.length === 0) return;
      await sql.begin(async (tx) => {
        for (const s of samples) await enqueue(tx, "telemetry.sample", s);
      });
    },
  };
}
