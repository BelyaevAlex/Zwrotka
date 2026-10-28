import type { MachineHistory, PointsSummary, Prediction, StoreDetail } from "@bottlemap/contracts";
import { store } from "../lib/fixtures";

export const points: PointsSummary = {
  balance: 1240,
  pending: 10,
  lifetime: 2000,
  level: {
    id: "gold",
    name: "Złoty",
    progress: 0.8,
    next: { id: "platinum", name: "Platynowy", missing: 260 },
  },
  stats: { reports: 128, depositRecoveredPln: 96, containersReturned: 20 },
};

export function storeDetail(status: Parameters<typeof store>[1] = {}): StoreDetail {
  return { ...store({}, status), openingHours: [] };
}

export function history(): MachineHistory {
  const start = Date.parse("2026-10-27T12:00:00Z");
  return {
    machineId: "m1",
    window: "24h",
    totalReports: 12,
    buckets: Array.from({ length: 24 }, (_, i) => ({
      hourStart: new Date(start + i * 3600_000).toISOString(),
      dominantStatus: i % 5 === 0 ? "FULL" : "WORKING",
      reportCount: i % 3,
    })),
  };
}

export function prediction(over: Partial<Prediction> = {}): Prediction {
  return { machineId: "m1", horizonMin: 60, pAvailable: 0.4, pEmptied: 0.7, basis: "profile", ...over };
}
