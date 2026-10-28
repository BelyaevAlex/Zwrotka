import { describe, expect, it } from "vitest";
import { chainFromText } from "./readVoucherPhoto";

describe("chainFromText", () => {
  it("recognises the shop from the receipt text", () => {
    expect(chainFromText("LIDL sp. z o.o.\nBON KAUCYJNY")).toBe("Lidl");
    expect(chainFromText("zwrot kaucji\nbiedronka\n12,50")).toBe("Biedronka");
    expect(chainFromText("Kaufland Polska Markety")).toBe("Kaufland");
  });

  it("does not guess when no known shop is printed", () => {
    expect(chainFromText("BON KAUCYJNY\nKwota 12,50 zl")).toBeNull();
    // "Inna" is the manual choice in the form, never a reading.
    expect(chainFromText("inna sprawa")).toBeNull();
  });
});
