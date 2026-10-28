import type { MachineHistory } from "@bottlemap/contracts";
import type { DisplayStatus } from "@bottlemap/domain";
import { HOUR } from "@bottlemap/domain";
import type { HourlyRow } from "./repository";

/** Start of the 24 h window: the hour 23 hours before the current one (current hour included). */
export function historyWindow(now: Date): { from: Date; to: Date } {
  const currentHour = Math.floor(now.getTime() / HOUR) * HOUR;
  return { from: new Date(currentHour - 23 * HOUR), to: new Date(currentHour + HOUR) };
}

function dominant(row: HourlyRow): DisplayStatus | null {
  const counts: [DisplayStatus, number][] = [
    ["BROKEN", row.nBroken],
    ["FULL", row.nFull],
    ["WORKING", row.nWorking],
    ["UNKNOWN", row.nUnknown],
  ];
  const [best, n] = counts.reduce((a, b) => (b[1] > a[1] ? b : a));
  return n > 0 ? best : null;
}

/**
 * 24 hourly buckets for the "Ostatnie 24 h" chart (spec: machine-status). The dominant status is the
 * most frequent status sample in the hour; hours without samples carry the previous status forward.
 */
export function buildHistory(
  machineId: string,
  now: Date,
  hourly: HourlyRow[],
  reportCounts: { bucket: Date; n: number }[],
  statusBefore: DisplayStatus | null,
): MachineHistory {
  const { from } = historyWindow(now);
  const byHour = new Map(hourly.map((r) => [new Date(r.bucket).getTime(), r]));
  const reportsByHour = new Map(reportCounts.map((r) => [new Date(r.bucket).getTime(), Number(r.n)]));
  let carry: DisplayStatus = statusBefore ?? "UNKNOWN";
  let totalReports = 0;
  const buckets = Array.from({ length: 24 }, (_, i) => {
    const t = from.getTime() + i * HOUR;
    const row = byHour.get(t);
    const status = (row && dominant(row)) ?? carry;
    carry = status;
    const reportCount = reportsByHour.get(t) ?? 0;
    totalReports += reportCount;
    return { hourStart: new Date(t).toISOString(), dominantStatus: status, reportCount };
  });
  return { machineId, window: "24h", buckets, totalReports };
}
