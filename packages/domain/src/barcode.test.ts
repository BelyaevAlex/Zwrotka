import { describe, expect, it } from "vitest";
import {
  barcodeSvg,
  code128Bits,
  ean13Bits,
  ean8Bits,
  eanCheckDigit,
  encodeBarcode,
  guessSymbology,
  hasValidEanCheckDigit,
  itfBits,
} from "./barcode";

/** Element widths of every Code 128 pattern, recovered from a bit string. */
function elements(bits: string): number[] {
  const widths: number[] = [];
  for (let i = 0; i < bits.length;) {
    let run = 1;
    while (bits[i + run] === bits[i]) run++;
    widths.push(run);
    i += run;
  }
  return widths;
}

describe("Code 128", () => {
  it("keeps the pattern table's invariants (11 modules, even bar count)", () => {
    // Every data character of Code 128 is 11 modules wide with an even number of bar modules;
    // the stop pattern is 13. A transcription slip in the table breaks one of the two.
    // Set B reaches values 0–94 (ASCII 32–126) and set C the remaining data values 0–99.
    const codes = [
      ...Array.from({ length: 95 }, (_, v) => String.fromCharCode(32 + v)),
      ...Array.from({ length: 100 }, (_, v) => String(v).padStart(2, "0")),
    ];
    for (const code of codes) {
      const bits = code128Bits(code);
      expect(bits, code).not.toBeNull();
      // start + character + checksum + stop
      expect(bits!.length, code).toBe(11 * 3 + 13);
      const widths = elements(bits!);
      expect(widths).toHaveLength(6 * 3 + 7);
      for (let group = 0; group < 3; group++) {
        const [b1, s1, b2, s2, b3, s3] = widths.slice(group * 6, group * 6 + 6);
        expect(b1! + s1! + b2! + s2! + b3! + s3!, code).toBe(11);
        expect((b1! + b2! + b3!) % 2, code).toBe(0);
      }
    }
  });

  it("starts with the start code and ends with the stop pattern", () => {
    const bits = code128Bits("12345670")!;
    // Start C is 211232, stop is 2331112.
    expect(elements(bits).slice(0, 6)).toEqual([2, 1, 1, 2, 3, 2]);
    expect(elements(bits).slice(-7)).toEqual([2, 3, 3, 1, 1, 1, 2]);
    expect(bits.startsWith("11")).toBe(true);
    expect(bits.endsWith("11")).toBe(true);
  });

  it("uses set C for digit runs and set B for the rest", () => {
    // Set C encodes two digits per character, so a run of digits is half as wide as text.
    expect(code128Bits("12345678")!.length).toBeLessThan(code128Bits("ABCDEFGH")!.length);
    // A numeric code starts in set C (211232) and switches to set B for the odd last digit:
    // start + 4 pairs + CODE B + 1 character + checksum + stop.
    expect(elements(code128Bits("123456789")!).slice(0, 6)).toEqual([2, 1, 1, 2, 3, 2]);
    expect(elements(code128Bits("123456789")!)).toHaveLength(6 * 8 + 7);
    // Text starts in set B (211214).
    expect(elements(code128Bits("BON12")!).slice(0, 6)).toEqual([2, 1, 1, 2, 1, 4]);
  });

  it("encodes a GS1 code with FNC1, so a scanner reports it as GS1 again", () => {
    // 12,50 zł (AI 3902) and an expiry date (AI 17), separated by a group separator.
    const bits = code128Bits("]C139021250\u001d17261231")!;
    // Start C (211232) then FNC1 (411131) is what makes the symbol a GS1-128.
    expect(elements(bits).slice(0, 12)).toEqual([2, 1, 1, 2, 3, 2, 4, 1, 1, 1, 3, 1]);
    // start + FNC1 + 4 pairs + FNC1 + 4 pairs + checksum + stop
    expect(elements(bits)).toHaveLength(6 * 12 + 7);
    // The separator is encoded as FNC1 again, not as an unprintable character.
    expect(elements(bits).slice(36, 42)).toEqual([4, 1, 1, 1, 3, 1]);
  });

  it("rejects characters it cannot encode", () => {
    expect(code128Bits("")).toBeNull();
    expect(code128Bits("żabka")).toBeNull();
  });
});

describe("Interleaved 2 of 5", () => {
  it("encodes digit pairs between the start and stop patterns", () => {
    const bits = itfBits("1234")!;
    expect(elements(bits).slice(0, 4)).toEqual([1, 1, 1, 1]);
    expect(elements(bits).slice(-3)).toEqual([3, 1, 1]);
    // 2 digits per 5 element pairs: 4 start + 2 * 10 elements + 3 stop.
    expect(elements(bits)).toHaveLength(4 + 20 + 3);
    // Every digit contributes exactly two wide elements.
    const middle = elements(bits).slice(4, -3);
    expect(middle.filter((w) => w === 3)).toHaveLength(8);
  });

  it("needs an even number of digits", () => {
    expect(itfBits("12345")).toBeNull();
    expect(itfBits("12a4")).toBeNull();
    expect(itfBits("")).toBeNull();
  });
});

describe("EAN", () => {
  it("computes GTIN check digits", () => {
    // Published examples: EAN-13 4006381333931, EAN-8 96385074.
    expect(eanCheckDigit("400638133393")).toBe(1);
    expect(eanCheckDigit("9638507")).toBe(4);
    expect(hasValidEanCheckDigit("4006381333931")).toBe(true);
    expect(hasValidEanCheckDigit("4006381333932")).toBe(false);
  });

  it("encodes EAN-13 with guards, parity and 95 modules", () => {
    const bits = ean13Bits("4006381333931")!;
    expect(bits).toHaveLength(95);
    expect(bits.startsWith("101")).toBe(true);
    expect(bits.endsWith("101")).toBe(true);
    expect(bits.slice(45, 50)).toBe("01010");
    // Left digits use odd-parity L / even-parity G codes, right digits always even parity.
    for (let i = 0; i < 6; i++) {
      const left = bits.slice(3 + i * 7, 10 + i * 7);
      expect(left.startsWith("0")).toBe(true);
    }
    for (let i = 0; i < 6; i++) {
      const right = bits.slice(50 + i * 7, 57 + i * 7);
      expect(right.startsWith("1")).toBe(true);
      expect([...right].filter((b) => b === "1").length % 2).toBe(0);
    }
  });

  it("keeps the L, G and R tables consistent with each other", () => {
    // In the standard, R is the bitwise complement of L and G is R read backwards. A slip in
    // any one of the three tables breaks one of those relations.
    const complement = (bits: string) => [...bits].map((b) => (b === "1" ? "0" : "1")).join("");
    const backwards = (bits: string) => [...bits].reverse().join("");
    for (let digit = 0; digit <= 9; digit++) {
      const repeated = String(digit).repeat(11);
      // First digit 0 means the parity pattern LLLLLL, so the left half is all L codes.
      const l = `0${repeated}`;
      const lBits = ean13Bits(`${l}${eanCheckDigit(l)}`)!;
      // First digit 1 means LLGLGG, so the third left-hand digit is a G code.
      const g = `1${repeated}`;
      const gBits = ean13Bits(`${g}${eanCheckDigit(g)}`)!;
      expect(lBits.slice(50, 57), `R${digit}`).toBe(complement(lBits.slice(3, 10)));
      expect(gBits.slice(17, 24), `G${digit}`).toBe(backwards(lBits.slice(50, 57)));
    }
  });

  it("encodes EAN-8 and rejects a wrong check digit", () => {
    expect(ean8Bits("96385074")).toHaveLength(67);
    expect(ean8Bits("96385075")).toBeNull();
    expect(ean13Bits("400638133393")).toBeNull();
  });
});

describe("guessSymbology", () => {
  it("picks the strictest fit for digits a till would have printed", () => {
    expect(guessSymbology("4006381333931")).toBe("EAN13");
    expect(guessSymbology("96385074")).toBe("EAN8");
    expect(guessSymbology("036000291452")).toBe("UPCA");
    expect(guessSymbology("29000123456789")).toBe("ITF");
    expect(guessSymbology("BON-7781")).toBe("CODE128");
    // Odd length without a valid EAN check digit is not ITF and not EAN.
    expect(guessSymbology("12345")).toBe("CODE128");
  });
});

describe("encodeBarcode", () => {
  it("keeps the scanned symbology when the value fits it", () => {
    expect(encodeBarcode("1234567890123456", "ITF")).toMatchObject({ symbology: "ITF" });
    expect(encodeBarcode("4006381333931", "EAN13")).toMatchObject({ symbology: "EAN13" });
    expect(encodeBarcode("036000291452", "UPCA")).toMatchObject({ symbology: "UPCA" });
  });

  it("falls back to Code 128, which carries the same digits a till reads", () => {
    // Odd digit count cannot be an ITF symbol; padding would change the code.
    expect(encodeBarcode("12345", "ITF")).toMatchObject({ symbology: "CODE128", value: "12345" });
    // A 2D code cannot be re-encoded as itself, but its payload is plain ASCII.
    expect(encodeBarcode("BON-123", "QR")).toMatchObject({ symbology: "CODE128" });
    expect(encodeBarcode("4006381333930", "EAN13")).toMatchObject({ symbology: "CODE128" });
  });

  it("guesses a symbology when the scanner reported none", () => {
    expect(encodeBarcode("4006381333931", "UNKNOWN")).toMatchObject({ symbology: "EAN13" });
    expect(encodeBarcode("29000123456789", "UNKNOWN")).toMatchObject({ symbology: "ITF" });
  });

  it("gives up on values no 1D symbology can carry", () => {
    expect(encodeBarcode("kaucja żabka", "QR")).toBeNull();
    expect(encodeBarcode("", "CODE128")).toBeNull();
  });
});

describe("barcodeSvg", () => {
  it("renders a self-contained SVG with quiet zones and a white background", () => {
    const svg = barcodeSvg("101", { moduleWidth: 2, barHeight: 50, quiet: 10, text: "1 & 2" });
    expect(svg.startsWith("<svg xmlns=")).toBe(true);
    expect(svg).toContain(`width="${(3 + 20) * 2}"`);
    expect(svg).toContain('fill="#fff"');
    // Bars start after the quiet zone and merge runs of set modules.
    expect(svg).toContain('<rect x="20" y="0" width="2" height="50"/>');
    expect(svg).toContain('<rect x="24" y="0" width="2" height="50"/>');
    expect(svg).toContain("1 &amp; 2");
    expect(svg.endsWith("</svg>")).toBe(true);
  });

  it("merges adjacent bars into one rect", () => {
    const svg = barcodeSvg("110", { moduleWidth: 3, quiet: 0 });
    expect(svg).toContain('<rect x="0" y="0" width="6"');
  });
});
