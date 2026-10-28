import type { Prediction } from "@bottlemap/contracts";
import { describe, expect, it } from "vitest";
import { predictionText } from "./prediction";

const p = (o: Partial<Prediction>): Prediction => ({
  machineId: "m1",
  horizonMin: 60,
  pAvailable: 0.85,
  pEmptied: 0.7,
  basis: "profile",
  ...o,
});

describe("predictionText", () => {
  it("phrases the emptying probability for FULL machines", () => {
    expect(predictionText(p({}), "FULL")).toBe("Prawdopodobnie opróżniony w ciągu godziny (70%)");
  });

  it("uses pAvailable otherwise", () => {
    expect(predictionText(p({ horizonMin: 30 }), "WORKING")).toBe(
      "Prawdopodobnie przyjmie opakowania w ciągu 30 min (85%)",
    );
  });

  it("hides the prediction when data is insufficient or missing", () => {
    expect(predictionText(p({ basis: "insufficient_data" }), "FULL")).toBeNull();
    expect(predictionText(undefined, "FULL")).toBeNull();
    expect(predictionText(p({ pAvailable: null, pEmptied: null }), "FULL")).toBeNull();
  });
});
