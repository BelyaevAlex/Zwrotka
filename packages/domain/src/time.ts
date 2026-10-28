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

const isoFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

/** Local (Europe/Warsaw) calendar date of an instant, as `YYYY-MM-DD`. */
export function warsawDate(date: Date): string {
  const p = Object.fromEntries(isoFormatter.formatToParts(date).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}`;
}

/** Offset of Europe/Warsaw at an instant, in milliseconds (+1 h or +2 h). */
function warsawOffsetMs(instant: Date): number {
  const p = Object.fromEntries(isoFormatter.formatToParts(instant).map((x) => [x.type, x.value]));
  const asIfUtc = Date.UTC(
    Number(p.year),
    Number(p.month) - 1,
    Number(p.day),
    Number(p.hour),
    Number(p.minute),
    Number(p.second),
    // The formatter has no millisecond field, so carry it over to keep the offset exact.
    instant.getUTCMilliseconds(),
  );
  return asIfUtc - instant.getTime();
}

/**
 * The instant a local (Europe/Warsaw) wall-clock time happens. Two passes because the offset
 * itself depends on the instant; the second pass fixes the DST boundary cases.
 */
export function warsawInstant(
  y: number,
  month: number,
  day: number,
  hour = 0,
  minute = 0,
  second = 0,
  ms = 0,
): Date {
  const naive = Date.UTC(y, month - 1, day, hour, minute, second, ms);
  let instant = new Date(naive - warsawOffsetMs(new Date(naive)));
  instant = new Date(naive - warsawOffsetMs(instant));
  return instant;
}

/**
 * Last instant of a local calendar day. A voucher printed "ważny do 31.01" can still be used
 * all day on the 31st, so date-only deadlines expire at 23:59:59.999 local time.
 */
export function warsawEndOfDay(y: number, month: number, day: number): Date {
  return warsawInstant(y, month, day, 23, 59, 59, 999);
}

/** Whole local calendar days from `from` to `to` (negative when `to` is in the past). */
export function warsawDayDiff(from: Date, to: Date): number {
  const start = Date.parse(`${warsawDate(from)}T00:00:00Z`);
  const end = Date.parse(`${warsawDate(to)}T00:00:00Z`);
  return Math.round((end - start) / 86_400_000);
}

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
