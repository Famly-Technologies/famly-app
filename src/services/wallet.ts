import { AppError, unwrap, unwrapOne } from '@/lib/errors';
import { endOfMonth, startOfMonth } from '@/lib/dates';
import { supabase } from '@/lib/supabase';
import type { BudgetRow, Database, WalletTransactionRow, WalletTxType } from '@/types/database';

type TxInsert = Database['public']['Tables']['wallet_transactions']['Insert'];
type TxUpdate = Database['public']['Tables']['wallet_transactions']['Update'];

export interface WalletFilters {
  month?: string | null;
  type?: WalletTxType | null;
  category?: string | null;
}

export async function listTransactions(familyId: string, filters: WalletFilters, limit = 300): Promise<WalletTransactionRow[]> {
  let q = supabase.from('wallet_transactions').select('*').eq('family_id', familyId);
  if (filters.month) q = q.gte('occurred_on', startOfMonth(filters.month)).lte('occurred_on', endOfMonth(filters.month));
  if (filters.type) q = q.eq('type', filters.type);
  if (filters.category) q = q.eq('category', filters.category);
  return unwrap(await q.order('occurred_on', { ascending: false }).order('created_at', { ascending: false }).limit(limit));
}

export async function getTransaction(familyId: string, id: string): Promise<WalletTransactionRow> {
  const row = unwrap(await supabase.from('wallet_transactions').select('*').eq('family_id', familyId).eq('id', id).maybeSingle());
  if (!row) throw new AppError('NOT_FOUND');
  return row;
}

export async function createTransaction(input: TxInsert): Promise<WalletTransactionRow> {
  return unwrapOne(await supabase.from('wallet_transactions').insert(input).select('*').single());
}

export async function updateTransaction(id: string, patch: TxUpdate): Promise<void> {
  const rows = unwrap(await supabase.from('wallet_transactions').update(patch).eq('id', id).select('id'));
  if (rows.length === 0) throw new AppError('FORBIDDEN');
}

export async function deleteTransaction(id: string): Promise<void> {
  const rows = unwrap(await supabase.from('wallet_transactions').delete().eq('id', id).select('id'));
  if (rows.length === 0) throw new AppError('FORBIDDEN');
}

export async function getTotals(familyId: string) {
  const rows = unwrap(await supabase.rpc('wallet_totals', { p_family_id: familyId }));
  return rows[0] ?? { income_sen: 0, expense_sen: 0, balance_sen: 0 };
}

export async function getMonthlySummary(familyId: string, months: number) {
  return unwrap(await supabase.rpc('wallet_monthly_summary', { p_family_id: familyId, p_months: months }));
}

export async function getCategoryBreakdown(familyId: string, month: string) {
  return unwrap(await supabase.rpc('wallet_category_breakdown', { p_family_id: familyId, p_month: month }));
}

// ---------------------------------------------------------------- budgets
export async function listBudgets(familyId: string): Promise<BudgetRow[]> {
  return unwrap(await supabase.from('budgets').select('*').eq('family_id', familyId).order('category'));
}

export async function upsertBudget(input: {
  familyId: string;
  id: string | null;
  category: string;
  limitSen: number;
  alertThresholdPct: number;
}): Promise<void> {
  if (input.id) {
    const rows = unwrap(
      await supabase
        .from('budgets')
        .update({ monthly_limit_sen: input.limitSen, alert_threshold_pct: input.alertThresholdPct })
        .eq('id', input.id)
        .select('id'),
    );
    if (rows.length === 0) throw new AppError('FORBIDDEN');
    return;
  }
  unwrap(
    await supabase.from('budgets').insert({
      family_id: input.familyId,
      category: input.category,
      monthly_limit_sen: input.limitSen,
      alert_threshold_pct: input.alertThresholdPct,
    }),
  );
}

export async function deleteBudget(id: string): Promise<void> {
  const rows = unwrap(await supabase.from('budgets').delete().eq('id', id).select('id'));
  if (rows.length === 0) throw new AppError('FORBIDDEN');
}
