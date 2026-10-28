/** Internal domain models. Nothing here may depend on the shape of the Żabka API. */

export type ContainerType = "PET" | "CAN" | "GLASS";

/** Mutually exclusive machine states. QUEUE is tracked as a separate flag. */
export type MachineState = "WORKING" | "FULL" | "BROKEN";
export const MACHINE_STATES: readonly MachineState[] = ["WORKING", "FULL", "BROKEN"];

export type ReportKind = MachineState | "QUEUE";
export const REPORT_KINDS: readonly ReportKind[] = ["WORKING", "FULL", "BROKEN", "QUEUE"];

export type DisplayStatus = MachineState | "UNKNOWN";

export type EvidenceSource = "telemetry" | "reports";

export interface LatLng {
  lat: number;
  lng: number;
}

/** Opening interval in minutes from local midnight; `close` may exceed 1440 for overnight hours. */
export interface OpeningInterval {
  open: number;
  close: number;
}

/** Index 0 = Monday … 6 = Sunday (Europe/Warsaw local time). */
export type OpeningHours = [
  OpeningInterval[],
  OpeningInterval[],
  OpeningInterval[],
  OpeningInterval[],
  OpeningInterval[],
  OpeningInterval[],
  OpeningInterval[],
];

export interface Store {
  id: string;
  externalId: string;
  name: string;
  address: string;
  city: string;
  district: string | null;
  location: LatLng;
  openingHours: OpeningHours;
  active: boolean;
}

export interface Machine {
  id: string;
  storeId: string;
  externalId: string | null;
  accepts: ContainerType[];
}

export interface TelemetrySample {
  machineId: string;
  at: Date;
  /** 0–100 when the source reports a fill level. */
  fillPct?: number;
  /** True when the source only exposes a full / not-full flag and it is full. */
  full?: boolean;
  error?: boolean;
  /** True when this sample marks the bin being emptied. */
  emptied?: boolean;
}

export interface Report {
  id: string;
  userId: string;
  machineId: string;
  kind: ReportKind;
  at: Date;
  location: LatLng;
  accuracyM: number;
  photoKey?: string;
  comment?: string;
}

export interface StatusSnapshot {
  machineId: string;
  status: DisplayStatus;
  /** Probability of `status` (0–1); for UNKNOWN the best guess that was below threshold. */
  confidence: number;
  probabilities: Record<MachineState, number>;
  queue: boolean;
  queueConfidence: number;
  fillPct?: number;
  /** Time of the latest evidence agreeing with `status`. */
  confirmedAt?: Date;
  sources: EvidenceSource[];
  computedAt: Date;
}

/** One state interval in a machine's history, used for prediction profiles. */
export interface StateInterval {
  state: MachineState;
  from: Date;
  to: Date;
}
