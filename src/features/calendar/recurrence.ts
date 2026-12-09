import { addDays, addMonths, klDateOf, klTimeOf, klToISO, parseDate, type DateString } from '@/lib/dates';
import type { CalendarEventRow, EventRecurrence } from '@/types/database';

export interface Occurrence {
  event: CalendarEventRow;
  /** UTC ISO start of this occurrence. */
  startsAt: string;
  endsAt: string;
  /** KL calendar date of the start. */
  date: DateString;
  key: string;
}

const MAX_OCCURRENCES = 500;

function step(date: DateString, recurrence: EventRecurrence, n: number, anchorDay: number): DateString {
  switch (recurrence) {
    case 'DAILY':
      return addDays(date, n);
    case 'WEEKLY':
      return addDays(date, 7 * n);
    case 'MONTHLY':
      return addMonths(date, n, anchorDay);
    case 'YEARLY':
      return addMonths(date, 12 * n, anchorDay);
    case 'NONE':
      return date;
  }
}

/**
 * Expand an event (possibly recurring) into occurrences overlapping
 * [rangeStart, rangeEnd] (UTC ISO). Recurrence is evaluated on KL wall-clock
 * dates so a weekly 8pm event stays at 8pm local time.
 */
export function expandEvent(event: CalendarEventRow, rangeStart: string, rangeEnd: string): Occurrence[] {
  const durationMs = new Date(event.ends_at).getTime() - new Date(event.starts_at).getTime();
  const startDate = klDateOf(event.starts_at);
  const startTime = klTimeOf(event.starts_at);
  const anchorDay = parseDate(startDate).day;
  const rangeStartMs = new Date(rangeStart).getTime();
  const rangeEndMs = new Date(rangeEnd).getTime();
  const untilMs = event.recurrence_until ? new Date(klToISO(addDays(event.recurrence_until, 1))).getTime() : Infinity;

  const out: Occurrence[] = [];
  for (let i = 0; i < MAX_OCCURRENCES * 4; i += 1) {
    const date = event.recurrence === 'NONE' ? startDate : step(startDate, event.recurrence, i, anchorDay);
    const startsAt = klToISO(date, startTime);
    const startMs = new Date(startsAt).getTime();
    if (startMs > rangeEndMs || startMs >= untilMs) break;
    const endMs = startMs + durationMs;
    if (endMs >= rangeStartMs) {
      out.push({
        event,
        startsAt,
        endsAt: new Date(endMs).toISOString(),
        date,
        key: `${event.id}:${date}`,
      });
      if (out.length >= MAX_OCCURRENCES) break;
    }
    if (event.recurrence === 'NONE') break;
  }
  return out;
}

export function expandEvents(events: readonly CalendarEventRow[], rangeStart: string, rangeEnd: string): Occurrence[] {
  return events
    .flatMap((e) => expandEvent(e, rangeStart, rangeEnd))
    .sort((a, b) => (a.startsAt < b.startsAt ? -1 : a.startsAt > b.startsAt ? 1 : 0));
}

/** Group occurrences by KL date (an event spanning days appears on its start date). */
export function groupByDate(occurrences: readonly Occurrence[]): Map<DateString, Occurrence[]> {
  const map = new Map<DateString, Occurrence[]>();
  for (const o of occurrences) {
    const list = map.get(o.date) ?? [];
    list.push(o);
    map.set(o.date, list);
  }
  return map;
}
