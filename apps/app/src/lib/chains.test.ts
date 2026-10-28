import { describe, expect, it } from "vitest";
import { chainMark } from "./chains";

describe("chainMark", () => {
  it("styles known chains by key or by raw name", () => {
    expect(chainMark("Lidl sp. z o.o")).toMatchObject({ label: "Lidl", known: true });
    expect(chainMark(null, "zabka")).toMatchObject({ short: "żabka", known: true });
    expect(chainMark("Mój Recyklomat")).toMatchObject({ short: "Recyklomat", known: true });
  });

  it("shows unknown chains by name on a neutral tile", () => {
    const s = chainMark("Sklep Spożywczy u Ani");
    expect(s).toMatchObject({ label: "Sklep Spożywczy u Ani", known: false });
    expect(s.short.length).toBeLessThanOrEqual(10);
  });

  it("falls back to a neutral Butelkomat mark without a chain", () => {
    expect(chainMark(null)).toMatchObject({ label: "Butelkomat", known: false });
  });
});
