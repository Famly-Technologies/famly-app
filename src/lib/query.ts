import { QueryClient } from '@tanstack/react-query';

import { AppError } from './errors';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      gcTime: 10 * 60_000,
      retry: (count, error) => {
        if (error instanceof AppError && ['FORBIDDEN', 'NOT_FOUND', 'NOT_AUTHENTICATED'].includes(error.code)) return false;
        return count < 2;
      },
    },
    mutations: { retry: false },
  },
});

/** Centralised query keys. Every family-scoped key starts with the family id. */
export const qk = {
  session: ['session'] as const,
  profile: (userId: string) => ['profile', userId] as const,
  /** All families the user belongs to (MyFamily[]). */
  membership: (userId: string) => ['membership', userId] as const,
  activeFamily: (userId: string) => ['activeFamily', userId] as const,
  family: (familyId: string) => ['family', familyId] as const,
  members: (familyId: string) => [familyId, 'members'] as const,
  subscription: (familyId: string) => [familyId, 'subscription'] as const,
  entitlements: (familyId: string) => [familyId, 'entitlements'] as const,
  invitations: (familyId: string) => [familyId, 'invitations'] as const,
  transfers: (familyId: string) => [familyId, 'transfers'] as const,
  activity: (familyId: string, limit: number) => [familyId, 'activity', limit] as const,
  expenses: (familyId: string, filters?: unknown) => [familyId, 'expenses', filters ?? {}] as const,
  expense: (familyId: string, id: string) => [familyId, 'expenses', 'detail', id] as const,
  balances: (familyId: string) => [familyId, 'expenses', 'balances'] as const,
  wallet: (familyId: string, filters?: unknown) => [familyId, 'wallet', filters ?? {}] as const,
  walletTotals: (familyId: string) => [familyId, 'wallet', 'totals'] as const,
  walletMonthly: (familyId: string, months: number) => [familyId, 'wallet', 'monthly', months] as const,
  walletBreakdown: (familyId: string, month: string) => [familyId, 'wallet', 'breakdown', month] as const,
  budgets: (familyId: string) => [familyId, 'budgets'] as const,
  goals: (familyId: string) => [familyId, 'goals'] as const,
  goalEntries: (familyId: string, goalId?: string) => [familyId, 'goals', 'entries', goalId ?? 'all'] as const,
  bills: (familyId: string) => [familyId, 'bills'] as const,
  bill: (familyId: string, id: string) => [familyId, 'bills', 'detail', id] as const,
  billPayments: (familyId: string, billId?: string) => [familyId, 'bills', 'payments', billId ?? 'all'] as const,
  shoppingLists: (familyId: string) => [familyId, 'shopping', 'lists'] as const,
  shoppingItems: (familyId: string, listId: string) => [familyId, 'shopping', 'items', listId] as const,
  shoppingSummary: (familyId: string) => [familyId, 'shopping', 'summary'] as const,
  events: (familyId: string) => [familyId, 'events'] as const,
  event: (familyId: string, id: string) => [familyId, 'events', 'detail', id] as const,
  notificationPrefs: (userId: string) => ['notificationPrefs', userId] as const,
  avatarUrl: (bucket: string, path: string) => ['signedUrl', bucket, path] as const,
};
