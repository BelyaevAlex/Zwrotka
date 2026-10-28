import { describe, expect, it } from "vitest";
import { machineStatus } from "./fixtures";
import { confidenceLabel, fillLabel, statusLabel, statusTone } from "./status";

describe("status presentation", () => {
  it("labels and tones every display status", () => {
    expect(statusLabel("WORKING")).toBe("Działa");
    expect(statusLabel("FULL")).toBe("Pełny");
    expect(statusLabel("BROKEN")).toBe("Awaria");
    expect(statusLabel("UNKNOWN")).toBe("brak danych");
    expect(statusTone("BROKEN")).toBe("danger");
    expect(statusTone("UNKNOWN")).toBe("neutral");
  });

  it("formats confidence from 0–1 and 0–100 scales, hidden for UNKNOWN", () => {
    expect(confidenceLabel(0.92, "WORKING")).toBe("92%");
    expect(confidenceLabel(87, "FULL")).toBe("87%");
    expect(confidenceLabel(0.3, "UNKNOWN")).toBeNull();
  });

  it("never invents a fill percentage", () => {
    expect(fillLabel(machineStatus())).toBeNull();
    expect(fillLabel(machineStatus({ fillPct: 81.6 }))).toBe("Zapełnienie 82%");
  });
});
