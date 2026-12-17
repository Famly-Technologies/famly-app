import { z } from 'zod';

import { isDateString } from './dates';
import { MAX_AMOUNT_SEN, parseMoneyToSen } from './money';

/**
 * Form validation schemas. Error messages are i18n keys (validation.*), which
 * FormField translates. All server constraints are re-checked in Postgres.
 */

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export const emailField = z
  .string()
  .trim()
  .min(1, { error: 'validation.required' })
  .max(254, { error: 'validation.tooLong' })
  .regex(EMAIL_RE, { error: 'validation.email' });

export const passwordField = z
  .string()
  .min(8, { error: 'validation.passwordLength' })
  .max(72, { error: 'validation.tooLong' })
  .regex(/[A-Za-z]/, { error: 'validation.passwordStrength' })
  .regex(/\d/, { error: 'validation.passwordStrength' });

const requiredText = (max: number) =>
  z.string().trim().min(1, { error: 'validation.required' }).max(max, { error: 'validation.tooLong' });

const optionalText = (max: number) => z.string().trim().max(max, { error: 'validation.tooLong' });

/** Money typed as text, validated to a positive sen amount. */
export const moneyField = z
  .string()
  .trim()
  .min(1, { error: 'validation.required' })
  .refine((v) => parseMoneyToSen(v) !== null, { error: 'validation.amount' })
  .refine((v) => (parseMoneyToSen(v) ?? 0) > 0, { error: 'validation.amountPositive' })
  .refine((v) => (parseMoneyToSen(v) ?? 0) <= MAX_AMOUNT_SEN, { error: 'validation.amountTooLarge' });

export const optionalMoneyField = z
  .string()
  .trim()
  .refine((v) => v === '' || parseMoneyToSen(v) !== null, { error: 'validation.amount' });

export const dateField = z.string().refine(isDateString, { error: 'validation.date' });

export const timeField = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, { error: 'validation.time' });

const categoryField = z.string().regex(/^[a-z_]{1,32}$/, { error: 'validation.required' });

// ---------------------------------------------------------------------------
export const signInSchema = z.object({
  email: emailField,
  password: z.string().min(1, { error: 'validation.required' }),
});
export type SignInValues = z.infer<typeof signInSchema>;

export const signUpSchema = z
  .object({
    fullName: requiredText(80),
    email: emailField,
    password: passwordField,
    confirmPassword: z.string(),
    acceptTerms: z.boolean().refine((v) => v, { error: 'validation.acceptTerms' }),
  })
  .refine((v) => v.password === v.confirmPassword, {
    error: 'validation.passwordMismatch',
    path: ['confirmPassword'],
  });
export type SignUpValues = z.infer<typeof signUpSchema>;

export const forgotPasswordSchema = z.object({ email: emailField });
export type ForgotPasswordValues = z.infer<typeof forgotPasswordSchema>;

export const resetPasswordSchema = z
  .object({ password: passwordField, confirmPassword: z.string() })
  .refine((v) => v.password === v.confirmPassword, {
    error: 'validation.passwordMismatch',
    path: ['confirmPassword'],
  });
export type ResetPasswordValues = z.infer<typeof resetPasswordSchema>;

export const profileSchema = z.object({
  fullName: requiredText(80),
  preferredLanguage: z.enum(['en', 'ms']),
  currency: z.string().regex(/^[A-Z]{3}$/),
  timezone: z.string().min(1),
});
export type ProfileValues = z.infer<typeof profileSchema>;

export const familySchema = z.object({ name: requiredText(60) });
export type FamilyValues = z.infer<typeof familySchema>;

export const inviteCodeSchema = z.object({
  code: z
    .string()
    .transform((v) => v.toUpperCase().replace(/[^A-Z0-9]/g, ''))
    .pipe(z.string().regex(/^[A-HJ-NP-Z2-9]{10}$/, { error: 'validation.inviteCode' })),
});
export type InviteCodeValues = z.input<typeof inviteCodeSchema>;

// ---------------------------------------------------------------------------
export const expenseSchema = z
  .object({
    title: requiredText(100),
    amount: moneyField,
    category: categoryField,
    expenseDate: dateField,
    notes: optionalText(1000),
    paidBy: z.string().min(1, { error: 'validation.required' }),
    splitType: z.enum(['EQUAL', 'CUSTOM']),
    participantIds: z.array(z.string()).min(1, { error: 'validation.participants' }),
    customShares: z.record(z.string(), z.string()),
    recordInWallet: z.boolean(),
  })
  .superRefine((v, ctx) => {
    if (v.splitType !== 'CUSTOM') return;
    const amount = parseMoneyToSen(v.amount);
    let total = 0;
    for (const id of v.participantIds) {
      const share = parseMoneyToSen(v.customShares[id] ?? '');
      if (share === null) {
        ctx.addIssue({ code: 'custom', message: 'validation.amount', path: ['customShares', id] });
        return;
      }
      total += share;
    }
    if (amount !== null && total !== amount) {
      ctx.addIssue({ code: 'custom', message: 'validation.splitMismatch', path: ['customShares'] });
    }
  });
export type ExpenseValues = z.infer<typeof expenseSchema>;

export const settlementSchema = z.object({ amount: moneyField, note: optionalText(300) });
export type SettlementValues = z.infer<typeof settlementSchema>;

export const walletTxSchema = z.object({
  type: z.enum(['INCOME', 'EXPENSE']),
  amount: moneyField,
  category: categoryField,
  description: requiredText(120),
  occurredOn: dateField,
  memberId: z.string().nullable(),
  notes: optionalText(1000),
});
export type WalletTxValues = z.infer<typeof walletTxSchema>;

export const budgetSchema = z.object({
  category: categoryField,
  limit: moneyField,
  alertThresholdPct: z.number().int().min(1).max(100),
});
export type BudgetValues = z.infer<typeof budgetSchema>;

export const goalSchema = z
  .object({
    name: requiredText(60),
    icon: z.string().regex(/^[a-z][a-z-]{0,31}$/, { error: 'validation.required' }),
    target: moneyField,
    hasTargetDate: z.boolean(),
    targetDate: dateField,
    notes: optionalText(500),
  });
export type GoalValues = z.infer<typeof goalSchema>;

export const goalEntrySchema = z.object({
  kind: z.enum(['DEPOSIT', 'WITHDRAW']),
  amount: moneyField,
  memberId: z.string().nullable(),
  date: dateField,
  note: optionalText(200),
});
export type GoalEntryValues = z.infer<typeof goalEntrySchema>;

export const billSchema = z
  .object({
    name: requiredText(80),
    provider: optionalText(80),
    amount: moneyField,
    category: categoryField,
    recurrence: z.enum(['NONE', 'WEEKLY', 'MONTHLY', 'YEARLY', 'CUSTOM']),
    intervalDays: z.string(),
    nextDueDate: dateField,
    assignedTo: z.string().nullable(),
    remindersEnabled: z.boolean(),
    reminderDaysBefore: z.number().int().min(0).max(14),
    notes: optionalText(1000),
  })
  .superRefine((v, ctx) => {
    if (v.recurrence !== 'CUSTOM') return;
    const n = Number(v.intervalDays);
    if (!/^\d+$/.test(v.intervalDays) || n < 1 || n > 365) {
      ctx.addIssue({ code: 'custom', message: 'validation.intervalDays', path: ['intervalDays'] });
    }
  });
export type BillValues = z.infer<typeof billSchema>;

export const billPaymentSchema = z.object({
  amount: moneyField,
  paidOn: dateField,
  note: optionalText(300),
  recordInWallet: z.boolean(),
});
export type BillPaymentValues = z.infer<typeof billPaymentSchema>;

export const shoppingListSchema = z.object({ name: requiredText(60) });
export type ShoppingListValues = z.infer<typeof shoppingListSchema>;

export const shoppingItemSchema = z.object({
  name: requiredText(80),
  quantity: z
    .string()
    .regex(/^\d{1,4}$/, { error: 'validation.quantity' })
    .refine((v) => Number(v) >= 1, { error: 'validation.quantity' }),
  unit: optionalText(16),
  estimatedPrice: optionalMoneyField,
  category: categoryField,
  assignedTo: z.string().nullable(),
  notes: optionalText(500),
});
export type ShoppingItemValues = z.infer<typeof shoppingItemSchema>;

export const eventSchema = z
  .object({
    title: requiredText(100),
    description: optionalText(1000),
    location: optionalText(160),
    date: dateField,
    startTime: timeField,
    endDate: dateField,
    endTime: timeField,
    allDay: z.boolean(),
    recurrence: z.enum(['NONE', 'DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY']),
    recurrenceUntil: z.string().nullable(),
    reminderMinutes: z.array(z.number().int()).max(3),
    participantIds: z.array(z.string()),
    color: z.string().nullable(),
  })
  .superRefine((v, ctx) => {
    const start = `${v.date}T${v.allDay ? '00:00' : v.startTime}`;
    const end = `${v.endDate}T${v.allDay ? '23:59' : v.endTime}`;
    if (end < start) {
      ctx.addIssue({ code: 'custom', message: 'validation.endBeforeStart', path: ['endTime'] });
    }
    if (v.recurrenceUntil && (!isDateString(v.recurrenceUntil) || v.recurrenceUntil < v.date)) {
      ctx.addIssue({ code: 'custom', message: 'validation.recurrenceUntil', path: ['recurrenceUntil'] });
    }
  });
export type EventValues = z.infer<typeof eventSchema>;

// ---------------------------------------------------------------------------
// Feedback
// ---------------------------------------------------------------------------
export const feedbackSchema = z.object({
  category: z.enum(['idea', 'bug', 'other']),
  rating: z.number().int().min(1).max(5).nullable(),
  message: requiredText(2000),
});
export type FeedbackValues = z.infer<typeof feedbackSchema>;
