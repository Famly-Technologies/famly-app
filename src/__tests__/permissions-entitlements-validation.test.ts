import {
  can,
  canEditExpense,
  canLeaveFamily,
  canRecordSettlement,
  canRemoveMember,
  canViewFinance,
} from '@/features/family/permissions';
import {
  canAddMore,
  hasFeature,
  parseEntitlements,
  PLAN_ENTITLEMENTS,
  subscriptionDisplayState,
  yearlyComparison,
  yearlySavingsPercent,
} from '@/features/subscription/entitlements';
import { toAppError } from '@/lib/errors';
import {
  billSchema,
  eventSchema,
  expenseSchema,
  inviteCodeSchema,
  shoppingItemSchema,
  signUpSchema,
} from '@/lib/validation';

describe('family role permissions', () => {
  it('follows the role matrix', () => {
    expect(can('OWNER', 'family.delete')).toBe(true);
    expect(can('ADMIN', 'family.delete')).toBe(false);
    expect(can('ADMIN', 'family.invite')).toBe(true);
    expect(can('MEMBER', 'family.invite')).toBe(false);
    expect(can('MEMBER', 'family.leave')).toBe(true);
    expect(can('ADMIN', 'family.changeRoles')).toBe(false);
    expect(can(null, 'family.leave')).toBe(false);
  });
  it('restricts member removal by rank', () => {
    expect(canRemoveMember('OWNER', 'ADMIN', false)).toBe(true);
    expect(canRemoveMember('ADMIN', 'MEMBER', false)).toBe(true);
    expect(canRemoveMember('ADMIN', 'ADMIN', false)).toBe(false);
    expect(canRemoveMember('MEMBER', 'MEMBER', false)).toBe(false);
    expect(canRemoveMember('OWNER', 'OWNER', true)).toBe(false);
  });
  it('requires owners to transfer before leaving', () => {
    expect(canLeaveFamily('OWNER', 3)).toEqual({ allowed: false, reason: 'OWNER_MUST_TRANSFER' });
    expect(canLeaveFamily('OWNER', 1).allowed).toBe(true);
    expect(canLeaveFamily('MEMBER', 3).allowed).toBe(true);
  });
  it('expense and settlement permissions', () => {
    const expense = { created_by: 'creator', paid_by: 'payer' };
    expect(canEditExpense('MEMBER', 'creator', expense)).toBe(true);
    expect(canEditExpense('MEMBER', 'payer', expense)).toBe(true);
    expect(canEditExpense('MEMBER', 'other', expense)).toBe(false);
    expect(canEditExpense('ADMIN', 'other', expense)).toBe(true);
    expect(canRecordSettlement('MEMBER', 'debtor', 'debtor', 'payer')).toBe(true);
    expect(canRecordSettlement('MEMBER', 'stranger', 'debtor', 'payer')).toBe(false);
  });
  it('finance visibility', () => {
    expect(canViewFinance('MEMBER', 'ALL_MEMBERS')).toBe(true);
    expect(canViewFinance('MEMBER', 'ADMINS_ONLY')).toBe(false);
    expect(canViewFinance('ADMIN', 'ADMINS_ONLY')).toBe(true);
  });
});

describe('subscription entitlements', () => {
  it('parses server payloads and falls back to FREE', () => {
    expect(parseEntitlements(PLAN_ENTITLEMENTS.PLUS).plan).toBe('PLUS');
    expect(parseEntitlements({ plan: 'PLUS' })).toEqual(PLAN_ENTITLEMENTS.FREE);
    expect(parseEntitlements(null)).toEqual(PLAN_ENTITLEMENTS.FREE);
  });
  it('gates features per plan', () => {
    const free = PLAN_ENTITLEMENTS.FREE;
    const plus = PLAN_ENTITLEMENTS.PLUS;
    expect(canAddMore(free, 'members', 4)).toBe(true);
    expect(canAddMore(free, 'members', 5)).toBe(false);
    expect(canAddMore(free, 'shoppingLists', 1)).toBe(false);
    expect(canAddMore(plus, 'shoppingLists', 1)).toBe(true);
    expect(hasFeature(free, 'advancedInsights')).toBe(false);
    expect(hasFeature(plus, 'advancedInsights')).toBe(true);
    expect(hasFeature(free, 'extendedHistory')).toBe(false);
    expect(hasFeature(plus, 'premiumReminders')).toBe(true);
  });
  it('derives display state from the subscription row', () => {
    const now = new Date('2026-12-07T00:00:00Z');
    expect(subscriptionDisplayState(null, now)).toBe('free');
    expect(
      subscriptionDisplayState({ plan: 'PLUS', status: 'ACTIVE', current_period_end: '2027-01-07T00:00:00Z', will_renew: true }, now),
    ).toBe('active');
    expect(
      subscriptionDisplayState({ plan: 'PLUS', status: 'ACTIVE', current_period_end: '2027-01-07T00:00:00Z', will_renew: false }, now),
    ).toBe('cancelling');
    expect(
      subscriptionDisplayState({ plan: 'PLUS', status: 'ACTIVE', current_period_end: '2026-12-01T00:00:00Z', will_renew: true }, now),
    ).toBe('expired');
  });
  it('computes yearly savings', () => {
    expect(yearlySavingsPercent()).toBe(35);
    expect(yearlyComparison()).toEqual({ twelveMonthsSen: 15480, savingSen: 5490, perMonthSen: 833 });
    // Store builds pass the App Store / Google Play prices.
    const store = { monthlySen: 1490, yearlySen: 9990 };
    expect(yearlyComparison(store)).toEqual({ twelveMonthsSen: 17880, savingSen: 7890, perMonthSen: 833 });
    expect(yearlySavingsPercent(store)).toBe(44);
  });
});

describe('input validation', () => {
  it('validates sign-up', () => {
    const ok = signUpSchema.safeParse({
      fullName: 'Aisyah',
      email: 'aisyah@example.com',
      password: 'secret123',
      confirmPassword: 'secret123',
      acceptTerms: true,
    });
    expect(ok.success).toBe(true);
    const bad = signUpSchema.safeParse({
      fullName: '',
      email: 'nope',
      password: 'short',
      confirmPassword: 'other',
      acceptTerms: false,
    });
    expect(bad.success).toBe(false);
    const messages = bad.success ? [] : bad.error.issues.map((i) => i.message);
    expect(messages).toEqual(expect.arrayContaining(['validation.required', 'validation.email', 'validation.acceptTerms']));
  });

  it('validates custom expense splits', () => {
    const base = {
      title: 'Dinner',
      amount: '100.00',
      category: 'food',
      expenseDate: '2026-12-07',
      notes: '',
      paidBy: 'a',
      splitType: 'CUSTOM' as const,
      participantIds: ['a', 'b'],
      recordInWallet: false,
    };
    expect(expenseSchema.safeParse({ ...base, customShares: { a: '60', b: '40' } }).success).toBe(true);
    const mismatch = expenseSchema.safeParse({ ...base, customShares: { a: '60', b: '30' } });
    expect(mismatch.success).toBe(false);
    expect(expenseSchema.safeParse({ ...base, amount: '0' }).success).toBe(false);
    expect(expenseSchema.safeParse({ ...base, amount: '-5', customShares: {} }).success).toBe(false);
  });

  it('validates bills, items, events and invite codes', () => {
    const bill = {
      name: 'TNB',
      provider: 'Tenaga Nasional',
      amount: '150.20',
      category: 'electricity',
      recurrence: 'CUSTOM' as const,
      intervalDays: '0',
      nextDueDate: '2026-12-31',
      assignedTo: null,
      remindersEnabled: true,
      reminderDaysBefore: 2,
      notes: '',
    };
    expect(billSchema.safeParse(bill).success).toBe(false);
    expect(billSchema.safeParse({ ...bill, intervalDays: '14' }).success).toBe(true);
    expect(billSchema.safeParse({ ...bill, nextDueDate: '2026-02-30', intervalDays: '14' }).success).toBe(false);

    const item = { name: 'Milk', quantity: '2', unit: '', estimatedPrice: '', category: 'dairy', assignedTo: null, notes: '' };
    expect(shoppingItemSchema.safeParse(item).success).toBe(true);
    expect(shoppingItemSchema.safeParse({ ...item, quantity: '0' }).success).toBe(false);
    expect(shoppingItemSchema.safeParse({ ...item, estimatedPrice: '1.999' }).success).toBe(false);

    const event = {
      title: 'Dinner',
      description: '',
      location: '',
      date: '2026-12-07',
      startTime: '20:00',
      endDate: '2026-12-07',
      endTime: '19:00',
      allDay: false,
      recurrence: 'NONE' as const,
      recurrenceUntil: null,
      reminderMinutes: [],
      participantIds: [],
      color: null,
    };
    expect(eventSchema.safeParse(event).success).toBe(false);
    expect(eventSchema.safeParse({ ...event, endTime: '21:00' }).success).toBe(true);

    expect(inviteCodeSchema.safeParse({ code: 'abcd-efgh-23' }).success).toBe(true);
    expect(inviteCodeSchema.safeParse({ code: 'ABCDEFGHI1' }).success).toBe(false); // I and 1 are excluded
  });
});

describe('error mapping', () => {
  it('maps server error codes and postgres errors', () => {
    expect(toAppError({ message: 'MEMBER_LIMIT_REACHED', code: 'P0001' }).code).toBe('MEMBER_LIMIT_REACHED');
    expect(toAppError({ message: 'duplicate key value violates unique constraint "bills_no_duplicates"', code: '23505' }).code).toBe(
      'DUPLICATE_BILL',
    );
    expect(toAppError({ message: 'permission denied for table families', code: '42501' }).code).toBe('FORBIDDEN');
    expect(toAppError({ message: 'Invalid login credentials', code: 'invalid_credentials' }).code).toBe('INVALID_CREDENTIALS');
    expect(toAppError(new TypeError('Network request failed')).code).toBe('NETWORK');
    expect(toAppError('weird').code).toBe('UNKNOWN');
  });
});
