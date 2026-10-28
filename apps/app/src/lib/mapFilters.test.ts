import { beforeEach, describe, expect, it } from "vitest";
import { mapFilterExpression } from "./filters";
import { store } from "./fixtures";
import {
  EMPTY_MAP_FILTERS,
  activeFilterCount,
  applyMapFilters,
  getMapFilters,
  matchesMapFilters,
  nearbyCounts,
  nearestWorking,
  resetMapFiltersForTests,
  setMapFilters,
  toggleChain,
  togglePackaging,
} from "./mapFilters";
import { indexFeed } from "./statusFeed";

const none = new Map();

describe("map filters", () => {
  beforeEach(() => {
    localStorage.clear();
    resetMapFiltersForTests();
  });

  it("starts from the stored default filter and is shared through the store", () => {
    expect(getMapFilters().keys).toEqual(["works_now"]);
    setMapFilters((s) => togglePackaging(s, "CAN"));
    expect(getMapFilters().keys).toEqual(["works_now", "can"]);
    expect(activeFilterCount(getMapFilters())).toBe(2);
  });

  it("filters by chain (normalised), PET, open now and queue", () => {
    const lidl = store({ id: "a", chain: "Lidl" });
    const bare = store({ id: "b", chain: null });
    const hidden = toggleChain(EMPTY_MAP_FILTERS, "Lidl");
    expect(applyMapFilters([lidl, bare], hidden, none).map((s) => s.id)).toEqual(["b"]);
    expect(
      matchesMapFilters(
        store({ machines: [{ ...store().machines[0]!, accepts: ["CAN"] }] }),
        { ...EMPTY_MAP_FILTERS, pet: true },
        none,
      ),
    ).toBe(false);
    expect(matchesMapFilters(store({ open: false }), { ...EMPTY_MAP_FILTERS, openNow: true }, none)).toBe(
      false,
    );
    const queued = indexFeed({
      generatedAt: "2026-10-28T12:00:00Z",
      entries: [["m1", "WORKING", 90, 1, null]],
    });
    expect(matchesMapFilters(store(), { ...EMPTY_MAP_FILTERS, noQueue: true }, queued)).toBe(false);
  });

  it("counts machines, chains and working machines; finds the nearest working store", () => {
    const full = store({ id: "f", chain: "Dino", distanceM: 50 }, { status: "FULL" });
    const ok = store({ id: "o", chain: "Lidl", distanceM: 300 });
    expect(nearbyCounts([full, ok], none)).toEqual({ machines: 2, chains: 2, working: 1 });
    expect(nearestWorking([full, ok], none, "x")?.id).toBe("o");
    expect(nearestWorking([full, ok], none, "o")).toBeUndefined();
  });

  it("expresses PET, queue, chains and hidden stores on the map", () => {
    expect(
      mapFilterExpression([], [], { pet: true, hiddenChains: ["Lidl"], hiddenStoreIds: ["s9"] }),
    ).toEqual([
      "all",
      ["in", "PET", ["get", "accepts"]],
      ["!", ["in", ["coalesce", ["get", "chain"], ""], ["literal", ["Lidl"]]]],
      ["!", ["in", ["to-string", ["get", "storeId"]], ["literal", ["s9"]]]],
    ]);
  });
});
