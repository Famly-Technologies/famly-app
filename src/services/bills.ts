import { AppError, unwrap, unwrapOne } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import type { BillPaymentRow, BillRow, Database } from '@/types/database';

type BillInsert = Database['public']['Tables']['bills']['Insert'];
type BillUpdate = Database['public']['Tables']['bills']['Update'];

export async function listBills(familyId: string): Promise<BillRow[]> {
  return unwrap(
    await supabase
      .from('bills')
      .select('*')
      .eq('family_id', familyId)
      .order('is_active', { ascending: false })
      .order('next_due_date', { ascending: true }),
  );
}

export async function getBill(familyId: string, id: string): Promise<BillRow> {
  const row = unwrap(await supabase.from('bills').select('*').eq('family_id', familyId).eq('id', id).maybeSingle());
  if (!row) throw new AppError('NOT_FOUND');
  return row;
}

export async function createBill(input: BillInsert): Promise<BillRow> {
  return unwrapOne(await supabase.from('bills').insert(input).select('*').single());
}

export async function updateBill(id: string, patch: BillUpdate): Promise<void> {
  const rows = unwrap(await supabase.from('bills').update(patch).eq('id', id).select('id'));
  if (rows.length === 0) throw new AppError('FORBIDDEN');
}

export async function deleteBill(id: string): Promise<void> {
  const rows = unwrap(await supabase.from('bills').delete().eq('id', id).select('id'));
  if (rows.length === 0) throw new AppError('FORBIDDEN');
}

export async function listPayments(familyId: string, opts: { billId?: string; from?: string } = {}): Promise<BillPaymentRow[]> {
  let q = supabase.from('bill_payments').select('*').eq('family_id', familyId);
  if (opts.billId) q = q.eq('bill_id', opts.billId);
  if (opts.from) q = q.gte('paid_on', opts.from);
  return unwrap(await q.order('due_date', { ascending: false }).limit(200));
}

export async function markBillPaid(input: { billId: string; amountSen: number; paidOn: string; note: string; recordInWallet: boolean }) {
  return unwrap(
    await supabase.rpc('mark_bill_paid', {
      p_bill_id: input.billId,
      p_amount_sen: input.amountSen,
      p_paid_on: input.paidOn,
      p_note: input.note.trim() || null,
      p_record_in_wallet: input.recordInWallet,
    }),
  );
}

export async function undoBillPayment(paymentId: string): Promise<void> {
  unwrap(await supabase.rpc('undo_bill_payment', { p_payment_id: paymentId }));
}
