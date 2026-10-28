import type { OpeningHours } from "./models";

export const TIME_ZONE = "Europe/Warsaw";
export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const HOURS_PER_WEEK = 168;

const formatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: TIME_ZONE,
  weekday: "short",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

const WEEKDAYS: Record<string, number> = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 };

/** Local (Europe/Warsaw) weekday (0 = Monday) and minute of day. */
export function warsawLocal(date: Date): { weekday: number; minuteOfDay: number } {
  const parts = Object.fromEntries(formatter.formatToParts(date).map((p) => [p.type, p.value]));
  return {
    weekday: WEEKDAYS[parts.weekday!]!,
    minuteOfDay: Number(parts.hour) * 60 + Number(parts.minute),
  };
}

/** Hour-of-week bucket 0–167 in Europe/Warsaw, Monday 00:00 = 0. */
export function hourOfWeek(date: Date): number {
  const { weekday, minuteOfDay } = warsawLocal(date);
  return weekday * 24 + Math.floor(minuteOfDay / 60);
}

export function isOpenAt(hours: OpeningHours, date: Date): boolean {
  const { weekday, minuteOfDay } = warsawLocal(date);
  if (hours[weekday]!.some((i) => minuteOfDay >= i.open && minuteOfDay < i.close)) return true;
  // Overnight interval started the previous day.
  const prev = (weekday + 6) % 7;
  return hours[prev]!.some((i) => i.close > 1440 && minuteOfDay + 1440 < i.close);
}

export function isOpen24h(hours: OpeningHours): boolean {
  return hours.every((day) => day.some((i) => i.open <= 0 && i.close >= 1440));
}

/** Closing time today as minutes from local midnight, or null if closed now. */
export function closesAtMinute(hours: OpeningHours, date: Date): number | null {
  const { weekday, minuteOfDay } = warsawLocal(date);
  const current = hours[weekday]!.find((i) => minuteOfDay >= i.open && minuteOfDay < i.close);
  return current ? current.close : null;
}
