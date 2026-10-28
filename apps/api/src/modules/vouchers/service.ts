/**
 * Voucher behaviour (spec: vouchers): storing a scan, correcting it, and turning a stored
 * voucher into the DTO the app shows — status, days left and a barcode ready for the till.
 * The parsing itself is pure and lives in `@bottlemap/domain`.
 */
import type {
  Voucher,
  VoucherFactSource,
  VoucherScanRequest,
  VoucherStatus,
  VoucherSummary,
  VoucherUpdate,
} from "@bottlemap/contracts";
import {
  barcodeSvg,
  daysUntilExpiry,
  deriveVoucher,
  encodeBarcode,
  expiryFromDate,
  isExpiringSoon,
  normaliseVoucherCode,
  voucherStatus,
  type Symbology,
  type VoucherLayout,
} from "@bottlemap/domain";
import { ApiError, notFound } from "../../http/errors";
import type { NewVoucher, VoucherPatch, VoucherRepo, VoucherRow } from "./repository";

export interface VoucherServiceDeps {
  repo: VoucherRepo;
  now: () => Date;
  layouts: readonly VoucherLayout[];
  defaultValidityDays: number;
  expiringSoonDays: number;
}

/**
 * How many of a user's vouchers one list response considers. Bons are consumed within weeks, so
 * this is far above a realistic wallet; the summary covers exactly the vouchers it returns.
 */
export const VOUCHER_LIST_CAP = 500;

/** How a scanner reports the FNC1 separator of a GS1 code. */
const GROUP_SEPARATOR = "\u001d";

const isPrintableAscii = (char: string) => char >= " " && char <= "~";
const isControlCharacter = (char: string) => {
  const code = char.charCodeAt(0);
  return code < 0x20 || code === 0x7f;
};
/**
 * A barcode carries printable characters; the GS1 field separator is the only exception. A 2D
 * code may well carry non-ASCII text, which is stored but cannot be drawn as a 1D barcode.
 */
const canComeFromABarcode = (code: string) =>
  [...code].every((char) => char === GROUP_SEPARATOR || !isControlCharacter(char));

const toSource = (value: string | null): VoucherFactSource | null =>
  value === "barcode" || value === "text" || value === "manual" || value === "estimated" ? value : null;

/**
 * The characters printed under the bars, for a cashier who types the code by hand. The GS1
 * prefix and separators are not printed on a bon either, so they are left out.
 */
const humanReadable = (code: string): string | null => {
  const text = (code.startsWith("]C1") ? code.slice(3) : code).split(GROUP_SEPARATOR).join(" ");
  return text.length <= 32 && [...text].every(isPrintableAscii) ? text : null;
};

/**
 * Re-encodes the code. `renderable: false` means no 1D symbology can carry it (a QR code, or a
 * code with characters Code 128 has no room for) and the app has to fall back to the paper bon.
 */
export function voucherBarcode(row: VoucherRow, includeSvg: boolean): Voucher["barcode"] {
  const encoded = encodeBarcode(row.code, row.symbology as Symbology);
  if (!encoded) return { renderable: false, value: row.code };
  return {
    renderable: true,
    symbology: encoded.symbology,
    value: row.code,
    ...(includeSvg ? { svg: barcodeSvg(encoded.bits, { text: humanReadable(row.code) }) } : {}),
  };
}

/** The SVG for `GET /v1/vouchers/{id}/barcode.svg`, or null when the code cannot be rendered. */
export function voucherBarcodeSvg(row: VoucherRow): string | null {
  const encoded = encodeBarcode(row.code, row.symbology as Symbology);
  return encoded ? barcodeSvg(encoded.bits, { text: humanReadable(row.code) }) : null;
}

export function voucherDto(row: VoucherRow, deps: VoucherServiceDeps, includeSvg = false): Voucher {
  const now = deps.now();
  return {
    id: row.id,
    code: row.code,
    symbology: row.symbology as Voucher["symbology"],
    status: voucherStatus(row, now),
    amountGrosze: row.amountGrosze,
    amountSource: toSource(row.amountSource),
    containerCount: row.containerCount,
    issuedAt: row.issuedAt?.toISOString() ?? null,
    expiresAt: row.expiresAt?.toISOString() ?? null,
    expiresAtSource: toSource(row.expiresAtSource),
    expiresInDays: row.expiresAt ? daysUntilExpiry(row.expiresAt, now) : null,
    expiringSoon: isExpiringSoon(row, now, deps.expiringSoonDays),
    issuer: row.issuer,
    storeId: row.storeId,
    machineId: row.machineId,
    note: row.note,
    scannedAt: row.scannedAt.toISOString(),
    usedAt: row.usedAt?.toISOString() ?? null,
    barcode: voucherBarcode(row, includeSvg),
  };
}

const STATUS_ORDER: Record<VoucherStatus, number> = { active: 0, used: 1, expired: 2 };

/** Soonest deadline first among active vouchers, then the most recently scanned. */
function compareVouchers(a: Voucher, b: Voucher): number {
  if (a.status !== b.status) return STATUS_ORDER[a.status] - STATUS_ORDER[b.status];
  if (a.status === "active") {
    if (a.expiresAt !== b.expiresAt) {
      if (!a.expiresAt) return 1;
      if (!b.expiresAt) return -1;
      return a.expiresAt < b.expiresAt ? -1 : 1;
    }
  }
  return a.scannedAt < b.scannedAt ? 1 : -1;
}

export function voucherSummary(vouchers: Voucher[]): VoucherSummary {
  const active = vouchers.filter((v) => v.status === "active");
  const deadlines = active.flatMap((v) => (v.expiresAt ? [v.expiresAt] : [])).sort();
  return {
    activeCount: active.length,
    activeAmountGrosze: active.reduce((sum, v) => sum + (v.amountGrosze ?? 0), 0),
    expiringSoonCount: active.filter((v) => v.expiringSoon).length,
    usedCount: vouchers.filter((v) => v.status === "used").length,
    expiredCount: vouchers.filter((v) => v.status === "expired").length,
    nextExpiresAt: deadlines[0] ?? null,
  };
}

export interface VoucherListResult {
  items: Voucher[];
  summary: VoucherSummary;
}

/**
 * The user's vouchers with the summary the app shows above them. The summary always counts
 * every voucher, so filtering to `active` still tells the user how many are about to expire.
 */
export async function listVouchers(
  deps: VoucherServiceDeps,
  userId: string,
  options: { statuses?: VoucherStatus[]; limit?: number } = {},
): Promise<VoucherListResult> {
  const rows = await deps.repo.list(userId, VOUCHER_LIST_CAP);
  const all = rows.map((row) => voucherDto(row, deps)).sort(compareVouchers);
  const statuses = options.statuses;
  const matching = statuses ? all.filter((v) => statuses.includes(v.status)) : all;
  return {
    items: options.limit ? matching.slice(0, options.limit) : matching,
    summary: voucherSummary(all),
  };
}

/** Rejects a date the regex accepts but the calendar does not, e.g. 2026-02-30. */
function expiryOf(expiresOn: string | null | undefined): Date | null | undefined {
  if (expiresOn === undefined) return undefined;
  if (expiresOn === null) return null;
  const expiresAt = expiryFromDate(expiresOn);
  if (!expiresAt) {
    throw new ApiError(400, "VALIDATION_ERROR", "Invalid request", `expiresOn is not a date: ${expiresOn}`);
  }
  return expiresAt;
}

/**
 * Stores a scanned bon. Scanning the same code again returns the stored voucher untouched
 * (`created: false`), so a double scan at the machine cannot duplicate or overwrite a voucher.
 */
export async function scanVoucher(
  deps: VoucherServiceDeps,
  userId: string,
  request: VoucherScanRequest,
): Promise<{ voucher: Voucher; created: boolean }> {
  const code = normaliseVoucherCode(request.code);
  if (!code || !canComeFromABarcode(code)) {
    throw new ApiError(
      422,
      "UNSUPPORTED_CODE",
      "This code cannot be a voucher barcode",
      "The scanned value is empty or contains characters a barcode cannot carry",
    );
  }

  const existing = await deps.repo.findByCode(userId, code);
  if (existing) return { voucher: voucherDto(existing, deps, true), created: false };

  const scannedAt = request.scannedAt ? new Date(request.scannedAt) : deps.now();
  const facts = deriveVoucher({
    code,
    symbology: request.symbology,
    scannedAt,
    layouts: deps.layouts,
    defaultValidityDays: deps.defaultValidityDays,
    manual: {
      amountGrosze: request.amountGrosze,
      expiresAt: expiryOf(request.expiresOn),
      containerCount: request.containerCount,
    },
    text: request.text,
  });

  const voucher: NewVoucher = {
    userId,
    code,
    symbology: request.symbology,
    parsedBy: facts.parsedBy,
    // What the app knows about the shop beats what a layout guesses from the code.
    issuer: request.issuer?.trim() || facts.issuer,
    serial: facts.serial,
    amountGrosze: facts.amountGrosze,
    amountSource: facts.amountSource,
    containerCount: facts.containerCount,
    issuedAt: facts.issuedAt,
    expiresAt: facts.expiresAt,
    expiresAtSource: facts.expiresAtSource,
    storeId: request.storeId ?? null,
    machineId: request.machineId ?? null,
    note: request.note ?? null,
    scannedAt,
    usedAt: null,
  };
  return { voucher: voucherDto(await deps.repo.insert(voucher), deps, true), created: true };
}

/** Marks a voucher used (or active again) and corrects what was read off the bon. */
export async function updateVoucher(
  deps: VoucherServiceDeps,
  userId: string,
  id: string,
  update: VoucherUpdate,
): Promise<Voucher> {
  const now = deps.now();
  const patch: VoucherPatch = {};
  if (update.status !== undefined) patch.usedAt = update.status === "used" ? now : null;
  if (update.amountGrosze !== undefined) {
    patch.amountGrosze = update.amountGrosze;
    patch.amountSource = update.amountGrosze === null ? null : "manual";
  }
  if (update.expiresOn !== undefined) {
    const expiresAt = expiryOf(update.expiresOn) ?? null;
    patch.expiresAt = expiresAt;
    patch.expiresAtSource = expiresAt ? "manual" : null;
  }
  if (update.containerCount !== undefined) patch.containerCount = update.containerCount;
  if (update.issuer !== undefined) patch.issuer = update.issuer?.trim() || null;
  if (update.note !== undefined) patch.note = update.note;

  const row = await deps.repo.update(userId, id, patch, now);
  if (!row) throw notFound("Voucher");
  return voucherDto(row, deps, true);
}
