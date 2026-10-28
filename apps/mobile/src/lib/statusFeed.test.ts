import type { StatusFeed } from "@bottlemap/contracts";
import { describe, expect, it } from "vitest";
import { store } from "./fixtures";
import { indexFeed, statusColorExpression, storeStatus, workingMachineIds } from "./statusFeed";

const feed: StatusFeed = {
  generatedAt: "2026-10-28T12:00:00Z",
  entries: [
    ["m1", "FULL", 81, 1, 1_761_652_800],
    ["m2", "WORKING", 92, 0, null],
    ["m3", "WORKING", 70, 0, null],
  ],
};
const colors = { WORKING: "green", FULL: "amber", BROKEN: "red", UNKNOWN: "grey" };

describe("status feed", () => {
  it("indexes compact entries", () => {
    const idx = indexFeed(feed);
    expect(idx.get("m1")).toEqual({
      status: "FULL",
      confidencePct: 81,
      queue: true,
      confirmedAt: new Date(1_761_652_800_000).toISOString(),
    });
    expect(idx.get("m2")?.confirmedAt).toBeUndefined();
    expect(indexFeed(undefined).size).toBe(0);
  });

  it("prefers the polled feed over the list status", () => {
    const idx = indexFeed(feed);
    expect(storeStatus(store(), idx)).toMatchObject({ status: "FULL", confidencePct: 81, queue: true });
    expect(storeStatus(store({}, { machineId: "mX" }), new Map())).toMatchObject({
      status: "WORKING",
      confidencePct: 92,
    });
    expect(storeStatus(store({ machines: [] }), idx).status).toBe("UNKNOWN");
  });

  it("builds a match expression grouped by status", () => {
    const expr = statusColorExpression(indexFeed(feed), colors);
    expect(expr).toEqual(["match", ["get", "machineId"], ["m2", "m3"], "green", ["m1"], "amber", "grey"]);
    expect(statusColorExpression(new Map(), colors)).toBe("grey");
    expect(workingMachineIds(indexFeed(feed))).toEqual(["m2", "m3"]);
  });
});
