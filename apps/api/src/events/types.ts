/**
 * Event catalogue. Every event crosses module boundaries through the outbox → Redis Streams.
 * Payloads are JSON (dates as ISO strings). Add new event types here.
 */
export interface EventMap {
  // ingest → catalog
  "catalog.store_upserted": { storeId: string };
  "catalog.store_closed": { storeId: string };
  "catalog.machine_upserted": { machineId: string; storeId: string };
  // ingest → status
  "telemetry.sample": {
    machineId: string;
    at: string;
    fillPct?: number;
    full?: boolean;
    error?: boolean;
    emptied?: boolean;
  };
  // reports → status, rewards
  "report.submitted": { reportId: string; userId: string; machineId: string; kind: string; at: string };
  "report.judged": {
    reportId: string;
    userId: string;
    verdict: "confirmed" | "contradicted" | "inconclusive";
  };
  // status → notifications, public-api, prediction
  "status.changed": {
    machineId: string;
    storeId: string;
    previous: string;
    status: string;
    confidence: number;
    queue: boolean;
    at: string;
  };
  // prediction → public-api
  "prediction.changed": {
    machineId: string;
    horizonMin: number;
    pAvailable: number | null;
    pEmptied: number | null;
  };
  // rewards → notifications
  "rewards.level_up": { userId: string; level: string };
}

export type EventType = keyof EventMap;

export interface EventEnvelope<T extends EventType = EventType> {
  /** Outbox id, globally unique and monotonic; use as idempotency key. */
  id: string;
  type: T;
  payload: EventMap[T];
  createdAt: string;
}

/** Name of the Redis stream all events are published to. */
export const EVENT_STREAM = "events";
