import { describe, expect, it } from "vitest";
import type { OpeningHours } from "./models";
import { coarsen, distanceM, walkMinutes } from "./geo";
import { balance, levelFor, shouldNotify } from "./rewards";
import { MINUTE, closesAtMinute, hourOfWeek, isOpen24h, isOpenAt } from "./time";

const weekdays = (open: number, close: number): OpeningHours =>
  Array.from({ length: 7 }, () => [{ open, close }]) as OpeningHours;

describe("time", () => {
  it("hourOfWeek uses Europe/Warsaw local time", () => {
    // Monday 2026-10-26 00:30 Warsaw (CET) = Sunday 23:30 UTC
    expect(hourOfWeek(new Date("2026-10-25T23:30:00Z"))).toBe(0);
    // Wednesday 18:00 Warsaw
    expect(hourOfWeek(new Date("2026-10-28T17:00:00Z"))).toBe(2 * 24 + 18);
  });

  it("isOpenAt handles regular and overnight hours", () => {
    const h = weekdays(6 * 60, 23 * 60);
    expect(isOpenAt(h, new Date("2026-10-28T17:00:00Z"))).toBe(true); // 18:00
    expect(isOpenAt(h, new Date("2026-10-28T22:30:00Z"))).toBe(false); // 23:30
    const night = weekdays(18 * 60, 26 * 60); // 18:00–02:00
    expect(isOpenAt(night, new Date("2026-10-29T00:30:00Z"))).toBe(true); // 01:30 next day
  });

  it("isOpen24h and closesAtMinute", () => {
    expect(isOpen24h(weekdays(0, 1440))).toBe(true);
    expect(isOpen24h(weekdays(6 * 60, 23 * 60))).toBe(false);
    expect(closesAtMinute(weekdays(6 * 60, 23 * 60), new Date("2026-10-28T17:00:00Z"))).toBe(23 * 60);
  });
});

describe("geo", () => {
  it("distance and walking time", () => {
    const d = distanceM({ lat: 52.2297, lng: 21.0122 }, { lat: 52.2307, lng: 21.0122 });
    expect(d).toBeGreaterThan(105);
    expect(d).toBeLessThan(118);
    expect(walkMinutes(140)).toBe(2);
  });

  it("coarsens to ~100 m", () => {
    expect(coarsen({ lat: 52.229712, lng: 21.012238 })).toEqual({ lat: 52.23, lng: 21.012 });
  });
});

describe("rewards", () => {
  it("level progress matches the mockup (1240 pkt → Złoty, 260 to Platynowy)", () => {
    const l = levelFor(1240);
    expect(l.name).toBe("Złoty");
    expect(l.next).toEqual({ id: "platinum", name: "Platynowy", missing: 260 });
  });

  it("balance counts confirmed credits and all debits", () => {
    expect(
      balance([
        { delta: 1240, status: "confirmed" },
        { delta: 10, status: "pending" },
        { delta: 10, status: "reversed" },
        { delta: -1000, status: "pending" },
      ]),
    ).toEqual({ confirmed: 240, pending: 10 });
  });
});

describe("shouldNotify", () => {
  const now = new Date("2026-10-28T18:00:00Z");
  const ago = (m: number) => new Date(now.getTime() - m * MINUTE);

  it("suppresses flapping and enforces the 30 min cooldown", () => {
    expect(shouldNotify({ now, changedAt: ago(6), stillSameStatus: false })).toBe(false);
    expect(shouldNotify({ now, changedAt: ago(2), stillSameStatus: true })).toBe(false);
    expect(shouldNotify({ now, changedAt: ago(6), stillSameStatus: true })).toBe(true);
    expect(shouldNotify({ now, changedAt: ago(6), stillSameStatus: true, lastSentAt: ago(20) })).toBe(false);
  });
});
