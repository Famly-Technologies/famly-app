import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';

import { addDays, klToISO, todayKL } from '@/lib/dates';
import { qk } from '@/lib/query';
import { useCurrentFamily, useFamily } from '@/providers/FamilyProvider';
import { listBills, listPayments } from '@/services/bills';
import { listEvents } from '@/services/calendar';
import { getBalances, listExpenses, type ExpenseFilters } from '@/services/expenses';
import { listGoalEntries, listGoals } from '@/services/goals';
import { getActivity, getPendingTransfer, listInvitations } from '@/services/family';
import { getNotificationPrefs } from '@/services/profile';
import { listActiveItems, listLists } from '@/services/shopping';
import { getCategoryBreakdown, getMonthlySummary, getTotals, listBudgets, listTransactions, type WalletFilters } from '@/services/wallet';

/**
 * Read hooks for family-scoped data. All keys start with the family id so a
 * single invalidation (realtime or after a mutation) refreshes everything that
 * depends on a module.
 */

export function useInvalidate() {
  const client = useQueryClient();
  const { family } = useFamily();
  return useCallback(
    (...scopes: string[]) =>
      Promise.all(scopes.map((s) => client.invalidateQueries({ queryKey: family ? [family.id, s] : [s] }))).then(() => undefined),
    [client, family],
  );
}

export function useExpenses(filters: ExpenseFilters) {
  const { familyId } = useCurrentFamily();
  return useQuery({ queryKey: qk.expenses(familyId, filters), queryFn: () => listExpenses(familyId, filters) });
}

export function useBalances() {
  const { familyId } = useCurrentFamily();
  return useQuery({ queryKey: qk.balances(familyId), queryFn: () => getBalances(familyId) });
}

export function useWalletTransactions(filters: WalletFilters, enabled = true) {
  const { familyId } = useCurrentFamily();
  return useQuery({ queryKey: qk.wallet(familyId, filters), queryFn: () => listTransactions(familyId, filters), enabled });
}

export function useWalletTotals(enabled = true) {
  const { familyId } = useCurrentFamily();
  return useQuery({ queryKey: qk.walletTotals(familyId), queryFn: () => getTotals(familyId), enabled });
}

export function useWalletMonthly(months: number, enabled = true) {
  const { familyId } = useCurrentFamily();
  return useQuery({ queryKey: qk.walletMonthly(familyId, months), queryFn: () => getMonthlySummary(familyId, months), enabled });
}

export function useWalletBreakdown(month: string, enabled = true) {
  const { familyId } = useCurrentFamily();
  return useQuery({ queryKey: qk.walletBreakdown(familyId, month), queryFn: () => getCategoryBreakdown(familyId, month), enabled });
}

export function useBudgets(enabled = true) {
  const { familyId } = useCurrentFamily();
  return useQuery({ queryKey: qk.budgets(familyId), queryFn: () => listBudgets(familyId), enabled });
}

export function useGoals(enabled = true) {
  const { familyId } = useCurrentFamily();
  return useQuery({ queryKey: qk.goals(familyId), queryFn: () => listGoals(familyId), enabled });
}

/** Entries for one goal, or for every goal in the family when goalId is omitted. */
export function useGoalEntries(goalId?: string, enabled = true) {
  const { familyId } = useCurrentFamily();
  return useQuery({ queryKey: qk.goalEntries(familyId, goalId), queryFn: () => listGoalEntries(familyId, goalId), enabled });
}

export function useBills() {
  const { familyId } = useCurrentFamily();
  return useQuery({ queryKey: qk.bills(familyId), queryFn: () => listBills(familyId) });
}

export function useBillPayments(billId?: string, from?: string) {
  const { familyId } = useCurrentFamily();
  return useQuery({
    queryKey: [...qk.billPayments(familyId, billId), from ?? ''],
    queryFn: () => listPayments(familyId, { billId, from }),
  });
}

export function useShoppingLists() {
  const { familyId } = useCurrentFamily();
  return useQuery({ queryKey: qk.shoppingLists(familyId), queryFn: () => listLists(familyId) });
}

export function useShoppingSummary() {
  const { familyId } = useCurrentFamily();
  const lists = useShoppingLists();
  const activeIds = (lists.data ?? []).filter((l) => !l.archived_at).map((l) => l.id);
  return useQuery({
    queryKey: [...qk.shoppingSummary(familyId), activeIds.join(',')],
    enabled: lists.isSuccess,
    queryFn: () => listActiveItems(familyId, activeIds),
  });
}

/**
 * Events relevant from `fromDate` (default: 60 days ago) onward. Recurring
 * events are always loaded and expanded client-side.
 */
export function useEvents(fromDate?: string) {
  const { familyId } = useCurrentFamily();
  const from = fromDate ?? addDays(todayKL(), -60);
  return useQuery({ queryKey: [...qk.events(familyId), from], queryFn: () => listEvents(familyId, klToISO(from)) });
}

export function useActivity(limit = 20) {
  const { familyId } = useCurrentFamily();
  return useQuery({ queryKey: qk.activity(familyId, limit), queryFn: () => getActivity(familyId, limit) });
}

export function useInvitations(enabled: boolean) {
  const { familyId } = useCurrentFamily();
  return useQuery({ queryKey: qk.invitations(familyId), queryFn: () => listInvitations(familyId), enabled });
}

export function usePendingTransfer() {
  const { familyId } = useCurrentFamily();
  return useQuery({ queryKey: qk.transfers(familyId), queryFn: () => getPendingTransfer(familyId) });
}

export function useNotificationPrefs() {
  const { userId } = useFamily();
  return useQuery({
    queryKey: qk.notificationPrefs(userId ?? ''),
    enabled: !!userId,
    queryFn: () => getNotificationPrefs(userId as string),
  });
}
