import { useSyncExternalStore } from "react";
import type { Symbology } from "@bottlemap/domain";
import { CHAINS as STORE_CHAINS } from "./chains";

/** A deposit voucher (bon kaucyjny) printed by a reverse-vending machine, kept on this device only. */
export interface Voucher {
  id: string;
  chain: string;
  /** Value in PLN. */
  amount: number;
  /** Code printed on the voucher; re-encoded as a barcode shown at the till. */
  code: string;
  /** Symbology the phone scanner reported; used to redraw the till code. */
  symbology?: Symbology;
  /** ISO date (YYYY-MM-DD), inclusive. */
  validUntil: string | null;
  /** Downscaled JPEG data URL of the voucher photo. */
  photo: string | null;
  createdAt: string;
  usedAt: string | null;
}

export type NewVoucher = Pick<Voucher, "chain" | "amount" | "code" | "validUntil" | "photo" | "symbology">;

/** Chains a voucher can come from: the store chains from the map filters, plus "Inna". */
export const CHAINS: readonly string[] = [...STORE_CHAINS, "Inna"];

const STORAGE_KEY = "bm.vouchers";
const listeners = new Set<() => void>();
let cache: { raw: string | null; list: Voucher[] } = { raw: null, list: [] };

function read(): Voucher[] {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
  } catch {
    // storage blocked: behave as empty
  }
  if (raw === cache.raw) return cache.list;
  let list: Voucher[] = [];
  try {
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    if (Array.isArray(parsed)) list = parsed as Voucher[];
  } catch {
    // corrupt value: start over
  }
  cache = { raw, list };
  return list;
}

function write(list: Voucher[]) {
  // Throws QuotaExceededError when the photos no longer fit; callers surface it.
  localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (e.key === STORAGE_KEY) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

function newId(): string {
  return `v-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function addVoucher(
  v: NewVoucher,
  /** Only for seeding sample data: backdated creation / use. */
  meta: { createdAt?: string; usedAt?: string | null } = {},
): Voucher {
  const voucher: Voucher = {
    ...v,
    id: newId(),
    createdAt: meta.createdAt ?? new Date().toISOString(),
    usedAt: meta.usedAt ?? null,
  };
  write([voucher, ...read()]);
  return voucher;
}

export function setVoucherUsed(id: string, used: boolean) {
  write(read().map((v) => (v.id === id ? { ...v, usedAt: used ? new Date().toISOString() : null } : v)));
}

export function removeVoucher(id: string) {
  write(read().filter((v) => v.id !== id));
}

/** All locally stored vouchers, newest first; re-renders on change (also from other tabs). */
export function useVouchers(): Voucher[] {
  return useSyncExternalStore(subscribe, read, read);
}

export function useVoucher(id: string | undefined): Voucher | null {
  return useVouchers().find((v) => v.id === id) ?? null;
}

const DAY = 86_400_000;

/** Whole days left until the end of `validUntil` (0 = last day, negative = expired). */
export function daysLeft(validUntil: string, now = new Date()): number {
  const [y, m, d] = validUntil.split("-").map(Number);
  const end = new Date(y!, m! - 1, d!);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((end.getTime() - today.getTime()) / DAY);
}

export function isExpired(v: Voucher, now = new Date()): boolean {
  return v.validUntil != null && daysLeft(v.validUntil, now) < 0;
}

/** "ważny do 15.11", "ważny jeszcze 2 dni" (≤ 3 days, flagged urgent), "przeterminowany". */
export function validityLabel(v: Voucher, now = new Date()): { text: string; urgent: boolean } {
  if (v.usedAt) {
    const d = new Date(v.usedAt);
    return { text: `wykorzystany ${ddmm(d)}`, urgent: false };
  }
  if (!v.validUntil) return { text: "bez daty ważności", urgent: false };
  const left = daysLeft(v.validUntil, now);
  if (left < 0) return { text: "przeterminowany", urgent: true };
  if (left === 0) return { text: "ważny tylko dziś", urgent: true };
  if (left === 1) return { text: "ważny jeszcze 1 dzień", urgent: true };
  if (left <= 3) return { text: `ważny jeszcze ${left} dni`, urgent: true };
  const [y, m, d] = v.validUntil.split("-").map(Number);
  return { text: `ważny do ${ddmm(new Date(y!, m! - 1, d!))}`, urgent: false };
}

function ddmm(d: Date): string {
  return `${String(d.getDate()).padStart(2, "0")}.${String(d.getMonth() + 1).padStart(2, "0")}`;
}

/** Unused, unexpired vouchers sorted by expiry (soonest first, undated last). */
export function activeVouchers(list: Voucher[], now = new Date()): Voucher[] {
  return list
    .filter((v) => !v.usedAt && !isExpired(v, now))
    .sort((a, b) => (a.validUntil ?? "9999").localeCompare(b.validUntil ?? "9999"));
}

/** Voucher amounts always show grosze, as printed: 4 → "4,00 zł", 1234.5 → "1 234,50 zł". */
export function formatAmount(n: number): string {
  const [int, dec] = Math.abs(n).toFixed(2).split(".");
  return `${n < 0 ? "-" : ""}${int!.replace(/\B(?=(\d{3})+(?!\d))/g, "\u00a0")},${dec} zł`;
}

/** Sum of the given vouchers' amounts, rounded to grosze. */
export function totalAmount(list: Voucher[]): number {
  return Math.round(list.reduce((sum, v) => sum + v.amount, 0) * 100) / 100;
}

/** "2900077788899" → "2900 0777 8889 9" (display only; the QR encodes the raw code). */
export function groupCode(code: string): string {
  return /^\d+$/.test(code) ? code.replace(/(\d{4})(?=\d)/g, "$1 ") : code;
}

/** Used or expired: no longer redeemable at the till. */
export function isInactive(v: Voucher, now = new Date()): boolean {
  return !!v.usedAt || isExpired(v, now);
}

/** Vouchers by when they were saved (newest first): the "recent returns" in the wallet. */
export function recentVouchers(list: Voucher[], limit = 5): Voucher[] {
  return [...list].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, limit);
}

/** "12.10" for an ISO timestamp, local time. */
export function shortDate(iso: string): string {
  return ddmm(new Date(iso));
}

/** Library order: redeemable first (soonest expiry first), then used / expired (newest first). */
export function libraryOrder(list: Voucher[], now = new Date()): Voucher[] {
  const inactive = list
    .filter((v) => isInactive(v, now))
    .sort((a, b) => (b.usedAt ?? b.createdAt).localeCompare(a.usedAt ?? a.createdAt));
  return [...activeVouchers(list, now), ...inactive];
}

// A photo picked outside the "new voucher" screen (file picker / drag and drop on the library),
// handed over to it on navigation. Kept in memory only.
let pendingPhoto: File | null = null;

export function stagePhoto(file: File) {
  pendingPhoto = file;
}

export function peekStagedPhoto(): File | null {
  return pendingPhoto;
}

export function clearStagedPhoto() {
  pendingPhoto = null;
}

/** "12,50" → 12.5; null when not a positive amount. */
export function parseAmount(input: string): number | null {
  const n = Number(input.replace(/\s/g, "").replace(",", ".").replace(/zł$/i, ""));
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null;
}

/** Downscales a camera photo to a JPEG data URL small enough for local storage. */
export async function compressPhoto(file: Blob, maxSide = 1000, quality = 0.7): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL("image/jpeg", quality);
}

interface DetectedBarcode {
  rawValue: string;
}
interface BarcodeDetectorLike {
  detect(source: ImageBitmapSource): Promise<DetectedBarcode[]>;
}
type BarcodeDetectorCtor = new (opts?: { formats?: string[] }) => BarcodeDetectorLike;

/**
 * Reads the barcode/QR printed on the voucher where the browser supports BarcodeDetector
 * (Chrome on Android). Returns null when unsupported or nothing was found.
 */
export async function detectVoucherCode(file: Blob): Promise<string | null> {
  const Detector = (globalThis as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector;
  if (!Detector) return null;
  try {
    const bitmap = await createImageBitmap(file);
    const found = await new Detector().detect(bitmap);
    bitmap.close();
    return found.find((b) => b.rawValue.trim())?.rawValue.trim() ?? null;
  } catch {
    return null;
  }
}
