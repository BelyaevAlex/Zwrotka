import type { Level } from "@bottlemap/contracts";

/** Groups thousands with a (non-breaking) space, Polish style: 1240 → "1 240". */
export function formatNumber(n: number): string {
  const sign = n < 0 ? "-" : "";
  const digits = String(Math.abs(Math.trunc(n)));
  return sign + digits.replace(/\B(?=(\d{3})+(?!\d))/g, " ");
}

export function formatPoints(n: number): string {
  return `${formatNumber(n)} pkt`;
}

export function formatSignedPoints(n: number): string {
  return `${n >= 0 ? "+" : ""}${formatNumber(n)} pkt`;
}

/** "96 zł", "12,50 zł" */
export function formatPln(n: number): string {
  if (Number.isInteger(n)) return `${formatNumber(n)} zł`;
  return `${n.toFixed(2).replace(".", ",")} zł`;
}

const LEVEL_GENITIVE: Record<string, string> = {
  bronze: "Brązu",
  silver: "Srebra",
  gold: "Złota",
  platinum: "Platyny",
};

/** "260 do Platyny"; null at the top level. */
export function nextLevelLabel(level: Level): string | null {
  if (!level.next) return null;
  const name = LEVEL_GENITIVE[level.next.id] ?? level.next.name;
  return `${formatNumber(level.next.missing)} do ${name}`;
}

/** "OK" from "Ola Kowalska"; "?" for anonymous. */
export function initials(name: string | null | undefined): string {
  if (!name) return "?";
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const letters = parts.length >= 2 ? [parts[0]!, parts[parts.length - 1]!] : parts.slice(0, 1);
  return letters.map((p) => p[0]!.toUpperCase()).join("") || "?";
}

export function firstName(name: string | null | undefined): string | null {
  return name?.trim().split(/\s+/)[0] || null;
}
