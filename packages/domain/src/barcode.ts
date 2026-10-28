/**
 * Barcode encoders (spec: vouchers). The phone decodes a voucher barcode to its digits; this
 * turns those digits back into a scannable symbol so the bon can be redeemed from the screen.
 *
 * Dependency-free and pure: an encoder returns the module bit string ("1" = bar, "0" = space),
 * which `barcodeSvg` renders. Quiet zones are part of the SVG, not of the bit string.
 */

/** Symbologies a phone scanner can report (the `BarcodeDetector` formats we accept). */
export const SYMBOLOGIES = [
  "CODE128",
  "ITF",
  "EAN13",
  "EAN8",
  "UPCA",
  "CODE39",
  "CODABAR",
  "QR",
  "DATA_MATRIX",
  "PDF417",
  "AZTEC",
  "UNKNOWN",
] as const;

export type Symbology = (typeof SYMBOLOGIES)[number];

/** Symbologies this module can encode again. */
export const RENDERABLE_SYMBOLOGIES = ["CODE128", "ITF", "EAN13", "EAN8", "UPCA"] as const;

export type RenderableSymbology = (typeof RENDERABLE_SYMBOLOGIES)[number];

export interface EncodedBarcode {
  /** The symbology actually encoded; differs from the scanned one when a fallback was used. */
  symbology: RenderableSymbology;
  value: string;
  /** Module pattern, "1" = bar. */
  bits: string;
}

const digitsOnly = (value: string) => /^[0-9]+$/.test(value);

// ---------------------------------------------------------------------------
// Code 128
// ---------------------------------------------------------------------------

/**
 * The 103 data characters plus the three start codes and the stop pattern, as element widths
 * (bar, space, bar, space, bar, space). Every data pattern is 11 modules wide with an even
 * number of bar modules — `barcode.test.ts` asserts both, which catches transcription slips.
 */
// prettier-ignore
const CODE128_PATTERNS = [
  "212222", "222122", "222221", "121223", "121322", "131222", "122213", "122312", "132212", "221213",
  "221312", "231212", "112232", "122132", "122231", "113222", "123122", "123221", "223211", "221132",
  "221231", "213212", "223112", "312131", "311222", "321122", "321221", "312212", "322112", "322211",
  "212123", "212321", "232121", "111323", "131123", "131321", "112313", "132113", "132311", "211313",
  "231113", "231311", "112133", "112331", "132131", "113123", "113321", "133121", "313121", "211331",
  "231131", "213113", "213311", "213131", "311123", "311321", "331121", "312113", "312311", "332111",
  "314111", "221411", "431111", "111224", "111422", "121124", "121421", "141122", "141221", "112214",
  "112412", "122114", "122411", "142112", "142211", "241211", "221114", "413111", "241112", "134111",
  "111242", "121142", "121241", "114212", "124112", "124211", "411212", "421112", "421211", "212141",
  "214121", "412121", "111143", "111341", "131141", "114113", "114311", "411113", "411311", "113141",
  "114131", "311141", "411131", "211412", "211214", "211232", "2331112",
];

const CODE128_START_B = 104;
const CODE128_START_C = 105;
const CODE128_STOP = 106;
/** Switch to set B / set C mid-symbol. */
const CODE128_SET_B = 100;
const CODE128_SET_C = 99;
/**
 * FNC1: a start code followed by FNC1 makes the symbol a GS1-128, and FNC1 also terminates a
 * variable-length field. Scanners report it as the `]C1` prefix and a group separator — exactly
 * what a phone hands us for a GS1 voucher code, so re-encoding round-trips.
 */
const CODE128_FNC1 = 102;
const GROUP_SEPARATOR = 0x1d;

/** Element widths to a module bit string; the first element is a bar. */
function widthsToBits(widths: string): string {
  let bits = "";
  for (let i = 0; i < widths.length; i++) {
    bits += (i % 2 === 0 ? "1" : "0").repeat(Number(widths[i]));
  }
  return bits;
}

/** Marks an FNC1 in the item stream; every other item is a character code. */
const FNC1_ITEM = -1;

/** FNC1 markers and character codes, with the AIM prefix turned into a leading FNC1. */
function code128Items(value: string): number[] | null {
  let data = value;
  let gs1 = false;
  if (data.startsWith("]C1")) {
    data = data.slice(3);
    gs1 = true;
  }
  if (data.includes(String.fromCharCode(GROUP_SEPARATOR))) gs1 = true;
  if (!data) return null;
  const items: number[] = gs1 ? [FNC1_ITEM] : [];
  for (const char of data) {
    const code = char.charCodeAt(0);
    if (code === GROUP_SEPARATOR) items.push(FNC1_ITEM);
    else if (code < 32 || code > 126) return null;
    else items.push(code);
  }
  return items;
}

/**
 * Encodes the item stream, switching between set B (any printable character, one per symbol)
 * and set C (two digits per symbol). Switching costs one symbol, so it only pays off for a run
 * of six digits, or four at the start or the end.
 */
function code128Values(value: string): number[] | null {
  const items = code128Items(value);
  if (!items) return null;
  const isDigit = (at: number) => items[at] !== undefined && items[at]! >= 48 && items[at]! <= 57;
  const digitRun = (from: number) => {
    let run = 0;
    while (isDigit(from + run)) run++;
    return run;
  };

  const firstCharacter = items[0] === FNC1_ITEM ? 1 : 0;
  const leading = digitRun(firstCharacter);
  const startInC = leading >= 4 || (leading >= 2 && firstCharacter + leading === items.length);
  const values = [startInC ? CODE128_START_C : CODE128_START_B];
  let inC = startInC;
  let i = 0;
  while (i < items.length) {
    if (items[i] === FNC1_ITEM) {
      values.push(CODE128_FNC1);
      i++;
      continue;
    }
    if (inC) {
      if (isDigit(i) && isDigit(i + 1)) {
        values.push((items[i]! - 48) * 10 + (items[i + 1]! - 48));
        i += 2;
        continue;
      }
      values.push(CODE128_SET_B);
      inC = false;
      continue;
    }
    const run = digitRun(i);
    const toTheEnd = i + run === items.length;
    if (run >= 6 || (toTheEnd && run >= 4)) {
      // Set C needs digit pairs, so an odd run starts with one character in set B.
      if (run % 2 === 1) {
        values.push(items[i]! - 32);
        i++;
      }
      values.push(CODE128_SET_C);
      inC = true;
      continue;
    }
    values.push(items[i]! - 32);
    i++;
  }
  return values;
}

export function code128Bits(value: string): string | null {
  if (!value) return null;
  const values = code128Values(value);
  if (!values) return null;
  let checksum = values[0]!;
  for (let i = 1; i < values.length; i++) checksum += i * values[i]!;
  values.push(checksum % 103, CODE128_STOP);
  return values.map((v) => widthsToBits(CODE128_PATTERNS[v]!)).join("");
}

// ---------------------------------------------------------------------------
// Interleaved 2 of 5
// ---------------------------------------------------------------------------

/** Per digit: five elements, "n" narrow (1 module) or "w" wide (3 modules). */
const ITF_PATTERNS = [
  "nnwwn",
  "wnnnw",
  "nwnnw",
  "wwnnn",
  "nnwnw",
  "wnwnn",
  "nwwnn",
  "nnnww",
  "wnnwn",
  "nwnwn",
];

/** Even digit count only: ITF encodes digits in pairs (bars from one, spaces from the other). */
export function itfBits(value: string): string | null {
  if (!digitsOnly(value) || value.length < 2 || value.length % 2 !== 0) return null;
  let bits = "1010"; // start: narrow bar, narrow space, narrow bar, narrow space
  for (let i = 0; i < value.length; i += 2) {
    const bars = ITF_PATTERNS[Number(value[i])]!;
    const spaces = ITF_PATTERNS[Number(value[i + 1])]!;
    for (let k = 0; k < 5; k++) {
      bits += "1".repeat(bars[k] === "w" ? 3 : 1);
      bits += "0".repeat(spaces[k] === "w" ? 3 : 1);
    }
  }
  return `${bits}11101`; // stop: wide bar, narrow space, narrow bar
}

// ---------------------------------------------------------------------------
// EAN-13 / EAN-8 / UPC-A
// ---------------------------------------------------------------------------

const EAN_L = [
  "0001101",
  "0011001",
  "0010011",
  "0111101",
  "0100011",
  "0110001",
  "0101111",
  "0111011",
  "0110111",
  "0001011",
];
const EAN_G = [
  "0100111",
  "0110011",
  "0011011",
  "0100001",
  "0011101",
  "0111001",
  "0000101",
  "0010001",
  "0001001",
  "0010111",
];
const EAN_R = [
  "1110010",
  "1100110",
  "1101100",
  "1000010",
  "1011100",
  "1001110",
  "1010000",
  "1000100",
  "1001000",
  "1110100",
];
/** Which of L/G encodes each of the six left-hand digits, selected by the first digit. */
const EAN13_PARITY = [
  "LLLLLL",
  "LLGLGG",
  "LLGGLG",
  "LLGGGL",
  "LGLLGG",
  "LGGLLG",
  "LGGGLL",
  "LGLGLG",
  "LGLGGL",
  "LGGLGL",
];

/** GTIN-style check digit over the data digits (weights 3,1,… from the right). */
export function eanCheckDigit(data: string): number {
  let sum = 0;
  for (let i = 0; i < data.length; i++) {
    const weight = (data.length - i) % 2 === 1 ? 3 : 1;
    sum += Number(data[i]) * weight;
  }
  return (10 - (sum % 10)) % 10;
}

export function hasValidEanCheckDigit(value: string): boolean {
  if (!digitsOnly(value) || value.length < 2) return false;
  return eanCheckDigit(value.slice(0, -1)) === Number(value.at(-1));
}

export function ean13Bits(value: string): string | null {
  if (!digitsOnly(value) || value.length !== 13 || !hasValidEanCheckDigit(value)) return null;
  const parity = EAN13_PARITY[Number(value[0])]!;
  let bits = "101";
  for (let i = 1; i <= 6; i++) {
    const digit = Number(value[i]);
    bits += parity[i - 1] === "L" ? EAN_L[digit]! : EAN_G[digit]!;
  }
  bits += "01010";
  for (let i = 7; i <= 12; i++) bits += EAN_R[Number(value[i])]!;
  return `${bits}101`;
}

export function ean8Bits(value: string): string | null {
  if (!digitsOnly(value) || value.length !== 8 || !hasValidEanCheckDigit(value)) return null;
  let bits = "101";
  for (let i = 0; i < 4; i++) bits += EAN_L[Number(value[i])];
  bits += "01010";
  for (let i = 4; i < 8; i++) bits += EAN_R[Number(value[i])];
  return `${bits}101`;
}

// ---------------------------------------------------------------------------
// Encoding with fallback
// ---------------------------------------------------------------------------

/**
 * Best guess at how a till code was printed, when the phone scanner did not report a symbology
 * (an older stored bon, or a number typed by hand). Prefer the strictest fit: a valid EAN/UPC
 * check digit wins over a plain even-length ITF, and anything else becomes Code 128.
 */
export function guessSymbology(value: string): Symbology {
  if (/^\d{13}$/.test(value) && hasValidEanCheckDigit(value)) return "EAN13";
  if (/^\d{8}$/.test(value) && hasValidEanCheckDigit(value)) return "EAN8";
  if (/^\d{12}$/.test(value) && hasValidEanCheckDigit(`0${value}`)) return "UPCA";
  if (/^\d+$/.test(value) && value.length >= 2 && value.length % 2 === 0) return "ITF";
  if (value && !/[^\x20-\x7e]/.test(value)) return "CODE128";
  return "UNKNOWN";
}

/**
 * Encodes `value` in its own symbology where possible, otherwise in Code 128 — the decoded
 * digits are what a till matches on, and Code 128 carries any printable ASCII. Returns null
 * for values no 1D symbology can carry (2D codes, non-ASCII), which the caller reports as
 * "not renderable" so the app can show the paper bon instead.
 */
export function encodeBarcode(value: string, symbology: Symbology): EncodedBarcode | null {
  if (symbology === "UNKNOWN") {
    const guessed = guessSymbology(value);
    return encodeBarcode(value, guessed === "UNKNOWN" ? "CODE128" : guessed);
  }
  const encoded = (symbology: RenderableSymbology, bits: string | null) =>
    bits ? { symbology, value, bits } : null;
  switch (symbology) {
    case "EAN13":
      return encoded("EAN13", ean13Bits(value)) ?? encodeBarcode(value, "CODE128");
    case "EAN8":
      return encoded("EAN8", ean8Bits(value)) ?? encodeBarcode(value, "CODE128");
    case "UPCA":
      // UPC-A is EAN-13 with a leading zero: the same bars, so it scans as the original code.
      return value.length === 12 && ean13Bits(`0${value}`)
        ? { symbology: "UPCA", value, bits: ean13Bits(`0${value}`)! }
        : encodeBarcode(value, "CODE128");
    case "ITF":
      return encoded("ITF", itfBits(value)) ?? encodeBarcode(value, "CODE128");
    default:
      return encoded("CODE128", code128Bits(value));
  }
}

// ---------------------------------------------------------------------------
// SVG
// ---------------------------------------------------------------------------

export interface BarcodeSvgOptions {
  /** Pixels per module. 2 keeps a 20-digit ITF code under 400 px wide. */
  moduleWidth?: number;
  barHeight?: number;
  /** Quiet zone in modules; 10 is the Code 128 minimum. */
  quiet?: number;
  /** Human-readable text under the bars; omit for none. */
  text?: string | null;
}

const escapeText = (text: string) =>
  text.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/**
 * Standalone SVG with a white background and a quiet zone, sized in pixels so it can be used
 * straight in an `<img>`. Bars are drawn as merged runs; `crispEdges` keeps them sharp.
 */
export function barcodeSvg(bits: string, options: BarcodeSvgOptions = {}): string {
  const moduleWidth = options.moduleWidth ?? 2;
  const barHeight = options.barHeight ?? 110;
  const quiet = options.quiet ?? 10;
  const text = options.text ? escapeText(options.text) : null;
  const fontSize = 16;
  const width = (bits.length + 2 * quiet) * moduleWidth;
  const height = barHeight + (text ? fontSize + 8 : 0);

  let rects = "";
  for (let i = 0; i < bits.length;) {
    if (bits[i] === "0") {
      i++;
      continue;
    }
    let run = 0;
    while (bits[i + run] === "1") run++;
    rects += `<rect x="${(quiet + i) * moduleWidth}" y="0" width="${run * moduleWidth}" height="${barHeight}"/>`;
    i += run;
  }
  const label = text
    ? `<text x="${width / 2}" y="${height - 4}" text-anchor="middle" font-family="monospace" ` +
      `font-size="${fontSize}" letter-spacing="1" fill="#000">${text}</text>`
    : "";
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" ` +
    `viewBox="0 0 ${width} ${height}" shape-rendering="crispEdges" role="img">` +
    `<rect width="${width}" height="${height}" fill="#fff"/>` +
    `<g fill="#000">${rects}</g>${label}</svg>`
  );
}
