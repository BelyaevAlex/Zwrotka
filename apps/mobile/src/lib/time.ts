const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** Polish plural form picker: 1 → one, 2–4 (not 12–14) → few, else many. */
export function plural(n: number, one: string, few: string, many: string): string {
  const abs = Math.abs(n);
  if (abs === 1) return one;
  const mod10 = abs % 10;
  const mod100 = abs % 100;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}

/** "przed chwilą", "4 min temu", "2 godz. temu", "wczoraj", "3 dni temu". */
export function relativeTime(iso: string | Date, now: Date = new Date()): string {
  const t = typeof iso === "string" ? Date.parse(iso) : iso.getTime();
  if (Number.isNaN(t)) return "";
  const diff = Math.max(0, now.getTime() - t);
  if (diff < MINUTE) return "przed chwilą";
  if (diff < HOUR) return `${Math.floor(diff / MINUTE)} min temu`;
  if (diff < DAY) return `${Math.floor(diff / HOUR)} godz. temu`;
  const days = Math.floor(diff / DAY);
  if (days === 1) return "wczoraj";
  return `${days} ${plural(days, "dzień", "dni", "dni")} temu`;
}

/** "Potwierdzone 4 min temu" or null when there is no agreeing evidence. */
export function confirmedLabel(confirmedAt: string | undefined, now: Date = new Date()): string | null {
  if (!confirmedAt) return null;
  return `Potwierdzone ${relativeTime(confirmedAt, now)}`;
}

/** "otwarte do 23:00" / "całodobowo" / "zamknięte". */
export function openingLabel(store: { open: boolean; open24h: boolean; openUntil?: string | null }): string {
  if (store.open24h) return "całodobowo";
  if (!store.open) return "zamknięte";
  return store.openUntil ? `otwarte do ${store.openUntil}` : "otwarte";
}

/** "140 m" / "1,2 km". */
export function distanceLabel(meters: number): string {
  if (meters < 1000) return `${Math.max(10, Math.round(meters / 10) * 10)} m`;
  return `${(meters / 1000).toFixed(1).replace(".", ",")} km`;
}

const MONTHS_GENITIVE = [
  "stycznia",
  "lutego",
  "marca",
  "kwietnia",
  "maja",
  "czerwca",
  "lipca",
  "sierpnia",
  "września",
  "października",
  "listopada",
  "grudnia",
];

/** "od marca 2026" */
export function memberSinceLabel(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `od ${MONTHS_GENITIVE[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}
