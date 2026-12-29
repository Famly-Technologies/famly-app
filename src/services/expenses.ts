import { AppError, unwrap } from '@/lib/errors';
import { endOfMonth, startOfMonth } from '@/lib/dates';
import { supabase } from '@/lib/supabase';
import type { ExpenseParticipantRow, ExpenseRow, ExpenseSettlementRow, MemberBalanceRow, SplitType } from '@/types/database';

export interface ExpenseFilters {
  month?: string | null; // YYYY-MM-DD within the month
  category?: string | null;
  paidBy?: string | null;
  status?: 'pending' | 'settled' | null;
}

export interface ExpenseListItem extends ExpenseRow {
  participants: ExpenseParticipantRow[];
}

export async function listExpenses(familyId: string, filters: ExpenseFilters, limit = 200): Promise<ExpenseListItem[]> {
  let q = supabase.from('expenses').select('*').eq('family_id', familyId);
  if (filters.month) q = q.gte('expense_date', startOfMonth(filters.month)).lte('expense_date', endOfMonth(filters.month));
  if (filters.category) q = q.eq('category', filters.category);
  if (filters.paidBy) q = q.eq('paid_by', filters.paidBy);
  if (filters.status) q = q.eq('is_settled', filters.status === 'settled');
  const expenses = unwrap(await q.order('expense_date', { ascending: false }).order('created_at', { ascending: false }).limit(limit));
  if (expenses.length === 0) return [];
  const participants = unwrap(
    await supabase
      .from('expense_participants')
      .select('*')
      .in(
        'expense_id',
        expenses.map((e) => e.id),
      ),
  );
  const byExpense = new Map<string, ExpenseParticipantRow[]>();
  for (const p of participants) {
    const list = byExpense.get(p.expense_id) ?? [];
    list.push(p);
    byExpense.set(p.expense_id, list);
  }
  return expenses.map((e) => ({ ...e, participants: (byExpense.get(e.id) ?? []).sort((a, b) => a.position - b.position) }));
}

export interface ExpenseDetail {
  expense: ExpenseRow;
  participants: ExpenseParticipantRow[];
  settlements: ExpenseSettlementRow[];
  walletLinked: boolean;
}

export async function getExpense(familyId: string, id: string): Promise<ExpenseDetail> {
  const expense = unwrap(await supabase.from('expenses').select('*').eq('family_id', familyId).eq('id', id).maybeSingle());
  if (!expense) throw new AppError('NOT_FOUND');
  const [participants, settlements, wallet] = await Promise.all([
    supabase.from('expense_participants').select('*').eq('expense_id', id).order('position'),
    supabase.from('expense_settlements').select('*').eq('expense_id', id).order('settled_at', { ascending: false }),
    supabase.from('wallet_transactions').select('id').eq('expense_id', id).maybeSingle(),
  ]);
  return {
    expense,
    participants: unwrap(participants),
    settlements: unwrap(settlements),
    // Wallet rows are hidden by RLS for members without finance visibility.
    walletLinked: !!unwrap(wallet),
  };
}

export interface SaveExpenseInput {
  familyId: string;
  expenseId: string | null;
  title: string;
  amountSen: number;
  category: string;
  expenseDate: string;
  notes: string;
  paidBy: string;
  splitType: SplitType;
  participants: { userId: string; shareSen?: number }[];
  recordInWallet: boolean;
}

export async function saveExpense(input: SaveExpenseInput): Promise<string> {
  return unwrap(
    await supabase.rpc('save_expense', {
      p_family_id: input.familyId,
      p_expense_id: input.expenseId,
      p_title: input.title.trim(),
      p_amount_sen: input.amountSen,
      p_category: input.category,
      p_expense_date: input.expenseDate,
      p_notes: input.notes.trim() || null,
      p_paid_by: input.paidBy,
      p_split_type: input.splitType,
      p_participants: input.participants.map((p) =>
        input.splitType === 'CUSTOM' ? { user_id: p.userId, share_sen: p.shareSen ?? 0 } : { user_id: p.userId },
      ),
      p_record_in_wallet: input.recordInWallet,
    }),
  );
}

export async function deleteExpense(id: string): Promise<void> {
  const rows = unwrap(await supabase.from('expenses').delete().eq('id', id).select('id'));
  if (rows.length === 0) throw new AppError('FORBIDDEN');
}

export async function recordSettlement(participantId: string, amountSen: number, clientRef: string, note: string | null) {
  return unwrap(
    await supabase.rpc('record_settlement', {
      p_participant_id: participantId,
      p_amount_sen: amountSen,
      p_client_ref: clientRef,
      p_note: note,
    }),
  );
}

export async function deleteSettlement(id: string): Promise<void> {
  unwrap(await supabase.rpc('delete_settlement', { p_settlement_id: id }));
}

export async function settleAllBetween(familyId: string, debtor: string, creditor: string, clientRef: string) {
  return unwrap(
    await supabase.rpc('settle_all_between', {
      p_family_id: familyId,
      p_debtor: debtor,
      p_creditor: creditor,
      p_client_ref: clientRef,
    }),
  );
}

export async function getBalances(familyId: string): Promise<MemberBalanceRow[]> {
  return unwrap(await supabase.from('member_balances').select('*').eq('family_id', familyId));
}
