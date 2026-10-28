import type { MachineStatus, StoreSummary } from "@bottlemap/contracts";

export function machineStatus(overrides: Partial<MachineStatus> = {}): MachineStatus {
  return {
    machineId: "m1",
    status: "WORKING",
    confidence: 0.92,
    queue: false,
    sources: ["reports"],
    computedAt: "2026-10-28T12:00:00Z",
    ...overrides,
  };
}

export function store(
  overrides: Partial<StoreSummary> = {},
  status: Partial<MachineStatus> = {},
): StoreSummary {
  return {
    id: "s1",
    name: "Piotrkowska 112",
    address: "ul. Piotrkowska 112, Łódź",
    location: { lat: 51.7592, lng: 19.456 },
    open: true,
    open24h: false,
    openUntil: "23:00",
    distanceM: 140,
    walkMin: 2,
    machines: [{ id: "m1", accepts: ["PET", "CAN"], status: machineStatus(status) }],
    ...overrides,
  };
}
