import type { MachineInput, StoreInput } from "../catalog/types";

/** Telemetry sample in internal terms, still keyed by the upstream machine id. */
export interface TelemetryInput {
  machineExternalId: string;
  at: Date;
  fillPct?: number;
  full?: boolean;
  error?: boolean;
  emptied?: boolean;
}

/**
 * What the rest of ingest sees of the adapter: internal models only. Built from a `ZabkaPort`
 * by `adapters/index.ts`.
 */
export interface CatalogSource {
  stores(since?: Date): Promise<StoreInput[]>;
  machines(storeExternalId?: string): Promise<MachineInput[]>;
  /** Absent when the adapter has no telemetry (assumption A3). */
  telemetry?(since: Date): Promise<TelemetryInput[]>;
}
