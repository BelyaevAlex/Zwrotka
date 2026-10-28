import type { DisplayStatus, MachineHistory } from "@bottlemap/contracts";
import { plural } from "./time";

export interface HistoryBar {
  value: number;
  status: DisplayStatus;
}

/** Normalises the 24 hourly buckets for the bar chart (height ∝ report count). */
export function historyBars(history: MachineHistory | undefined): HistoryBar[] {
  if (!history) return [];
  const max = Math.max(1, ...history.buckets.map((b) => b.reportCount));
  return history.buckets.map((b) => ({ value: b.reportCount / max, status: b.dominantStatus }));
}

/** Axis labels: hour of the first bucket, then every 6 h, ending with "teraz". */
export function historyLabels(history: MachineHistory | undefined, timeZone = "Europe/Warsaw"): string[] {
  if (!history || history.buckets.length === 0) return [];
  const fmt = new Intl.DateTimeFormat("pl-PL", {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone,
  });
  const labels: string[] = [];
  for (let i = 0; i < history.buckets.length - 1; i += 6) {
    labels.push(fmt.format(new Date(history.buckets[i]!.hourStart)));
  }
  labels.push("teraz");
  return labels;
}

/** "12 zgłoszeń" */
export function reportCountLabel(n: number): string {
  return `${n} ${plural(n, "zgłoszenie", "zgłoszenia", "zgłoszeń")}`;
}
