import { expandEvents } from '@/features/calendar/recurrence';
import { addDays, klToISO } from '@/lib/dates';
import type { BillRow, CalendarEventRow, NotificationPreferencesRow } from '@/types/database';

/**
 * Pure planner for LOCAL reminder notifications. Produces a deterministic
 * list (stable identifiers) so rescheduling never duplicates a reminder:
 * scheduling with an existing identifier replaces it.
 */

export interface PlannedReminder {
  id: string;
  kind: 'bill_upcoming' | 'bill_overdue' | 'event';
  fireAt: string; // UTC ISO
  entityId: string;
  familyId: string;
  /** Data for building localized copy. */
  meta: { name: string; amountSen?: number; dueDate?: string; startsAt?: string; daysBefore?: number };
}

/** iOS keeps at most 64 pending local notifications per app. */
export const MAX_LOCAL_REMINDERS = 60;
const REMINDER_HOUR = '09:00';
const HORIZON_DAYS = 45;

export function planReminders(input: {
  bills: readonly BillRow[];
  events: readonly CalendarEventRow[];
  prefs: Pick<NotificationPreferencesRow, 'bills_upcoming' | 'bills_overdue' | 'events'>;
  now: Date;
}): PlannedReminder[] {
  const nowMs = input.now.getTime();
  const horizonMs = nowMs + HORIZON_DAYS * 86_400_000;
  const out: PlannedReminder[] = [];

  for (const bill of input.bills) {
    if (!bill.is_active || !bill.reminders_enabled) continue;
    if (input.prefs.bills_upcoming) {
      const fireAt = klToISO(addDays(bill.next_due_date, -bill.reminder_days_before), REMINDER_HOUR);
      const ms = Date.parse(fireAt);
      if (ms > nowMs && ms < horizonMs) {
        out.push({
          id: `famly-bill-${bill.id}-${bill.next_due_date}`,
          kind: 'bill_upcoming',
          fireAt,
          entityId: bill.id,
          familyId: bill.family_id,
          meta: { name: bill.name, amountSen: bill.amount_sen, dueDate: bill.next_due_date, daysBefore: bill.reminder_days_before },
        });
      }
    }
    if (input.prefs.bills_overdue) {
      const fireAt = klToISO(addDays(bill.next_due_date, 1), REMINDER_HOUR);
      const ms = Date.parse(fireAt);
      if (ms > nowMs && ms < horizonMs) {
        out.push({
          id: `famly-bill-overdue-${bill.id}-${bill.next_due_date}`,
          kind: 'bill_overdue',
          fireAt,
          entityId: bill.id,
          familyId: bill.family_id,
          meta: { name: bill.name, amountSen: bill.amount_sen, dueDate: bill.next_due_date },
        });
      }
    }
  }

  if (input.prefs.events) {
    const occurrences = expandEvents(
      input.events.filter((e) => e.reminder_minutes.length > 0),
      input.now.toISOString(),
      new Date(horizonMs).toISOString(),
    );
    for (const occ of occurrences) {
      for (const minutes of occ.event.reminder_minutes) {
        const ms = Date.parse(occ.startsAt) - minutes * 60_000;
        if (ms <= nowMs || ms >= horizonMs) continue;
        out.push({
          id: `famly-event-${occ.event.id}-${occ.date}-${minutes}`,
          kind: 'event',
          fireAt: new Date(ms).toISOString(),
          entityId: occ.event.id,
          familyId: occ.event.family_id,
          meta: { name: occ.event.title, startsAt: occ.startsAt },
        });
      }
    }
  }

  return out.sort((a, b) => (a.fireAt < b.fireAt ? -1 : 1)).slice(0, MAX_LOCAL_REMINDERS);
}
