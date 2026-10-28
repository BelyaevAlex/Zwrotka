import { describe, expect, it } from "vitest";
import { filtersParam, mapFilterExpression, matchesFilters, toggleFilter } from "./filters";
import { store } from "./fixtures";
import { indexFeed } from "./statusFeed";

const none = new Map();

describe("filters", () => {
  it("toggles and serialises in a stable order", () => {
    expect(toggleFilter(["can"], "works_now")).toEqual(["can", "works_now"]);
    expect(toggleFilter(["can", "glass"], "can")).toEqual(["glass"]);
    expect(filtersParam(["can", "works_now"])).toBe("works_now,can");
    expect(filtersParam([])).toBeUndefined();
  });

  it("combines filters with AND", () => {
    const s = store();
    expect(matchesFilters(s, [], none)).toBe(true);
    expect(matchesFilters(s, ["works_now", "can"], none)).toBe(true);
    expect(matchesFilters(s, ["works_now", "glass"], none)).toBe(false);
    expect(matchesFilters(s, ["open_24h"], none)).toBe(false);
    expect(matchesFilters(store({ open24h: true }), ["open_24h"], none)).toBe(true);
  });

  it("'Działa teraz' requires an open store and a WORKING machine (feed wins)", () => {
    expect(matchesFilters(store({ open: false }), ["works_now"], none)).toBe(false);
    const feed = indexFeed({ generatedAt: "2026-10-28T12:00:00Z", entries: [["m1", "FULL", 90, 0, null]] });
    expect(matchesFilters(store(), ["works_now"], feed)).toBe(false);
  });

  it("builds a MapLibre filter for tile features", () => {
    expect(mapFilterExpression([], [])).toBeUndefined();
    expect(mapFilterExpression(["can", "works_now"], ["m1"])).toEqual([
      "all",
      ["in", "CAN", ["get", "accepts"]],
      ["in", ["get", "machineId"], ["literal", ["m1"]]],
    ]);
  });
});
