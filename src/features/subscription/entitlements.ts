import { z } from 'zod';

import type { SubscriptionPlan, SubscriptionRow } from '@/types/database';

/**
 * Entitlements are computed by the database (public.family_entitlements) from
 * the server-written subscriptions table. The client only READS them to adapt
 * the UI; limits are enforced by triggers/RLS regardless of what the UI does.
 * Keep FALLBACK values in sync with the SQL function.
 */

export const entitlementsSchema = z.object({
  plan: z.enum(['FREE', 'PLUS']),
  max_members: z.number().int().positive(),
  max_active_shopping_lists: z.number().int().positive(),
  history_months: z.number().int().positive().nullable(),
  max_budgets: z.number().int().positive(),
  max_event_reminders: z.number().int().positive(),
  advanced_insights: z.boolean(),
  insight_months: z.number().int().positive(),
  // Older servers omit the flag: default to the safe value.
  savings_goals: z.boolean().default(false),
});

export type Entitlements = z.infer<typeof entitlementsSchema>;

export const PLAN_ENTITLEMENTS: Record<SubscriptionPlan, Entitlements> = {
  FREE: {
    plan: 'FREE',
    max_members: 5,
    max_active_shopping_lists: 1,
    history_months: 6,
    max_budgets: 3,
    max_event_reminders: 1,
    advanced_insights: false,
    insight_months: 3,
    savings_goals: false,
  },
  PLUS: {
    plan: 'PLUS',
    max_members: 15,
    max_active_shopping_lists: 50,
    history_months: null,
    max_budgets: 50,
    max_event_reminders: 3,
    advanced_insights: true,
    insight_months: 12,
    savings_goals: true,
  },
};

/** Parse the RPC payload; anything unexpected degrades safely to FREE. */
export function parseEntitlements(payload: unknown): Entitlements {
  const parsed = entitlementsSchema.safeParse(payload);
  return parsed.success ? parsed.data : PLAN_ENTITLEMENTS.FREE;
}

export type LimitKey = 'members' | 'shoppingLists' | 'budgets' | 'eventReminders';

export function limitFor(e: Entitlements, key: LimitKey): number {
  switch (key) {
    case 'members':
      return e.max_members;
    case 'shoppingLists':
      return e.max_active_shopping_lists;
    case 'budgets':
      return e.max_budgets;
    case 'eventReminders':
      return e.max_event_reminders;
  }
}

/** Whether one more item can be added given the current count. */
export function canAddMore(e: Entitlements, key: LimitKey, currentCount: number): boolean {
  return currentCount < limitFor(e, key);
}

export type PlanFeature = 'multipleShoppingLists' | 'advancedInsights' | 'extendedHistory' | 'advancedBudgets' | 'premiumReminders' | 'savingsGoals';

export function hasFeature(e: Entitlements, feature: PlanFeature): boolean {
  switch (feature) {
    case 'multipleShoppingLists':
      return e.max_active_shopping_lists > 1;
    case 'advancedInsights':
      return e.advanced_insights;
    case 'extendedHistory':
      return e.history_months === null;
    case 'advancedBudgets':
      return e.max_budgets > PLAN_ENTITLEMENTS.FREE.max_budgets;
    case 'premiumReminders':
      return e.max_event_reminders > 1;
    case 'savingsGoals':
      return e.savings_goals;
  }
}

/** Display state for a subscription row (null row = free). */
export function subscriptionDisplayState(
  sub: Pick<SubscriptionRow, 'plan' | 'status' | 'current_period_end' | 'will_renew'> | null,
  now: Date = new Date(),
): 'free' | 'active' | 'cancelling' | 'expired' {
  if (!sub || sub.plan === 'FREE') {
    return sub && sub.status === 'EXPIRED' ? 'expired' : 'free';
  }
  const end = sub.current_period_end ? new Date(sub.current_period_end) : null;
  const live = ['ACTIVE', 'TRIALING', 'GRACE'].includes(sub.status) && (end === null || end > now);
  if (!live) return 'expired';
  return sub.will_renew ? 'active' : 'cancelling';
}

export const PLUS_PRICING = {
  MONTHLY: { priceSen: 1290, productId: 'famly_plus_monthly' },
  YEARLY: { priceSen: 9990, productId: 'famly_plus_yearly' },
} as const;

export interface PlanPricesSen {
  monthlySen: number;
  yearlySen: number;
}

/** Web Billing prices. Store builds use the prices the store reports instead. */
export const WEB_PRICES: PlanPricesSen = { monthlySen: PLUS_PRICING.MONTHLY.priceSen, yearlySen: PLUS_PRICING.YEARLY.priceSen };

/** The yearly plan against paying monthly for 12 months, in sen. */
export function yearlyComparison({ monthlySen, yearlySen }: PlanPricesSen = WEB_PRICES) {
  const twelveMonthsSen = monthlySen * 12;
  return {
    twelveMonthsSen,
    savingSen: twelveMonthsSen - yearlySen,
    perMonthSen: Math.round(yearlySen / 12),
  };
}

/** Yearly saving vs 12 monthly payments, as an integer percent. */
export function yearlySavingsPercent(prices: PlanPricesSen = WEB_PRICES): number {
  const { twelveMonthsSen, savingSen } = yearlyComparison(prices);
  return Math.round((savingSen * 100) / twelveMonthsSen);
}
