import { describe, expect, it } from "vitest";
import type { StateInterval } from "./models";
import {
  brier,
  buildHazardProfile,
  mergeProfiles,
  predict,
  probabilityWithin,
  shrunkHazard,
} from "./prediction";
import { HOUR, MINUTE, hourOfWeek } from "./time";

// Wednesday 2026-07-15 18:00 Warsaw (CEST, UTC+2) — no DST change within the test windows.
const now = new Date("2026-07-15T16:00:00Z");
const DAY = 24 * HOUR;

/** A machine that fills at 17:00 local and is emptied at 18:30 local, every day for `days` days. */
function dailyTimeline(days: number): StateInterval[] {
  const out: StateInterval[] = [];
  for (let d = days; d >= 1; d--) {
    const dayStart = now.getTime() - d * DAY - 18 * HOUR; // local midnight of that day (approx.)
    const fullAt = new Date(dayStart + 17 * HOUR);
    const emptiedAt = new Date(dayStart + 18.5 * HOUR);
    const prevEnd = out.at(-1)?.to ?? new Date(dayStart);
    out.push({ state: "WORKING", from: prevEnd, to: fullAt });
    out.push({ state: "FULL", from: fullAt, to: emptiedAt });
  }
  out.push({ state: "WORKING", from: out.at(-1)!.to, to: now });
  return out;
}

const none = { rates: new Array(168).fill(0), basis: "insufficient_data" as const };

describe("hazard profile", () => {
  it("counts transitions and exposure in the right hour-of-week buckets", () => {
    const p = buildHazardProfile(dailyTimeline(14), "FULL", "WORKING", now);
    expect(p.totalEvents).toBe(14);
    const emptiedBucket = hourOfWeek(new Date(now.getTime() - DAY + 0.5 * HOUR)); // previous day 18:30 local
    expect(p.events[emptiedBucket]).toBeGreaterThan(0);
  });

  it("falls back to the district prior for a machine with fewer than 5 transitions", () => {
    const machine = buildHazardProfile(dailyTimeline(3), "FULL", "WORKING", now);
    const district = mergeProfiles([buildHazardProfile(dailyTimeline(30), "FULL", "WORKING", now), machine]);
    expect(shrunkHazard(machine, district).basis).toBe("district_prior");
  });

  it("reports insufficient data when neither machine nor district has enough events", () => {
    const machine = buildHazardProfile(dailyTimeline(2), "FULL", "WORKING", now);
    expect(shrunkHazard(machine, machine).basis).toBe("insufficient_data");
  });
});

describe("predict", () => {
  it("gives a probability between 0 and 1 for a FULL machine and a basis", () => {
    const tl = dailyTimeline(21);
    const machine = buildHazardProfile(tl, "FULL", "WORKING", now);
    const emptied = shrunkHazard(machine, machine);
    const p = predict("m1", 60, "FULL", { emptied, filled: none, repaired: none }, now);
    expect(p.basis).toBe("profile");
    expect(p.pEmptied).toBeGreaterThan(0.3); // emptied daily around 18:30, now is 18:00
    expect(p.pEmptied).toBeLessThanOrEqual(1);
    expect(p.pAvailable).toBe(p.pEmptied);
  });

  it("is lower at a time when the machine is never emptied", () => {
    const tl = dailyTimeline(21);
    const emptied = shrunkHazard(buildHazardProfile(tl, "FULL", "WORKING", now), mergeProfiles([]));
    const at18 = probabilityWithin(emptied.rates, now, 60);
    const at6 = probabilityWithin(emptied.rates, new Date(now.getTime() - 12 * HOUR), 60);
    expect(at18).toBeGreaterThan(at6);
  });

  it("returns insufficient_data for UNKNOWN status", () => {
    expect(predict("m1", 60, "UNKNOWN", { emptied: none, filled: none, repaired: none }, now).basis).toBe(
      "insufficient_data",
    );
  });

  it("integrates across hour boundaries", () => {
    const rates = new Array(168).fill(1);
    expect(probabilityWithin(rates, now, 90)).toBeCloseTo(1 - Math.exp(-1.5), 6);
    expect(probabilityWithin(rates, new Date(now.getTime() + 15 * MINUTE), 60)).toBeCloseTo(
      1 - Math.exp(-1),
      6,
    );
  });

  it("brier score", () => {
    expect(brier(0.7, true)).toBeCloseTo(0.09);
    expect(brier(0.7, false)).toBeCloseTo(0.49);
  });
});
