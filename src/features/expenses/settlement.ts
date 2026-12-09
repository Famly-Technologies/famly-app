import type { Sen } from '@/lib/money';

export interface ParticipantState {
  id: string;
  userId: string | null;
  shareSen: Sen;
  settledSen: Sen;
}

export type ParticipantStatus = 'payer' | 'settled' | 'partial' | 'unpaid';

export function outstandingSen(p: Pick<ParticipantState, 'shareSen' | 'settledSen'>): Sen {
  return Math.max(0, p.shareSen - p.settledSen);
}

export function participantStatus(p: ParticipantState, paidBy: string | null): ParticipantStatus {
  if (p.userId !== null && p.userId === paidBy) return 'payer';
  if (p.settledSen >= p.shareSen) return 'settled';
  if (p.settledSen > 0) return 'partial';
  return 'unpaid';
}

export interface ExpenseSettlementSummary {
  totalOwedSen: Sen; // owed to the payer by others
  settledSen: Sen;
  outstandingSen: Sen;
  isSettled: boolean;
  progress: number; // 0..1
}

export function summarizeExpense(participants: readonly ParticipantState[], paidBy: string | null): ExpenseSettlementSummary {
  let owed = 0;
  let settled = 0;
  for (const p of participants) {
    if (p.userId !== null && p.userId === paidBy) continue;
    owed += p.shareSen;
    settled += Math.min(p.settledSen, p.shareSen);
  }
  const outstanding = owed - settled;
  return {
    totalOwedSen: owed,
    settledSen: settled,
    outstandingSen: outstanding,
    isSettled: outstanding === 0,
    progress: owed === 0 ? 1 : settled / owed,
  };
}

/**
 * Validates a settlement amount before submission. The server re-validates
 * inside a row lock (record_settlement), this is for immediate UI feedback.
 */
export function validateSettlementAmount(amountSen: Sen | null, outstanding: Sen): 'OK' | 'INVALID' | 'TOO_MUCH' | 'NOTHING_DUE' {
  if (outstanding <= 0) return 'NOTHING_DUE';
  if (amountSen === null || !Number.isInteger(amountSen) || amountSen <= 0) return 'INVALID';
  if (amountSen > outstanding) return 'TOO_MUCH';
  return 'OK';
}

export interface PairBalance {
  debtorId: string;
  creditorId: string;
  outstandingSen: Sen;
}

export interface NetBalance {
  fromUserId: string; // owes
  toUserId: string; // is owed
  amountSen: Sen;
  /** Gross debt from -> to before netting; settle-all clears exactly this. */
  grossSen: Sen;
  /** Gross debt to -> from that offsets the net amount. */
  offsetSen: Sen;
}

/**
 * Nets opposite-direction debts between each pair of members.
 * A owes B 50 and B owes A 20  ->  A owes B 30 (net).
 */
export function netPairBalances(rows: readonly PairBalance[]): NetBalance[] {
  const gross = new Map<string, Sen>();
  const key = (a: string, b: string) => `${a}|${b}`;
  for (const r of rows) {
    if (r.debtorId === r.creditorId || r.outstandingSen <= 0) continue;
    gross.set(key(r.debtorId, r.creditorId), (gross.get(key(r.debtorId, r.creditorId)) ?? 0) + r.outstandingSen);
  }
  const seen = new Set<string>();
  const result: NetBalance[] = [];
  for (const [k, amount] of gross) {
    const [a, b] = k.split('|');
    const pairKey = a < b ? key(a, b) : key(b, a);
    if (seen.has(pairKey)) continue;
    seen.add(pairKey);
    const reverse = gross.get(key(b, a)) ?? 0;
    if (amount > reverse) {
      result.push({ fromUserId: a, toUserId: b, amountSen: amount - reverse, grossSen: amount, offsetSen: reverse });
    } else if (reverse > amount) {
      result.push({ fromUserId: b, toUserId: a, amountSen: reverse - amount, grossSen: reverse, offsetSen: amount });
    }
  }
  return result.sort((x, y) => y.amountSen - x.amountSen);
}

export interface UserBalanceSummary {
  youOweSen: Sen;
  owedToYouSen: Sen;
  netSen: Sen; // positive: others owe you
}

export function summarizeForUser(userId: string, rows: readonly PairBalance[]): UserBalanceSummary {
  let youOwe = 0;
  let owedToYou = 0;
  for (const r of rows) {
    if (r.debtorId === userId) youOwe += r.outstandingSen;
    if (r.creditorId === userId) owedToYou += r.outstandingSen;
  }
  return { youOweSen: youOwe, owedToYouSen: owedToYou, netSen: owedToYou - youOwe };
}
