/**
 * Deposit vouchers — "bony" printed by a butelkomat (spec: vouchers).
 *
 * The phone decodes the barcode to characters; everything below turns those characters (and
 * optionally the text the phone read off the paper) into the facts the app shows: how much the
 * bon is worth and until when it is valid. No AI and no network: GS1 element strings are a
 * published standard, plain numeric codes are matched against declared layouts, and the printed
 * text is matched against Polish receipt wording. Anything we cannot read stays empty rather
 * than guessed — a wrong amount or date is worse than none.
 */
import { eanCheckDigit, type Symbology } from "./barcode";
import { warsawDayDiff, warsawEndOfDay } from "./time";

export const VOUCHER = {
  /** An active bon is flagged as expiring soon this many days before it expires. */
  expiringSoonDays: 7,
  /** Assumed validity when neither the code nor the printed text carries a date. */
  defaultValidityDays: 90,
  /** A bon below 1 gr or above 500 zł is a misread, not a deposit refund. */
  minAmountGrosze: 1,
  maxAmountGrosze: 50_000,
  /** A code printed earlier than this many days ago cannot be a fresh bon. */
  maxIssueAgeDays: 400,
  /** Expiry dates further out than this come from a misread field. */
  maxValidityDays: 800,
  maxContainerCount: 10_000,
} as const;

/** Where a fact came from, so the app can mark estimates. */
export type VoucherSource = "barcode" | "text" | "manual" | "estimated";

export type VoucherStatus = "active" | "used" | "expired";

export interface VoucherFacts {
  amountGrosze: number | null;
  amountSource: VoucherSource | null;
  expiresAt: Date | null;
  expiresAtSource: VoucherSource | null;
  issuedAt: Date | null;
  containerCount: number | null;
  issuer: string | null;
  /** Which parser produced the barcode facts: a layout id, "gs1", or null. */
  parsedBy: string | null;
  serial: string | null;
}

// ---------------------------------------------------------------------------
// Code normalisation
// ---------------------------------------------------------------------------

/** Group separator; how a scanner reports FNC1 inside a GS1-128 code. */
const GS = "\u001d";

/**
 * Strips what a camera scan adds but a barcode does not carry: surrounding whitespace, the
 * spaces and dashes some scanners insert between digit groups, and the AIM symbology prefix.
 * Characters inside a GS1 element string are kept verbatim.
 */
export function normaliseVoucherCode(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.includes(GS) || trimmed.startsWith("]")) return trimmed;
  return /^[0-9][0-9\s-]*[0-9]$/.test(trimmed) ? trimmed.replace(/[\s-]/g, "") : trimmed;
}

// ---------------------------------------------------------------------------
// Dates
// ---------------------------------------------------------------------------

export const DATE_FORMATS = ["YYMMDD", "DDMMYY", "YYYYMMDD", "DDMMYYYY", "MMDDYY"] as const;

export type DateFormat = (typeof DATE_FORMATS)[number];

const FIELD_ORDER: Record<DateFormat, { year: [number, number]; month: number; day: number }> = {
  YYMMDD: { year: [0, 2], month: 2, day: 4 },
  DDMMYY: { year: [4, 2], month: 2, day: 0 },
  YYYYMMDD: { year: [0, 4], month: 4, day: 6 },
  DDMMYYYY: { year: [4, 4], month: 2, day: 0 },
  MMDDYY: { year: [4, 2], month: 0, day: 2 },
};

/** Day 0 means "last day of the month" in GS1 dates; we apply it to every format. */
const lastDayOfMonth = (year: number, month: number) => new Date(Date.UTC(year, month, 0)).getUTCDate();

/**
 * Parses a fixed-layout date to the last instant of that local day, or null when the digits are
 * not a real date. Two-digit years are read as 2000–2099.
 */
export function parseVoucherDate(digits: string, format: DateFormat): Date | null {
  const order = FIELD_ORDER[format];
  const expected = order.year[1] + 4;
  if (digits.length !== expected || !/^[0-9]+$/.test(digits)) return null;
  const rawYear = Number(digits.slice(order.year[0], order.year[0] + order.year[1]));
  const year = order.year[1] === 2 ? 2000 + rawYear : rawYear;
  const month = Number(digits.slice(order.month, order.month + 2));
  const rawDay = Number(digits.slice(order.day, order.day + 2));
  if (year < 2000 || year > 2099 || month < 1 || month > 12) return null;
  const day = rawDay === 0 ? lastDayOfMonth(year, month) : rawDay;
  if (day > lastDayOfMonth(year, month)) return null;
  return warsawEndOfDay(year, month, day);
}

const addDays = (from: Date, days: number) => new Date(from.getTime() + days * 86_400_000);

// ---------------------------------------------------------------------------
// Plausibility
// ---------------------------------------------------------------------------

const plausibleAmount = (grosze: number | undefined): number | undefined =>
  grosze !== undefined &&
  Number.isInteger(grosze) &&
  grosze >= VOUCHER.minAmountGrosze &&
  grosze <= VOUCHER.maxAmountGrosze
    ? grosze
    : undefined;

const plausibleIssuedAt = (at: Date | undefined, now: Date): Date | undefined =>
  at && warsawDayDiff(now, at) <= 1 && warsawDayDiff(at, now) <= VOUCHER.maxIssueAgeDays ? at : undefined;

const plausibleExpiry = (at: Date | undefined, now: Date): Date | undefined =>
  at && warsawDayDiff(now, at) <= VOUCHER.maxValidityDays && warsawDayDiff(at, now) <= VOUCHER.maxIssueAgeDays
    ? at
    : undefined;

// ---------------------------------------------------------------------------
// GS1 element strings
// ---------------------------------------------------------------------------

/** Facts a code itself carries; absent fields mean "the code does not say". */
export interface VoucherCodeFacts {
  amountGrosze?: number;
  expiresAt?: Date;
  issuedAt?: Date;
  serial?: string;
  issuer?: string;
  parsedBy?: string;
}

/** Data length of the fixed-length application identifiers we read; others end at a separator. */
const GS1_FIXED: Record<string, number> = {
  "00": 18,
  "01": 14,
  "11": 6,
  "12": 6,
  "13": 6,
  "15": 6,
  "16": 6,
  "17": 6,
  "20": 2,
  "8018": 18,
};
/** Variable-length AIs, with their maximum data length (GS1 General Specifications). */
const GS1_VARIABLE: Record<string, number> = {
  "10": 20,
  "21": 20,
  "253": 30,
  "255": 25,
  "8020": 25,
  "8110": 70,
  "98": 30,
  "99": 30,
};
const isAmountAi = (ai: string) => /^39[0-3][0-9]$/.test(ai);
/** ISO 4217 numeric code for PLN; 391n/393n prefix the amount with a currency. */
const PLN = "985";

function applyAi(ai: string, data: string, facts: VoucherCodeFacts): void {
  if (ai === "17" || ai === "15") facts.expiresAt ??= parseVoucherDate(data, "YYMMDD") ?? undefined;
  else if (ai === "11" || ai === "13") facts.issuedAt ??= parseVoucherDate(data, "YYMMDD") ?? undefined;
  else if (ai === "21" || ai === "8020" || ai === "255" || ai === "8110") facts.serial ??= data;
  else if (isAmountAi(ai)) {
    // 390n/392n: amount with n decimals. 391n/393n: three-digit currency, then the amount.
    const withCurrency = ai[2] === "1" || ai[2] === "3";
    const amount = withCurrency ? data.slice(3) : data;
    if (withCurrency && data.slice(0, 3) !== PLN) return;
    if (!/^[0-9]+$/.test(amount) || !amount) return;
    const decimals = Number(ai[3]);
    facts.amountGrosze ??= Math.round((Number(amount) / 10 ** decimals) * 100);
  }
}

/** Parses the bracketed human-readable form, e.g. `(3900)1250(17)260131`. */
function parseGs1Brackets(code: string): VoucherCodeFacts | null {
  const facts: VoucherCodeFacts = {};
  const pattern = /\((\d{2,4})\)([^(]*)/g;
  let matched = 0;
  for (const match of code.matchAll(pattern)) {
    matched++;
    applyAi(match[1]!, match[2]!.trim(), facts);
  }
  return matched > 0 ? facts : null;
}

/** Parses a concatenated element string; variable-length fields end at a separator or the end. */
function parseGs1Plain(payload: string): VoucherCodeFacts | null {
  const facts: VoucherCodeFacts = {};
  let rest = payload;
  let matched = 0;
  while (rest.length >= 3) {
    if (rest.startsWith(GS)) {
      rest = rest.slice(1);
      continue;
    }
    const ai = [2, 3, 4].map((n) => rest.slice(0, n)).find((c) => c in GS1_FIXED || c in GS1_VARIABLE);
    const amountAi = isAmountAi(rest.slice(0, 4)) ? rest.slice(0, 4) : undefined;
    const identifier = ai ?? amountAi;
    if (!identifier) break;
    const body = rest.slice(identifier.length);
    const fixed = GS1_FIXED[identifier];
    let data: string;
    if (fixed !== undefined) {
      if (body.length < fixed) break;
      data = body.slice(0, fixed);
    } else {
      const max = GS1_VARIABLE[identifier] ?? 15;
      const end = body.indexOf(GS);
      data = (end === -1 ? body : body.slice(0, end)).slice(0, max);
    }
    applyAi(identifier, data, facts);
    matched++;
    rest = body.slice(data.length);
  }
  return matched > 0 ? facts : null;
}

/**
 * Reads a GS1 element string. Gated on an explicit marker — the AIM prefix `]C1`, a group
 * separator, or the bracketed form — because a bare run of digits must not be mistaken for one.
 */
export function parseGs1Code(code: string): VoucherCodeFacts | null {
  if (code.includes("(")) return parseGs1Brackets(code);
  const payload = code.startsWith("]C1") || code.startsWith("]e0") ? code.slice(3) : code;
  if (payload === code && !code.includes(GS)) return null;
  return parseGs1Plain(payload);
}

// ---------------------------------------------------------------------------
// Declared numeric layouts
// ---------------------------------------------------------------------------

export interface LayoutSlice {
  /** 0-based offset into the code. */
  at: number;
  len: number;
}

/**
 * How one operator's numeric voucher code is laid out. Operators do not publish these, so
 * layouts are configuration (`VOUCHER_LAYOUTS`), added once a real bon has been seen; a layout
 * only applies when the length, the prefix, the check digit and every extracted value fit.
 */
export interface VoucherLayout {
  id: string;
  issuer?: string;
  /** Only codes scanned as this symbology match; omit to match any. */
  symbology?: Symbology;
  length: number;
  prefix?: string;
  /** Amount field; `decimals` defaults to 2, i.e. the digits are grosze. */
  amount?: LayoutSlice & { decimals?: number };
  issuedOn?: LayoutSlice & { format: DateFormat };
  expiresOn?: LayoutSlice & { format: DateFormat };
  serial?: LayoutSlice;
  /** Added to the issue date when the code carries no expiry date. */
  validityDays?: number;
  /** `mod10`: the last digit is a GTIN-style check digit over the rest. */
  checksum?: "none" | "mod10";
}

const slice = (code: string, field: LayoutSlice) => code.slice(field.at, field.at + field.len);

function applyLayout(
  layout: VoucherLayout,
  code: string,
  symbology: Symbology,
  now: Date,
): VoucherCodeFacts | null {
  if (layout.length !== code.length) return null;
  if (layout.symbology && layout.symbology !== symbology) return null;
  if (layout.prefix && !code.startsWith(layout.prefix)) return null;
  if (!/^[0-9]+$/.test(code)) return null;
  if (layout.checksum === "mod10" && eanCheckDigit(code.slice(0, -1)) !== Number(code.at(-1))) return null;

  const facts: VoucherCodeFacts = { parsedBy: layout.id, issuer: layout.issuer };
  if (layout.amount) {
    const digits = slice(code, layout.amount);
    if (digits.length !== layout.amount.len) return null;
    const decimals = layout.amount.decimals ?? 2;
    const grosze = plausibleAmount(Math.round((Number(digits) / 10 ** decimals) * 100));
    if (grosze === undefined) return null;
    facts.amountGrosze = grosze;
  }
  if (layout.issuedOn) {
    const at = plausibleIssuedAt(
      parseVoucherDate(slice(code, layout.issuedOn), layout.issuedOn.format) ?? undefined,
      now,
    );
    if (!at) return null;
    facts.issuedAt = at;
  }
  if (layout.expiresOn) {
    const at = plausibleExpiry(
      parseVoucherDate(slice(code, layout.expiresOn), layout.expiresOn.format) ?? undefined,
      now,
    );
    if (!at) return null;
    facts.expiresAt = at;
  }
  if (!facts.expiresAt && facts.issuedAt && layout.validityDays) {
    facts.expiresAt = addDays(facts.issuedAt, layout.validityDays);
  }
  if (layout.serial) facts.serial = slice(code, layout.serial) || undefined;
  return facts;
}

/** First layout whose structure and values all fit, or null. */
export function parseWithLayouts(
  code: string,
  symbology: Symbology,
  layouts: readonly VoucherLayout[],
  now: Date,
): VoucherCodeFacts | null {
  for (const layout of layouts) {
    const facts = applyLayout(layout, code, symbology, now);
    if (facts) return facts;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Printed text (on-device OCR)
// ---------------------------------------------------------------------------

const DATE_PATTERN = "(\\d{1,2})[.\\-/ ](\\d{1,2})[.\\-/ ](\\d{2,4})";
/** Every wording a deposit voucher uses for its deadline; OCR-mangled diacritics included. */
const EXPIRY_LABELS =
  /wa[żz]n[yaie]{0,3}\s*(?:jest\s*)?(?:do|przez|tylko do)?|termin\s*(?:wa[żz]no[śs]ci|realizacji)|data\s*wa[żz]no[śs]ci|wykorzystaj\s*do|obowi[ąa]zuje\s*do|realizacja\s*do|do\s*dnia/i;
/** "Ważny 30 dni", "ważny przez 90 dni" — the deadline counted from the day it was printed. */
const VALIDITY_DAYS_PATTERN = /wa[żz]n[yaie]{0,3}\s*(?:jest\s*)?(?:przez\s*)?(\d{1,3})\s*dni/i;
const EXPIRY_PATTERN = new RegExp(`(?:${EXPIRY_LABELS.source})\\D{0,12}${DATE_PATTERN}`, "i");
const ISO_EXPIRY_PATTERN = new RegExp(`(?:${EXPIRY_LABELS.source})\\D{0,12}(\\d{4})-(\\d{2})-(\\d{2})`, "i");
const ANY_DATE_PATTERN = new RegExp(DATE_PATTERN, "g");
const ANY_ISO_DATE_PATTERN = /(\d{4})-(\d{2})-(\d{2})/g;
/**
 * Every wording a deposit voucher puts in front of its value. Bare "bon" / "zwrot" are left out
 * on purpose: they open almost every header ("Bon ważny do 31.12.2026") and the date then reads
 * as 31,12 zł. Prefer "wartość", "kwota", "do wypłaty", "zwrot kaucji".
 */
const AMOUNT_LABELS =
  /kwota|suma|warto[śs][ćc]|wartosc|do\s*zap[łl]aty|do\s*wyp[łl]aty|wyp[łl]at[ay]|nale[żz]no[śs][ćc]|razem|kaucj[aiy]|got[óo]wk[aiy]|zwrot\s*kaucj/i;
/**
 * The decimal mark may come back from OCR as a comma, a dot, an apostrophe or a middle dot, and a
 * zero as the letter O. Both are tolerated here and normalised before the number is read.
 */
const DECIMAL_MARK = "[.,'\u00b7]";
const DIGITS_OR_LOOKALIKES = "[0-9OolIiSs]";
const AMOUNT_BODY = `(${DIGITS_OR_LOOKALIKES}{1,4})${DECIMAL_MARK}(${DIGITS_OR_LOOKALIKES}{2})`;
/** The gap after the label must not swallow a leading look-alike digit ("l2,50" is 12,50). */
const AMOUNT_GAP = `[^0-9OolIiSs]{0,16}`;
const AMOUNT_PATTERN = new RegExp(`(?:${AMOUNT_LABELS.source})${AMOUNT_GAP}${AMOUNT_BODY}`, "gi");
/** An amount with its currency, anywhere on the receipt. */
const ANY_AMOUNT_PATTERN = new RegExp(`${AMOUNT_BODY}\\s*(?:z[łl]|PLN)`, "gi");
/** A line that is nothing but an amount, which is how many bons print their value. */
const LONE_AMOUNT_PATTERN = new RegExp(`^\\s*${AMOUNT_BODY}\\s*(?:z[łl]|PLN)?\\s*$`, "i");

/**
 * The number under the barcode is only taken when the label says it belongs to the bon itself.
 * A receipt is full of other numbers — the till, the cashier, the transaction, the NIP — and a
 * wrong code is worse than an empty field, so a generic "nr" or "kod" is deliberately not enough.
 */
const BON_WORDS = "bon(?:u|y|ow|ów)?|kupon(?:u|y)?|voucher(?:a)?|kaucj(?:i|a|e)|zwrot(?:u)?";
const NUMBER_LABELS = new RegExp(
  `(?:nr|numer|kod|identyfikator|id)\\.?\\s*(?:${BON_WORDS})|(?:${BON_WORDS})\\s*(?:nr|numer|no)\\.?`,
  "i",
);
/** 8–24 digits, as printed: possibly in groups separated by spaces or dashes. */
const NUMBER_DIGITS = "([0-9][0-9 -]{6,30}[0-9])";
const LABELLED_NUMBER_PATTERN = new RegExp(`(?:${NUMBER_LABELS.source})\\D{0,16}${NUMBER_DIGITS}`, "i");
/** Numbers that are never a voucher code, however they are labelled. */
const NOT_A_CODE =
  /\b(?:nip|regon|krs|kasa|kasjer|sprzedawc|paragon|wydruk|tel|telefon|konto|rachunek|karta)\b/i;
const ANY_LONG_DIGITS_PATTERN = /(?<![0-9,.])([0-9]{10,22})(?![0-9,.])/g;

const COUNT_PATTERN = /(\d{1,4})\s*(?:szt\.?|sztuk\w*|opakowa\w*|butel\w*|puszek|puszk\w*)/i;

export interface TextFacts {
  amountGrosze?: number;
  expiresAt?: Date;
  containerCount?: number;
  /** The number printed under the barcode, when the receipt names it. */
  code?: string;
}

/** OCR reads zeros as "O" and ones as "l"; inside a number those are unambiguous. */
const fixDigits = (token: string): string =>
  token.replace(/[Oo]/g, "0").replace(/[lIi]/g, "1").replace(/[Ss]/g, "5");

/** Grosze from a (złoty, grosze) pair as OCR produced it; NaN when it is not a number at all. */
function groszeOf([whole, cents]: [string, string]): number {
  return Number(fixDigits(whole)) * 100 + Number(fixDigits(cents));
}

/**
 * "31.12.2026" matches the amount body as 31.12 — the year that follows gives it away. Same for
 * ISO "2026-12-31" read as 2026-12. Those must never become a voucher value.
 */
function isDateFragment(text: string, index: number, whole: string, cents: string): boolean {
  const after = text.slice(index + whole.length + 1 + cents.length);
  if (/^[.\-/]\d{2,4}\b/.test(after)) return true;
  if (fixDigits(whole).length === 4 && /^[.\-/]\d{2}\b/.test(after)) return true;
  return false;
}

/** Amount candidates from a regex, skipping ones that are really a date. */
function amountMatches(text: string, pattern: RegExp): [string, string][] {
  const out: [string, string][] = [];
  for (const match of text.matchAll(pattern)) {
    const whole = match[1]!;
    const cents = match[2]!;
    if (isDateFragment(text, match.index ?? 0, whole, cents)) continue;
    out.push([whole, cents]);
  }
  return out;
}

/**
 * The voucher number printed under the barcode, or null when the receipt does not say clearly.
 *
 * Only a label naming the bon counts ("nr bonu", "kupon nr", "kod zwrotu kaucji"). Without one,
 * a lone 10–22 digit run on a line that carries no other meaning is accepted — a bon that prints
 * its number without a label prints nothing else that long. Anything less certain returns null:
 * an invented code sends the user to the till with a number that scans as somebody else's.
 */
export function voucherNumberFromText(text: string): string | null {
  const clean = (digits: string) => digits.replace(/[\s-]/g, "");
  const fits = (digits: string) => digits.length >= 8 && digits.length <= 24;

  const labelled = LABELLED_NUMBER_PATTERN.exec(text);
  if (labelled?.[1]) {
    const digits = clean(labelled[1]);
    if (fits(digits)) return digits;
  }

  // Unlabelled: only when exactly one long run survives, and its line names nothing else.
  const candidates = text
    .split(/\r?\n/)
    .filter((line) => !NOT_A_CODE.test(line))
    .flatMap((line) => [...line.matchAll(ANY_LONG_DIGITS_PATTERN)].map((m) => m[1]!));
  const unique = [...new Set(candidates)];
  return unique.length === 1 && fits(unique[0]!) ? unique[0]! : null;
}

/**
 * Reads the amount, the "ważny do" date and the container count off the printed text. Only the
 * extracted values are kept — the raw text of a receipt is never stored (design V4).
 */
export function parseVoucherText(text: string, now: Date): TextFacts {
  const facts: TextFacts = {};
  const iso = ISO_EXPIRY_PATTERN.exec(text);
  const labelled = EXPIRY_PATTERN.exec(text);
  if (iso) {
    facts.expiresAt = plausibleExpiry(
      parseVoucherDate(`${iso[1]}${iso[2]}${iso[3]}`, "YYYYMMDD") ?? undefined,
      now,
    );
  } else if (labelled) {
    const [, day, month, year] = labelled;
    const digits = `${day!.padStart(2, "0")}${month!.padStart(2, "0")}${year!.padStart(2, "0")}`;
    const format = year!.length === 4 ? "DDMMYYYY" : "DDMMYY";
    facts.expiresAt = plausibleExpiry(parseVoucherDate(digits, format) ?? undefined, now);
  }

  if (!facts.expiresAt) {
    const days = VALIDITY_DAYS_PATTERN.exec(text);
    const n = days ? Number(days[1]) : 0;
    if (n > 0 && n <= 730) facts.expiresAt = plausibleExpiry(addDays(now, n), now);
  }

  // OCR mangles diacritics, so a bon whose "ważny do" survived badly still has exactly one date
  // in the future: the deadline. The issue date is in the past, so it cannot be confused with it.
  if (!facts.expiresAt) {
    const future: Date[] = [];
    for (const match of text.matchAll(ANY_DATE_PATTERN)) {
      const [, day, month, year] = match;
      const digits = `${day!.padStart(2, "0")}${month!.padStart(2, "0")}${year!.padStart(2, "0")}`;
      const at = parseVoucherDate(digits, year!.length === 4 ? "DDMMYYYY" : "DDMMYY") ?? undefined;
      if (at && plausibleExpiry(at, now) && at.getTime() > now.getTime()) future.push(at);
    }
    for (const match of text.matchAll(ANY_ISO_DATE_PATTERN)) {
      const at = parseVoucherDate(`${match[1]}${match[2]}${match[3]}`, "YYYYMMDD") ?? undefined;
      if (at && plausibleExpiry(at, now) && at.getTime() > now.getTime()) future.push(at);
    }
    if (future.length > 0) facts.expiresAt = new Date(Math.max(...future.map((d) => d.getTime())));
  }

  // A labelled amount wins; then one with a currency; then a line that is only an amount. Among
  // equals the largest wins: a bon's own value is never smaller than the deposit per container.
  // Date fragments ("31.12.2026") are dropped before any of those steps.
  const labelledAmounts = amountMatches(text, AMOUNT_PATTERN).sort((a, b) => groszeOf(b) - groszeOf(a));
  const lines = text.split(/\r?\n/);
  const candidates: [string, string][] = labelledAmounts.length
    ? labelledAmounts
    : [
        ...amountMatches(text, ANY_AMOUNT_PATTERN),
        ...lines.flatMap((line) => {
          const lone = LONE_AMOUNT_PATTERN.exec(line);
          if (!lone) return [];
          if (isDateFragment(line, lone.index ?? 0, lone[1]!, lone[2]!)) return [];
          return [[lone[1]!, lone[2]!] as [string, string]];
        }),
      ].sort((a, b) => groszeOf(b) - groszeOf(a));
  for (const candidate of candidates) {
    const grosze = plausibleAmount(groszeOf(candidate));
    if (grosze !== undefined) {
      facts.amountGrosze = grosze;
      break;
    }
  }

  facts.code = voucherNumberFromText(text) ?? undefined;

  const count = COUNT_PATTERN.exec(text);
  if (count) {
    const value = Number(count[1]);
    if (value > 0 && value <= VOUCHER.maxContainerCount) facts.containerCount = value;
  }
  return facts;
}

// ---------------------------------------------------------------------------
// Putting it together
// ---------------------------------------------------------------------------

export interface DeriveVoucherInput {
  code: string;
  symbology: Symbology;
  scannedAt: Date;
  layouts?: readonly VoucherLayout[];
  /** Values the user typed or confirmed in the app; they win over everything parsed. */
  manual?: { amountGrosze?: number | null; expiresAt?: Date | null; containerCount?: number | null };
  /** Text the phone read off the bon, used only to extract facts. */
  text?: string | null;
  /** Fallback validity; defaults to `VOUCHER.defaultValidityDays`. */
  defaultValidityDays?: number;
}

/**
 * Resolves every fact about a scanned bon, preferring the most trustworthy source:
 * what the user confirmed, then the barcode, then the printed text, then an estimate.
 */
export function deriveVoucher(input: DeriveVoucherInput): VoucherFacts {
  const { code, symbology, scannedAt } = input;
  const fromCode =
    parseGs1Code(code) ?? parseWithLayouts(code, symbology, input.layouts ?? [], scannedAt) ?? {};
  const fromText = input.text ? parseVoucherText(input.text, scannedAt) : {};
  const manual = input.manual ?? {};

  const amount = pick(
    [plausibleAmount(manual.amountGrosze ?? undefined), "manual"],
    [plausibleAmount(fromCode.amountGrosze), "barcode"],
    [plausibleAmount(fromText.amountGrosze), "text"],
  );
  const issuedAt = plausibleIssuedAt(fromCode.issuedAt, scannedAt) ?? null;
  const expiry = pick(
    [plausibleExpiry(manual.expiresAt ?? undefined, scannedAt), "manual"],
    [plausibleExpiry(fromCode.expiresAt, scannedAt), "barcode"],
    [plausibleExpiry(fromText.expiresAt, scannedAt), "text"],
    [addDays(issuedAt ?? scannedAt, input.defaultValidityDays ?? VOUCHER.defaultValidityDays), "estimated"],
  );
  const containerCount = manual.containerCount ?? fromText.containerCount ?? null;

  return {
    amountGrosze: amount?.value ?? null,
    amountSource: amount?.source ?? null,
    expiresAt: expiry?.value ?? null,
    expiresAtSource: expiry?.source ?? null,
    issuedAt,
    containerCount:
      containerCount !== null && containerCount > 0 && containerCount <= VOUCHER.maxContainerCount
        ? containerCount
        : null,
    issuer: fromCode.issuer ?? null,
    parsedBy: fromCode.parsedBy ?? (Object.keys(fromCode).length > 0 ? "gs1" : null),
    serial: fromCode.serial ?? null,
  };
}

/** First candidate that has a value, with the source it came from. */
function pick<T>(
  ...candidates: [T | undefined, VoucherSource][]
): { value: T; source: VoucherSource } | null {
  for (const [value, source] of candidates) if (value !== undefined) return { value, source };
  return null;
}

// ---------------------------------------------------------------------------
// Status
// ---------------------------------------------------------------------------

export function voucherStatus(
  voucher: { expiresAt: Date | null; usedAt: Date | null },
  now: Date,
): VoucherStatus {
  if (voucher.usedAt) return "used";
  if (voucher.expiresAt && voucher.expiresAt.getTime() <= now.getTime()) return "expired";
  return "active";
}

/**
 * Whole local days until the bon expires: 0 means "today is the last day", negative means it
 * has expired. Calendar days, not 24 h blocks, so the app can say "wygasa dziś".
 */
export function daysUntilExpiry(expiresAt: Date, now: Date): number {
  return warsawDayDiff(now, expiresAt);
}

export function isExpiringSoon(
  voucher: { expiresAt: Date | null; usedAt: Date | null },
  now: Date,
  withinDays: number = VOUCHER.expiringSoonDays,
): boolean {
  if (voucherStatus(voucher, now) !== "active" || !voucher.expiresAt) return false;
  return daysUntilExpiry(voucher.expiresAt, now) <= withinDays;
}

/** Local-day expiry for a `YYYY-MM-DD` date sent by the app, or null when it is not a real date. */
export function expiryFromDate(date: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  return match ? parseVoucherDate(`${match[1]}${match[2]}${match[3]}`, "YYYYMMDD") : null;
}
