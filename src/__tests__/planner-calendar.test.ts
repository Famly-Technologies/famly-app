import { expandEvent } from '@/features/calendar/recurrence';
import { MAX_LOCAL_REMINDERS, planReminders } from '@/features/notifications/planner';
import { klToISO } from '@/lib/dates';
import type { BillRow, CalendarEventRow } from '@/types/database';

const NOW = new Date('2026-12-07T02:00:00.000Z'); // 10:00 KL on 7 Dec 2026
const prefs = { bills_upcoming: true, bills_overdue: true, events: true };

function bill(overrides: Partial<BillRow> = {}): BillRow {
  return {
    id: 'b1',
    family_id: 'f1',
    name: 'TNB',
    provider: 'TNB',
    amount_sen: 12_345,
    category: 'electricity',
    recurrence: 'MONTHLY',
    interval_days: null,
    next_due_date: '2026-12-15',
    anchor_day: 15,
    assigned_to: null,
    reminders_enabled: true,
    reminder_days_before: 3,
    notes: null,
    is_active: true,
    completed_at: null,
    created_by: 'u1',
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

function event(overrides: Partial<CalendarEventRow> = {}): CalendarEventRow {
  return {
    id: 'e1',
    family_id: 'f1',
    title: 'Family dinner',
    description: null,
    location: null,
    starts_at: klToISO('2026-12-10', '19:00'),
    ends_at: klToISO('2026-12-10', '21:00'),
    all_day: false,
    recurrence: 'NONE',
    recurrence_until: null,
    reminder_minutes: [30],
    color: null,
    created_by: 'u1',
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

describe('planReminders', () => {
  it('schedules bill reminders at 09:00 KL, N days before and the day after due', () => {
    const out = planReminders({ bills: [bill()], events: [], prefs, now: NOW });
    expect(out.map((r) => r.kind)).toEqual(['bill_upcoming', 'bill_overdue']);
    expect(out[0].fireAt).toBe(klToISO('2026-12-12', '09:00'));
    expect(out[1].fireAt).toBe(klToISO('2026-12-16', '09:00'));
  });

  it('uses deterministic ids so rescheduling replaces instead of duplicating', () => {
    const a = planReminders({ bills: [bill()], events: [event()], prefs, now: NOW });
    const b = planReminders({ bills: [bill()], events: [event()], prefs, now: NOW });
    expect(a.map((r) => r.id)).toEqual(b.map((r) => r.id));
    expect(new Set(a.map((r) => r.id)).size).toBe(a.length);
  });

  it('skips inactive bills, disabled reminders and past fire times', () => {
    const out = planReminders({
      bills: [bill({ is_active: false }), bill({ id: 'b2', reminders_enabled: false }), bill({ id: 'b3', next_due_date: '2026-12-01' })],
      events: [],
      prefs,
      now: NOW,
    });
    expect(out).toHaveLength(0);
  });

  it('respects notification preferences', () => {
    const out = planReminders({ bills: [bill()], events: [event()], prefs: { bills_upcoming: false, bills_overdue: false, events: false }, now: NOW });
    expect(out).toHaveLength(0);
  });

  it('plans event reminders relative to the start time', () => {
    const out = planReminders({ bills: [], events: [event({ reminder_minutes: [0, 1440] })], prefs, now: NOW });
    expect(out.map((r) => r.fireAt)).toEqual([klToISO('2026-12-09', '19:00'), klToISO('2026-12-10', '19:00')]);
  });

  it('caps the number of local reminders', () => {
    const daily = event({ recurrence: 'DAILY', reminder_minutes: [0, 30, 60] });
    const out = planReminders({ bills: [], events: [daily], prefs, now: NOW });
    expect(out.length).toBe(MAX_LOCAL_REMINDERS);
  });
});

describe('expandEvent', () => {
  it('keeps weekly events at the same KL wall-clock time', () => {
    const weekly = event({ recurrence: 'WEEKLY' });
    const occ = expandEvent(weekly, klToISO('2026-12-01'), klToISO('2027-01-01'));
    expect(occ.map((o) => o.date)).toEqual(['2026-12-10', '2026-12-17', '2026-12-24', '2026-12-31']);
    expect(occ.every((o) => o.startsAt.endsWith('11:00:00.000Z'))).toBe(true);
  });

  it('stops at recurrence_until', () => {
    const weekly = event({ recurrence: 'WEEKLY', recurrence_until: '2026-12-20' });
    const occ = expandEvent(weekly, klToISO('2026-12-01'), klToISO('2027-01-31'));
    expect(occ.map((o) => o.date)).toEqual(['2026-12-10', '2026-12-17']);
  });

  it('clamps monthly events on the 31st to shorter months', () => {
    const monthly = event({ recurrence: 'MONTHLY', starts_at: klToISO('2027-01-31', '10:00'), ends_at: klToISO('2027-01-31', '11:00') });
    const occ = expandEvent(monthly, klToISO('2027-01-01'), klToISO('2027-05-01'));
    expect(occ.map((o) => o.date)).toEqual(['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30']);
  });
});
