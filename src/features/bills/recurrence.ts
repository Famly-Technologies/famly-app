import { addDays, addMonths, diffDays, parseDate, type DateString } from '@/lib/dates';
import type { BillRecurrence } from '@/types/database';

/**
 * Next due date after `due`. Mirrors public.next_bill_due() in SQL.
 * `anchorDay` is the preferred day of month (e.g. 31) so that a bill due on
 * 31 Jan -> 28 Feb -> 31 Mar instead of drifting to the 28th.
 */
export function nextDueDate(
  due: DateString,
  recurrence: BillRecurrence,
  intervalDays: number | null,
  anchorDay: number = parseDate(due).day,
): DateString | null {
  switch (recurrence) {
    case 'NONE':
      return null;
    case 'WEEKLY':
      return addDays(due, 7);
    case 'CUSTOM':
      return addDays(due, Math.max(intervalDays ?? 1, 1));
    case 'MONTHLY':
      return addMonths(due, 1, anchorDay);
    case 'YEARLY':
      return addMonths(due, 12, anchorDay);
  }
}

export type BillStatus = 'overdue' | 'due_today' | 'due_soon' | 'upcoming' | 'completed';

export const DUE_SOON_DAYS = 3;

export function billStatus(nextDue: DateString, today: DateString, isActive: boolean): BillStatus {
  if (!isActive) return 'completed';
  const days = diffDays(today, nextDue);
  if (days < 0) return 'overdue';
  if (days === 0) return 'due_today';
  if (days <= DUE_SOON_DAYS) return 'due_soon';
  return 'upcoming';
}

export function daysUntil(nextDue: DateString, today: DateString): number {
  return diffDays(today, nextDue);
}

/** All due dates of a bill that fall within [from, to] (inclusive), max 60. */
export function dueDatesInRange(
  firstDue: DateString,
  recurrence: BillRecurrence,
  intervalDays: number | null,
  from: DateString,
  to: DateString,
): DateString[] {
  const anchor = parseDate(firstDue).day;
  const out: DateString[] = [];
  let current: DateString | null = firstDue;
  let guard = 0;
  while (current !== null && current <= to && guard < 500) {
    if (current >= from) out.push(current);
    if (out.length >= 60) break;
    current = nextDueDate(current, recurrence, intervalDays, anchor);
    guard += 1;
  }
  return out;
}
