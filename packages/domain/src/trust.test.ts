import { describe, expect, it } from "vitest";
import { NEW_USER_TRUST, applyVerdict, judgeReport, penalise, trustMean, validateReport } from "./trust";
import { MINUTE } from "./time";

const now = new Date("2026-10-28T18:00:00Z");
const store = { lat: 51.7592, lng: 19.4572 }; // Łódź, Piotrkowska
const near = { lat: 51.75935, lng: 19.4572 }; // ~17 m
const base = { now, storeLocation: store, location: near, accuracyM: 20, reportsToday: 0 };

describe("validateReport", () => {
  it("accepts a nearby report with good accuracy", () => {
    const r = validateReport(base);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.distanceM).toBeLessThan(75);
  });

  it("rejects reports more than 75 m away", () => {
    expect(validateReport({ ...base, location: { lat: 51.7628, lng: 19.4572 } })).toEqual({
      ok: false,
      code: "TOO_FAR",
    });
  });

  it("rejects poor GPS accuracy", () => {
    expect(validateReport({ ...base, accuracyM: 80 })).toEqual({ ok: false, code: "LOW_ACCURACY" });
  });

  it("rejects a repeated report within 10 minutes", () => {
    expect(validateReport({ ...base, lastReportForMachineAt: new Date(now.getTime() - 5 * MINUTE) })).toEqual(
      {
        ok: false,
        code: "COOLDOWN",
      },
    );
    expect(
      validateReport({ ...base, lastReportForMachineAt: new Date(now.getTime() - 11 * MINUTE) }).ok,
    ).toBe(true);
  });

  it("enforces the daily limit", () => {
    expect(validateReport({ ...base, reportsToday: 20 })).toEqual({ ok: false, code: "DAILY_LIMIT" });
  });

  it("rejects impossible travel (20 km in 5 minutes)", () => {
    const previousReport = {
      at: new Date(now.getTime() - 5 * MINUTE),
      location: { lat: 51.94, lng: 19.4572 },
    };
    expect(validateReport({ ...base, previousReport })).toEqual({ ok: false, code: "IMPOSSIBLE_TRAVEL" });
  });
});

describe("trust", () => {
  it("new users start with low trust", () => {
    expect(trustMean(NEW_USER_TRUST)).toBeCloseTo(0.4);
  });

  it("confirmed increments alpha, contradicted increments beta", () => {
    expect(applyVerdict(NEW_USER_TRUST, "confirmed")).toEqual({ alpha: 3, beta: 3 });
    expect(applyVerdict(NEW_USER_TRUST, "contradicted")).toEqual({ alpha: 2, beta: 4 });
    expect(applyVerdict(NEW_USER_TRUST, "inconclusive")).toEqual(NEW_USER_TRUST);
    expect(penalise(NEW_USER_TRUST)).toEqual({ alpha: 2, beta: 5 });
  });
});

describe("judgeReport", () => {
  const report = { kind: "FULL" as const, at: now };
  const later = (min: number) => new Date(now.getTime() + min * MINUTE);

  it("confirms a FULL report followed by full telemetry", () => {
    expect(judgeReport(report, [{ kind: "FULL", at: later(10), trust: 0, source: "telemetry" }])).toBe(
      "confirmed",
    );
  });

  it("contradicts a BROKEN report against telemetry and two trusted WORKING reports", () => {
    const verdict = judgeReport({ kind: "BROKEN", at: now }, [
      { kind: "WORKING", at: later(5), trust: 0, source: "telemetry" },
      { kind: "WORKING", at: later(8), trust: 0.8, source: "report" },
      { kind: "WORKING", at: later(12), trust: 0.8, source: "report" },
    ]);
    expect(verdict).toBe("contradicted");
  });

  it("ignores evidence outside the window", () => {
    expect(judgeReport(report, [{ kind: "FULL", at: later(45), trust: 0.9, source: "report" }])).toBe(
      "inconclusive",
    );
  });

  it("QUEUE reports never conflict with machine states", () => {
    expect(
      judgeReport({ kind: "QUEUE", at: now }, [
        { kind: "WORKING", at: later(5), trust: 0, source: "telemetry" },
      ]),
    ).toBe("inconclusive");
  });
});
