import { describe, expect, it } from "vitest";
import {
  firstName,
  formatNumber,
  formatPln,
  formatPoints,
  formatSignedPoints,
  initials,
  nextLevelLabel,
} from "./format";

describe("format", () => {
  it("groups thousands with a non-breaking space", () => {
    expect(formatNumber(1240)).toBe("1 240");
    expect(formatNumber(999)).toBe("999");
    expect(formatNumber(-1000)).toBe("-1 000");
    expect(formatPoints(1500)).toBe("1 500 pkt");
    expect(formatSignedPoints(10)).toBe("+10 pkt");
  });

  it("formats PLN", () => {
    expect(formatPln(96)).toBe("96 zł");
    expect(formatPln(12.5)).toBe("12,50 zł");
  });

  it("describes the next level in the genitive", () => {
    expect(
      nextLevelLabel({
        id: "gold",
        name: "Złoty",
        progress: 0.8,
        next: { id: "platinum", name: "Platynowy", missing: 260 },
      }),
    ).toBe("260 do Platyny");
    expect(nextLevelLabel({ id: "platinum", name: "Platynowy", progress: 1, next: null })).toBeNull();
  });

  it("derives initials and first names", () => {
    expect(initials("Ola Kowalska")).toBe("OK");
    expect(initials("ola")).toBe("O");
    expect(initials(null)).toBe("?");
    expect(firstName("Ola Kowalska")).toBe("Ola");
    expect(firstName("")).toBeNull();
  });
});
