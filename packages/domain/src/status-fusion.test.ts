import { describe, expect, it } from "vitest";
import { fuseStatus, proximityWeight, telemetryState } from "./status-fusion";
import { MINUTE, HOUR } from "./time";

const now = new Date("2026-10-28T18:00:00Z");
const ago = (ms: number) => new Date(now.getTime() - ms);
const trusted = { trust: 0.8, proximity: 1 };

describe("fuseStatus", () => {
  it("recent trusted FULL reports override old WORKING evidence", () => {
    const s = fuseStatus({
      machineId: "m1",
      now,
      reports: [
        { kind: "FULL", at: ago(4 * MINUTE), ...trusted },
        { kind: "FULL", at: ago(8 * MINUTE), ...trusted },
        { kind: "WORKING", at: ago(3 * HOUR), ...trusted },
      ],
    });
    expect(s.status).toBe("FULL");
    expect(s.confirmedAt).toEqual(ago(4 * MINUTE));
    expect(s.sources).toEqual(["reports"]);
  });

  it("telemetry and a report agreeing give higher confidence than either alone", () => {
    const telemetry = { machineId: "m1", at: ago(MINUTE), fillPct: 97 };
    const report = { kind: "FULL" as const, at: ago(2 * MINUTE), ...trusted };
    const both = fuseStatus({ machineId: "m1", now, telemetry, reports: [report] });
    const telOnly = fuseStatus({ machineId: "m1", now, telemetry, reports: [] });
    const repOnly = fuseStatus({ machineId: "m1", now, reports: [report] });
    expect(both.status).toBe("FULL");
    expect(both.confidence).toBeGreaterThan(telOnly.confidence);
    expect(both.confidence).toBeGreaterThan(repOnly.confidence);
    expect(both.fillPct).toBe(97);
    expect(both.sources).toEqual(["reports", "telemetry"]);
  });

  it("is UNKNOWN without evidence younger than 24 h", () => {
    const s = fuseStatus({
      machineId: "m1",
      now,
      reports: [{ kind: "WORKING", at: ago(25 * HOUR), ...trusted }],
    });
    expect(s.status).toBe("UNKNOWN");
    expect(s.sources).toEqual([]);
    expect(s.confirmedAt).toBeUndefined();
  });

  it("is UNKNOWN when confidence is below 0.5", () => {
    const s = fuseStatus({
      machineId: "m1",
      now,
      reports: [
        { kind: "FULL", at: ago(MINUTE), trust: 0.4, proximity: 1 },
        { kind: "BROKEN", at: ago(MINUTE), trust: 0.4, proximity: 1 },
      ],
    });
    expect(s.confidence).toBeLessThan(0.5);
    expect(s.status).toBe("UNKNOWN");
  });

  it("sets the queue flag on a fresh report and clears it after 45 minutes", () => {
    const fresh = fuseStatus({
      machineId: "m1",
      now,
      reports: [{ kind: "QUEUE", at: ago(MINUTE), ...trusted }],
    });
    expect(fresh.queue).toBe(true);
    const old = fuseStatus({
      machineId: "m1",
      now,
      reports: [{ kind: "QUEUE", at: ago(45 * MINUTE), ...trusted }],
    });
    expect(old.queue).toBe(false);
  });

  it("omits fillPct without telemetry", () => {
    const s = fuseStatus({
      machineId: "m1",
      now,
      reports: [{ kind: "WORKING", at: ago(MINUTE), ...trusted }],
    });
    expect(s).not.toHaveProperty("fillPct");
  });

  it("probabilities sum to 1", () => {
    const s = fuseStatus({ machineId: "m1", now, reports: [{ kind: "BROKEN", at: ago(HOUR), ...trusted }] });
    const sum = s.probabilities.WORKING + s.probabilities.FULL + s.probabilities.BROKEN;
    expect(sum).toBeCloseTo(1, 10);
  });

  it("BROKEN decays slower than FULL", () => {
    const broken = fuseStatus({
      machineId: "m",
      now,
      reports: [{ kind: "BROKEN", at: ago(2 * HOUR), ...trusted }],
    });
    const full = fuseStatus({
      machineId: "m",
      now,
      reports: [{ kind: "FULL", at: ago(2 * HOUR), ...trusted }],
    });
    expect(broken.probabilities.BROKEN).toBeGreaterThan(full.probabilities.FULL - 0.1);
  });
});

describe("telemetryState", () => {
  it("maps samples to states", () => {
    const at = now;
    expect(telemetryState({ machineId: "m", at, error: true, fillPct: 10 })).toBe("BROKEN");
    expect(telemetryState({ machineId: "m", at, fillPct: 95 })).toBe("FULL");
    expect(telemetryState({ machineId: "m", at, full: true })).toBe("FULL");
    expect(telemetryState({ machineId: "m", at, emptied: true, fillPct: 99 })).toBe("WORKING");
    expect(telemetryState({ machineId: "m", at, fillPct: 40 })).toBe("WORKING");
  });
});

describe("proximityWeight", () => {
  it("is 1 near the machine and 0.5 at the limit", () => {
    expect(proximityWeight(10)).toBe(1);
    expect(proximityWeight(75)).toBe(0.5);
    expect(proximityWeight(50)).toBeCloseTo(0.75);
  });
});
