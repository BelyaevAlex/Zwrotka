/**
 * Żabka-facing types (design D5). These describe what we *assume* the Żabka API returns
 * (assumptions A1–A7, see ../README.md). They are private to the ingest module: ESLint forbids
 * importing anything under `ingest/adapters/` from other modules.
 */
import type { Capabilities } from "../../../context";

export type ExternalWeekday = "mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun";

/** A1: store record. Opening hours as "HH:MM-HH:MM" per weekday ("" = closed, "00:00-24:00" = 24 h). */
export interface ExternalStore {
  storeId: string;
  name: string;
  street: string;
  city: string;
  district?: string | null;
  lat: number;
  lon: number;
  openingHours: Record<ExternalWeekday, string>;
  /** ISO timestamp of the last upstream change; enables delta sync. */
  updatedAt?: string;
}

/** A2: return machine in a store with the container types it accepts. */
export interface ExternalMachine {
  machineId: string;
  storeId: string;
  acceptedTypes: ("PET" | "ALU" | "GLASS")[];
}

/** A3: telemetry sample. `fillLevel` 0–100, or only `isFull` when the device has no level sensor. */
export interface ExternalTelemetry {
  machineId: string;
  timestamp: string;
  fillLevel?: number;
  isFull?: boolean;
  errorCode?: string | null;
  emptied?: boolean;
}

/** A5: Żappka account linking and żappsy crediting. */
export interface ZappkaPort {
  linkAccount(userRef: string, authorizationCode: string): Promise<void>;
  /** Must be idempotent on `idempotencyKey`. */
  creditReward(userRef: string, rewardId: string, idempotencyKey: string): Promise<{ reference: string }>;
}

/** A7: breakdown reports fed back to Żabka. */
export interface ExternalBreakdown {
  storeId: string;
  machineId: string;
  status: string;
  confidence: number;
  at: string;
}

/**
 * The only way the system talks to Żabka. Optional members are capabilities that are detected
 * at startup (`detectCapabilities`); dependent features degrade when they are missing.
 */
export interface ZabkaPort {
  readonly name: string;
  listStores(since?: Date): AsyncIterable<ExternalStore>; // A1
  listMachines(storeId?: string): AsyncIterable<ExternalMachine>; // A2
  telemetry?(since: Date): AsyncIterable<ExternalTelemetry>; // A3 (optional)
  zappka?: ZappkaPort; // A5 (optional)
  reportBreakdown?(report: ExternalBreakdown): Promise<void>; // A7 (optional)
  /** True when the upstream can push changes to us (A4 fallback). */
  readonly webhooks?: boolean;
}

export function detectCapabilities(port: ZabkaPort): Capabilities {
  return {
    telemetry: typeof port.telemetry === "function",
    zappka: port.zappka !== undefined,
    webhooks: port.webhooks === true,
  };
}

export async function collect<T>(iterable: AsyncIterable<T>): Promise<T[]> {
  const out: T[] = [];
  for await (const item of iterable) out.push(item);
  return out;
}
