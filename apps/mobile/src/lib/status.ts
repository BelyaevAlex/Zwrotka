import type { DisplayStatus, MachineStatus, ReportKind } from "@bottlemap/contracts";

/** Tone names understood by @bottlemap/ui-native (kept as a string union so this module stays RN-free). */
export type StatusTone = "success" | "warning" | "danger" | "neutral" | "info";

export const STATUS_LABEL: Record<DisplayStatus, string> = {
  WORKING: "Działa",
  FULL: "Pełny",
  BROKEN: "Awaria",
  UNKNOWN: "brak danych",
};

export const STATUS_TONE: Record<DisplayStatus, StatusTone> = {
  WORKING: "success",
  FULL: "warning",
  BROKEN: "danger",
  UNKNOWN: "neutral",
};

export function statusLabel(status: DisplayStatus): string {
  return STATUS_LABEL[status];
}

export function statusTone(status: DisplayStatus): StatusTone {
  return STATUS_TONE[status];
}

/** "92% pewności" — confidence is 0–1 (API) or 0–100 (status feed). Hidden for UNKNOWN. */
export function confidenceLabel(confidence: number, status: DisplayStatus): string | null {
  if (status === "UNKNOWN") return null;
  const pct = confidence <= 1 ? Math.round(confidence * 100) : Math.round(confidence);
  return `${Math.min(100, Math.max(0, pct))}%`;
}

/**
 * Fill level text. Only shown when telemetry provided `fillPct` — never invented
 * (spec machine-status: "Fill level from telemetry").
 */
export function fillLabel(status: Pick<MachineStatus, "fillPct">): string | null {
  return typeof status.fillPct === "number" ? `Zapełnienie ${Math.round(status.fillPct)}%` : null;
}

export interface ReportKindOption {
  kind: ReportKind;
  title: string;
  description: string;
  tone: StatusTone;
  icon: "check" | "full" | "alert" | "users";
}

export const REPORT_KINDS: ReportKindOption[] = [
  { kind: "WORKING", title: "Działa", description: "Przyjmuje bez problemu", tone: "success", icon: "check" },
  { kind: "FULL", title: "Pełny", description: "Nie przyjmuje opakowań", tone: "warning", icon: "full" },
  {
    kind: "BROKEN",
    title: "Awaria",
    description: "Nie działa albo błąd ekranu",
    tone: "danger",
    icon: "alert",
  },
  { kind: "QUEUE", title: "Kolejka", description: "Więcej niż 5 osób", tone: "neutral", icon: "users" },
];
