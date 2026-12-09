import { contributionsByMember, goalIcon, goalProgress, savedTotal } from '@/features/goals/progress';
import { parseEntitlements, PLAN_ENTITLEMENTS, hasFeature } from '@/features/subscription/entitlements';

const e = (amount_sen: number, entry_date: string, member_id: string | null = 'a') => ({ amount_sen, entry_date, member_id });

describe('savings goal progress', () => {
  const today = '2026-12-08';

  it('sums deposits and withdrawals in sen', () => {
    expect(savedTotal([e(10000, '2026-12-01'), e(-2500, '2026-12-02')])).toBe(7500);
  });

  it('caps fill and pct once the target is reached', () => {
    const p = goalProgress({ targetSen: 10000, targetDate: null, completedAt: null, entries: [e(12000, '2026-12-01')], today });
    expect(p.reached).toBe(true);
    expect(p.fill).toBe(1);
    expect(p.pct).toBe(100);
    expect(p.remainingSen).toBe(0);
    expect(p.status).toBe('reached');
    expect(p.projectedMonth).toBeNull();
  });

  it('computes months left (incl. current) and monthly amount needed', () => {
    const p = goalProgress({ targetSen: 100000, targetDate: '2027-03-15', completedAt: null, entries: [e(40000, '2026-10-01')], today });
    expect(p.monthsLeft).toBe(4); // Dec, Jan, Feb, Mar
    expect(p.monthlyNeededSen).toBe(15000);
  });

  it('rounds the monthly amount needed up to the next sen', () => {
    const p = goalProgress({ targetSen: 10000, targetDate: '2027-02-01', completedAt: null, entries: [], today });
    expect(p.monthlyNeededSen).toBe(3334);
  });

  it('projects completion from the last three months of saving', () => {
    // 30,000 over Oct–Dec → 10,000/month; 50,000 left → 5 months from Dec.
    const entries = [e(50000, '2026-06-01'), e(10000, '2026-10-05'), e(10000, '2026-11-05'), e(10000, '2026-12-05')];
    const p = goalProgress({ targetSen: 130000, targetDate: '2027-06-30', completedAt: null, entries, today });
    expect(p.avgMonthlySen).toBe(10000);
    expect(p.projectedMonth).toBe('2027-05-01');
    expect(p.status).toBe('onTrack');
  });

  it('flags a goal as behind when the pace misses the target date', () => {
    const entries = [e(3000, '2026-12-01')];
    const p = goalProgress({ targetSen: 100000, targetDate: '2027-01-31', completedAt: null, entries, today });
    expect(p.status).toBe('behind');
  });

  it('has no projection when recent saving is not positive', () => {
    const entries = [e(50000, '2026-01-01'), e(-1000, '2026-12-01')];
    const p = goalProgress({ targetSen: 100000, targetDate: null, completedAt: null, entries, today });
    expect(p.avgMonthlySen).toBeNull();
    expect(p.projectedMonth).toBeNull();
    expect(p.status).toBe('noDeadline');
  });

  it('marks past target dates as overdue and completed goals as completed', () => {
    expect(goalProgress({ targetSen: 1000, targetDate: '2026-11-30', completedAt: null, entries: [], today }).status).toBe('overdue');
    expect(goalProgress({ targetSen: 1000, targetDate: '2026-11-30', completedAt: null, entries: [], today }).monthsLeft).toBe(0);
    expect(goalProgress({ targetSen: 1000, targetDate: null, completedAt: '2026-12-01T00:00:00Z', entries: [], today }).status).toBe('completed');
  });

  it('groups net contributions per member, largest first, dropping zero nets', () => {
    const rows = contributionsByMember([e(5000, '2026-12-01', 'a'), e(9000, '2026-12-01', 'b'), e(-5000, '2026-12-02', 'a'), e(100, '2026-12-02', null)]);
    expect(rows).toEqual([
      { memberId: 'b', netSen: 9000 },
      { memberId: null, netSen: 100 },
    ]);
  });

  it('falls back to a safe icon', () => {
    expect(goalIcon('moon')).toBe('moon');
    expect(goalIcon('not-an-icon')).toBe('wallet');
  });
});

describe('savings goals entitlement', () => {
  it('is Plus-only and defaults to off for older servers', () => {
    expect(hasFeature(PLAN_ENTITLEMENTS.FREE, 'savingsGoals')).toBe(false);
    expect(hasFeature(PLAN_ENTITLEMENTS.PLUS, 'savingsGoals')).toBe(true);
    const { savings_goals: _omit, ...legacy } = PLAN_ENTITLEMENTS.PLUS;
    expect(parseEntitlements(legacy).savings_goals).toBe(false);
  });
});
