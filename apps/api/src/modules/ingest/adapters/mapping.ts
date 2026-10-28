/** Anti-corruption layer: maps assumed Żabka records into internal models. */
import type { ContainerType, OpeningHours, OpeningInterval } from "@bottlemap/domain";
import type { MachineInput, StoreInput } from "../../catalog/types";
import type { TelemetryInput } from "../models";
import type { ExternalMachine, ExternalStore, ExternalTelemetry, ExternalWeekday } from "./types";

const WEEKDAYS: ExternalWeekday[] = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];

function toMinutes(hhmm: string): number {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!m) throw new Error(`Invalid time "${hhmm}"`);
  return Number(m[1]) * 60 + Number(m[2]);
}

/** Parses "06:00-23:00" (or several separated by ","); a close time at or before open runs past midnight. */
export function parseDayHours(spec: string): OpeningInterval[] {
  if (!spec.trim()) return [];
  return spec.split(",").map((part) => {
    const [from, to] = part.split("-");
    if (from === undefined || to === undefined) throw new Error(`Invalid opening hours "${spec}"`);
    const open = toMinutes(from);
    let close = toMinutes(to);
    if (close <= open) close += 1440;
    return { open, close };
  });
}

export function toOpeningHours(hours: Record<ExternalWeekday, string>): OpeningHours {
  return WEEKDAYS.map((d) => parseDayHours(hours[d] ?? "")) as OpeningHours;
}

export function toStoreInput(s: ExternalStore): StoreInput {
  return {
    externalId: s.storeId,
    name: s.name,
    address: s.street,
    city: s.city,
    district: s.district ?? null,
    location: { lat: s.lat, lng: s.lon },
    openingHours: toOpeningHours(s.openingHours),
    source: "zabka",
    // Every store from the Żabka API belongs to the Żabka chain (change store-chain-branding).
    chain: "Żabka",
  };
}

const TYPE_MAP: Record<ExternalMachine["acceptedTypes"][number], ContainerType> = {
  PET: "PET",
  ALU: "CAN",
  GLASS: "GLASS",
};

export function toMachineInput(m: ExternalMachine): MachineInput {
  const accepts = [...new Set(m.acceptedTypes.map((t) => TYPE_MAP[t]).filter(Boolean))];
  return { externalId: m.machineId, storeExternalId: m.storeId, accepts };
}

export function toTelemetryInput(t: ExternalTelemetry): TelemetryInput {
  return {
    machineExternalId: t.machineId,
    at: new Date(t.timestamp),
    ...(t.fillLevel !== undefined ? { fillPct: Math.max(0, Math.min(100, t.fillLevel)) } : {}),
    ...(t.isFull !== undefined ? { full: t.isFull } : {}),
    ...(t.errorCode !== undefined ? { error: t.errorCode !== null && t.errorCode !== "" } : {}),
    ...(t.emptied ? { emptied: true } : {}),
  };
}
