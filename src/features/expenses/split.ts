import { MAX_AMOUNT_SEN, type Sen, sumSen } from '@/lib/money';

/**
 * Expense splitting. Mirrors public.save_expense in
 * supabase/migrations/20261207000700_finance_rpc.sql — the server recomputes
 * EQUAL splits and validates CUSTOM splits, so this is for preview/validation.
 */

export interface ShareInput {
  userId: string;
  shareSen: Sen;
}

/**
 * Split an amount equally. Remainder sen are given one each to the first
 * participants (in the given order) so shares always sum to the amount.
 */
export function splitEqual(amountSen: Sen, participantCount: number): Sen[] {
  if (!Number.isInteger(amountSen) || amountSen < 0) {
    throw new Error('amount must be a non-negative integer (sen)');
  }
  if (!Number.isInteger(participantCount) || participantCount < 1) {
    throw new Error('at least one participant is required');
  }
  const base = Math.floor(amountSen / participantCount);
  const remainder = amountSen % participantCount;
  return Array.from({ length: participantCount }, (_, i) => base + (i < remainder ? 1 : 0));
}

export function splitEqualAmong(amountSen: Sen, userIds: readonly string[]): ShareInput[] {
  const shares = splitEqual(amountSen, userIds.length);
  return userIds.map((userId, i) => ({ userId, shareSen: shares[i] }));
}

export type CustomSplitError =
  | 'NO_PARTICIPANTS'
  | 'DUPLICATE_PARTICIPANT'
  | 'INVALID_SHARE'
  | 'ALL_ZERO'
  | 'SUM_MISMATCH';

export interface CustomSplitResult {
  ok: boolean;
  error?: CustomSplitError;
  /** amount - sum(shares). Positive = still unallocated, negative = over-allocated. */
  differenceSen: Sen;
}

export function validateCustomSplit(amountSen: Sen, shares: readonly ShareInput[]): CustomSplitResult {
  const total = sumSen(shares.map((s) => (Number.isInteger(s.shareSen) ? s.shareSen : 0)));
  const differenceSen = amountSen - total;
  if (shares.length === 0) return { ok: false, error: 'NO_PARTICIPANTS', differenceSen };
  if (new Set(shares.map((s) => s.userId)).size !== shares.length) {
    return { ok: false, error: 'DUPLICATE_PARTICIPANT', differenceSen };
  }
  if (shares.some((s) => !Number.isInteger(s.shareSen) || s.shareSen < 0 || s.shareSen > MAX_AMOUNT_SEN)) {
    return { ok: false, error: 'INVALID_SHARE', differenceSen };
  }
  if (total === 0) return { ok: false, error: 'ALL_ZERO', differenceSen };
  if (differenceSen !== 0) return { ok: false, error: 'SUM_MISMATCH', differenceSen };
  return { ok: true, differenceSen: 0 };
}
