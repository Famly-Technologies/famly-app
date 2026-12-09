import { billStatus, dueDatesInRange, nextDueDate } from '@/features/bills/recurrence';
import { expandEvent } from '@/features/calendar/recurrence';
import { budgetProgress, categoryShares, percentChange } from '@/features/wallet/budget';
import { addMonths, dayOfWeek, klDateOf, klTimeOf, klToISO, monthGrid, startOfWeek, todayKL } from '@/lib/dates';
import type { CalendarEventRow } from '@/types/database';

describe('budgetProgress', () => {
  it('classifies ok / warning / over', () => {
    expect(budgetProgress(10000, 5000)).toMatchObject({ percent: 50, state: 'ok', remainingSen: 5000, fill: 0.5 });
    expect(budgetProgress(10000, 8000)).toMatchObject({ percent: 80, state: 'warning' });
    expect(budgetProgress(10000, 10000)).toMatchObject({ percent: 100, state: 'warning', remainingSen: 0 });
    expect(budgetProgress(10000, 12345)).toMatchObject({ percent: 123, state: 'over', remainingSen: -2345, fill: 1 });
  });
  it('respects a custom alert threshold', () => {
    expect(budgetProgress(10000, 6000, 60).state).toBe('warning');
    expect(budgetProgress(10000, 5999, 60).state).toBe('ok');
  });
  it('rejects non-positive limits', () => {
    expect(() => budgetProgress(0, 1)).toThrow();
  });
  it('category shares always sum to 100', () => {
    const shares = categoryShares([
      { category: 'a', totalSen: 1 },
      { category: 'b', totalSen: 1 },
      { category: 'c', totalSen: 1 },
    ]);
    expect(shares.reduce((acc, s) => acc + s.percent, 0)).toBe(100);
    expect(categoryShares([]).length).toBe(0);
  });
  it('percent change', () => {
    expect(percentChange(1000, 1500)).toBe(50);
    expect(percentChange(0, 1500)).toBeNull();
  });
});

describe('bill recurrence (mirrors SQL next_bill_due)', () => {
  it('clamps month-end and restores the anchor day', () => {
    expect(nextDueDate('2026-01-31', 'MONTHLY', null)).toBe('2026-02-28');
    expect(nextDueDate('2026-02-28', 'MONTHLY', null, 31)).toBe('2026-03-31');
    expect(nextDueDate('2028-01-31', 'MONTHLY', null)).toBe('2028-02-29');
  });
  it('handles weekly, yearly, custom and one-off bills', () => {
    expect(nextDueDate('2026-12-29', 'WEEKLY', null)).toBe('2027-01-05');
    expect(nextDueDate('2028-02-29', 'YEARLY', null)).toBe('2029-02-28');
    expect(nextDueDate('2026-12-01', 'CUSTOM', 10)).toBe('2026-12-11');
    expect(nextDueDate('2026-12-01', 'NONE', null)).toBeNull();
  });
  it('computes status relative to today', () => {
    expect(billStatus('2026-12-06', '2026-12-07', true)).toBe('overdue');
    expect(billStatus('2026-12-07', '2026-12-07', true)).toBe('due_today');
    expect(billStatus('2026-12-10', '2026-12-07', true)).toBe('due_soon');
    expect(billStatus('2026-12-20', '2026-12-07', true)).toBe('upcoming');
    expect(billStatus('2026-12-01', '2026-12-07', false)).toBe('completed');
  });
  it('lists due dates in a range', () => {
    expect(dueDatesInRange('2026-01-31', 'MONTHLY', null, '2026-02-01', '2026-04-30')).toEqual([
      '2026-02-28',
      '2026-03-31',
      '2026-04-30',
    ]);
  });
});

describe('Asia/Kuala_Lumpur date handling', () => {
  it('converts instants to KL dates across the UTC day boundary', () => {
    // 2026-12-07 17:30 UTC is 2026-12-08 01:30 in KL
    expect(klDateOf('2026-12-07T17:30:00Z')).toBe('2026-12-08');
    expect(klTimeOf('2026-12-07T17:30:00Z')).toBe('01:30');
    expect(todayKL(Date.parse('2026-12-07T15:59:59Z'))).toBe('2026-12-07');
    expect(todayKL(Date.parse('2026-12-07T16:00:00Z'))).toBe('2026-12-08');
  });
  it('converts KL wall-clock to UTC ISO', () => {
    expect(klToISO('2026-12-08', '08:00')).toBe('2026-12-08T00:00:00.000Z');
    expect(klToISO('2026-01-01', '00:00')).toBe('2025-12-31T16:00:00.000Z');
  });
  it('computes weeks and grids (Monday first)', () => {
    expect(dayOfWeek('2026-12-07')).toBe(1); // Monday
    expect(startOfWeek('2026-12-13')).toBe('2026-12-07');
    const grid = monthGrid('2026-12-15');
    expect(grid).toHaveLength(42);
    expect(grid[0]).toBe('2026-11-30');
    expect(addMonths('2026-03-31', -1)).toBe('2026-02-28');
  });
});

describe('calendar recurrence expansion', () => {
  const base: CalendarEventRow = {
    id: 'e1',
    family_id: 'f',
    title: 'Family dinner',
    description: null,
    location: null,
    starts_at: klToISO('2026-12-01', '20:00'),
    ends_at: klToISO('2026-12-01', '21:30'),
    all_day: false,
    recurrence: 'WEEKLY',
    recurrence_until: '2026-12-22',
    reminder_minutes: [],
    color: null,
    created_by: null,
    created_at: '',
    updated_at: '',
  };

  it('expands weekly events within range and until date, keeping KL local time', () => {
    const occ = expandEvent(base, klToISO('2026-12-01'), klToISO('2027-01-31'));
    expect(occ.map((o) => o.date)).toEqual(['2026-12-01', '2026-12-08', '2026-12-15', '2026-12-22']);
    expect(occ.every((o) => klTimeOf(o.startsAt) === '20:00')).toBe(true);
  });

  it('returns single events only when overlapping the range', () => {
    const single = { ...base, recurrence: 'NONE' as const, recurrence_until: null };
    expect(expandEvent(single, klToISO('2026-12-01'), klToISO('2026-12-02'))).toHaveLength(1);
    expect(expandEvent(single, klToISO('2026-12-05'), klToISO('2026-12-06'))).toHaveLength(0);
  });

  it('monthly events clamp to month end', () => {
    const monthly = { ...base, starts_at: klToISO('2026-01-31', '09:00'), ends_at: klToISO('2026-01-31', '10:00'), recurrence: 'MONTHLY' as const, recurrence_until: null };
    const occ = expandEvent(monthly, klToISO('2026-02-01'), klToISO('2026-03-31', '23:59'));
    expect(occ.map((o) => o.date)).toEqual(['2026-02-28', '2026-03-31']);
  });
});
