/**
 * Date helpers anchored to the product timezone, Asia/Kuala_Lumpur.
 *
 * Malaysia uses a fixed UTC+08:00 offset with no daylight saving time, so we
 * convert with a constant offset instead of shipping a full tz database. To
 * support other timezones later, replace the functions in this module only.
 *
 * Conventions:
 *   - "Date" values (bill due dates, expense dates) are ISO strings "YYYY-MM-DD".
 *   - Instants (event start/end) are ISO-8601 UTC timestamps.
 */

export const APP_TIMEZONE = 'Asia/Kuala_Lumpur';
const OFFSET_MINUTES = 8 * 60;
const MS_PER_DAY = 86_400_000;

export type DateString = string; // YYYY-MM-DD

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isDateString(value: string): value is DateString {
  const m = DATE_RE.exec(value);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  return mo >= 1 && mo <= 12 && d >= 1 && d <= daysInMonth(y, mo);
}

export function parseDate(date: DateString): { year: number; month: number; day: number } {
  const m = DATE_RE.exec(date);
  if (!m) throw new Error(`Invalid date string: ${date}`);
  return { year: Number(m[1]), month: Number(m[2]), day: Number(m[3]) };
}

export function makeDate(year: number, month: number, day: number): DateString {
  return `${year.toString().padStart(4, '0')}-${month.toString().padStart(2, '0')}-${day
    .toString()
    .padStart(2, '0')}`;
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function dateToEpochDay(date: DateString): number {
  const { year, month, day } = parseDate(date);
  return Math.floor(Date.UTC(year, month - 1, day) / MS_PER_DAY);
}

function epochDayToDate(epochDay: number): DateString {
  const d = new Date(epochDay * MS_PER_DAY);
  return makeDate(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
}

/** Calendar date in Kuala Lumpur for an instant (defaults to now). */
export function klDateOf(instant: Date | string | number = Date.now()): DateString {
  const ms = new Date(instant).getTime() + OFFSET_MINUTES * 60_000;
  return epochDayToDate(Math.floor(ms / MS_PER_DAY));
}

export function todayKL(now: Date | number = Date.now()): DateString {
  return klDateOf(now);
}

/** "HH:mm" wall-clock time in Kuala Lumpur for an instant. */
export function klTimeOf(instant: Date | string | number): string {
  const ms = new Date(instant).getTime() + OFFSET_MINUTES * 60_000;
  const minutesOfDay = Math.floor((((ms % MS_PER_DAY) + MS_PER_DAY) % MS_PER_DAY) / 60_000);
  const h = Math.floor(minutesOfDay / 60);
  const m = minutesOfDay % 60;
  return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}`;
}

/** Convert a KL wall-clock date + "HH:mm" time into a UTC ISO string. */
export function klToISO(date: DateString, time = '00:00'): string {
  const { year, month, day } = parseDate(date);
  const [h, m] = time.split(':').map(Number);
  const ms = Date.UTC(year, month - 1, day, h ?? 0, m ?? 0) - OFFSET_MINUTES * 60_000;
  return new Date(ms).toISOString();
}

export function addDays(date: DateString, days: number): DateString {
  return epochDayToDate(dateToEpochDay(date) + days);
}

/** Difference b - a in whole days. */
export function diffDays(a: DateString, b: DateString): number {
  return dateToEpochDay(b) - dateToEpochDay(a);
}

/** Add months, clamping the day to the month's length (31 Jan + 1 = 28/29 Feb). */
export function addMonths(date: DateString, months: number, anchorDay?: number): DateString {
  const { year, month, day } = parseDate(date);
  const total = year * 12 + (month - 1) + months;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  const target = anchorDay ?? day;
  return makeDate(ny, nm, Math.min(target, daysInMonth(ny, nm)));
}

export function startOfMonth(date: DateString): DateString {
  const { year, month } = parseDate(date);
  return makeDate(year, month, 1);
}

export function endOfMonth(date: DateString): DateString {
  const { year, month } = parseDate(date);
  return makeDate(year, month, daysInMonth(year, month));
}

/** Monday-based start of week. */
export function startOfWeek(date: DateString): DateString {
  const dow = dayOfWeek(date); // 0 = Sunday
  const offset = (dow + 6) % 7;
  return addDays(date, -offset);
}

/** 0 = Sunday ... 6 = Saturday */
export function dayOfWeek(date: DateString): number {
  // 1970-01-01 (epoch day 0) was a Thursday.
  return (((dateToEpochDay(date) + 4) % 7) + 7) % 7;
}

export function compareDates(a: DateString, b: DateString): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function isSameMonth(a: DateString, b: DateString): boolean {
  return a.slice(0, 7) === b.slice(0, 7);
}

/** Grid of dates (6 weeks, Monday-first) covering the month of `date`. */
export function monthGrid(date: DateString): DateString[] {
  const first = startOfWeek(startOfMonth(date));
  return Array.from({ length: 42 }, (_, i) => addDays(first, i));
}

export function weekDates(date: DateString): DateString[] {
  const first = startOfWeek(date);
  return Array.from({ length: 7 }, (_, i) => addDays(first, i));
}

export function monthKey(date: DateString): string {
  return date.slice(0, 7);
}
