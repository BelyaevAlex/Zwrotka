import type { MachineStatus } from "@bottlemap/contracts";
import type { RedistributionPolicy } from "../../services";

/**
 * Source classification of every MachineStatus field (spec: public-api "Data redistribution
 * control", assumption A6).
 * - `zabka_telemetry`: raw values taken from Żabka telemetry.
 * - `derived`: computed by us from Żabka telemetry and/or crowd reports.
 * - `crowd`: from user reports only.
 * - `internal`: identifiers and metadata.
 */
export type FieldSource = "zabka_telemetry" | "derived" | "crowd" | "internal";

export const STATUS_FIELD_SOURCES: Record<keyof MachineStatus, FieldSource> = {
  machineId: "internal",
  status: "derived",
  confidence: "derived",
  queue: "crowd",
  fillPct: "zabka_telemetry",
  confirmedAt: "derived",
  sources: "internal",
  computedAt: "internal",
};

/** Fields that the contract requires; they cannot be switched off. */
const REQUIRED: ReadonlySet<string> = new Set([
  "machineId",
  "status",
  "confidence",
  "queue",
  "sources",
  "computedAt",
]);

/**
 * Parses `REDISTRIBUTION_POLICY` (JSON: field → may be redistributed). Fields not mentioned are
 * allowed unless they carry raw Żabka telemetry, which must be allowed explicitly.
 */
export function parsePolicy(json: string): Record<string, boolean> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    throw new Error("REDISTRIBUTION_POLICY is not valid JSON");
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("REDISTRIBUTION_POLICY must be a JSON object of field → boolean");
  }
  for (const [field, allowed] of Object.entries(parsed)) {
    if (typeof allowed !== "boolean") throw new Error(`REDISTRIBUTION_POLICY.${field} must be a boolean`);
    if (!allowed && REQUIRED.has(field)) {
      throw new Error(`REDISTRIBUTION_POLICY: "${field}" is required by the contract and cannot be hidden`);
    }
  }
  return parsed as Record<string, boolean>;
}

export function createRedistributionPolicy(policyJson: string): RedistributionPolicy & {
  allowed(field: string): boolean;
} {
  const policy = parsePolicy(policyJson);
  const allowed = (field: string): boolean =>
    policy[field] ?? STATUS_FIELD_SOURCES[field as keyof MachineStatus] !== "zabka_telemetry";
  return {
    allowed,
    filterStatus(status, audience) {
      if (audience === "app") return status;
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(status)) if (allowed(k)) out[k] = v;
      return out as MachineStatus;
    },
  };
}
