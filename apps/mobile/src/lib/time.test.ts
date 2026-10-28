import { describe, expect, it } from "vitest";
import { confirmedLabel, distanceLabel, memberSinceLabel, openingLabel, plural, relativeTime } from "./time";

const now = new Date("2026-10-28T12:00:00Z");

describe("relativeTime", () => {
  it("renders Polish relative times", () => {
    expect(relativeTime("2026-10-28T11:59:30Z", now)).toBe("przed chwilą");
    expect(relativeTime("2026-10-28T11:56:00Z", now)).toBe("4 min temu");
    expect(relativeTime("2026-10-28T09:30:00Z", now)).toBe("2 godz. temu");
    expect(relativeTime("2026-10-27T10:00:00Z", now)).toBe("wczoraj");
    expect(relativeTime("2026-10-23T10:00:00Z", now)).toBe("5 dni temu");
  });

  it("clamps future timestamps and ignores invalid input", () => {
    expect(relativeTime("2026-10-28T12:05:00Z", now)).toBe("przed chwilą");
    expect(relativeTime("nope", now)).toBe("");
  });

  it("builds the confirmation line", () => {
    expect(confirmedLabel("2026-10-28T11:56:00Z", now)).toBe("Potwierdzone 4 min temu");
    expect(confirmedLabel(undefined, now)).toBeNull();
  });
});

describe("misc labels", () => {
  it("picks Polish plural forms", () => {
    expect(plural(1, "a", "b", "c")).toBe("a");
    expect(plural(3, "a", "b", "c")).toBe("b");
    expect(plural(12, "a", "b", "c")).toBe("c");
    expect(plural(22, "a", "b", "c")).toBe("b");
    expect(plural(25, "a", "b", "c")).toBe("c");
  });

  it("describes opening state", () => {
    expect(openingLabel({ open: true, open24h: false, openUntil: "23:00" })).toBe("otwarte do 23:00");
    expect(openingLabel({ open: true, open24h: true })).toBe("całodobowo");
    expect(openingLabel({ open: false, open24h: false, openUntil: null })).toBe("zamknięte");
  });

  it("formats distances and membership", () => {
    expect(distanceLabel(143)).toBe("140 m");
    expect(distanceLabel(1240)).toBe("1,2 km");
    expect(memberSinceLabel("2026-03-14T10:00:00Z")).toBe("od marca 2026");
  });
});
