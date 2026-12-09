import type { Sen } from '@/lib/money';

export type BudgetState = 'ok' | 'warning' | 'over';

export interface BudgetProgress {
  limitSen: Sen;
  spentSen: Sen;
  remainingSen: Sen; // negative when overspent
  /** Integer percentage used (floored), can exceed 100. */
  percent: number;
  /** 0..1 for progress bars (clamped). */
  fill: number;
  state: BudgetState;
}

export function budgetProgress(limitSen: Sen, spentSen: Sen, alertThresholdPct = 80): BudgetProgress {
  if (limitSen <= 0) throw new Error('budget limit must be positive');
  const spent = Math.max(0, spentSen);
  const percent = Math.floor((spent * 100) / limitSen);
  let state: BudgetState = 'ok';
  if (spent > limitSen) state = 'over';
  else if (percent >= alertThresholdPct) state = 'warning';
  return {
    limitSen,
    spentSen: spent,
    remainingSen: limitSen - spent,
    percent,
    fill: Math.min(1, spent / limitSen),
    state,
  };
}

export interface CategoryTotal {
  category: string;
  totalSen: Sen;
}

/** Share of each category in total, as integer percentages that sum to 100. */
export function categoryShares(totals: readonly CategoryTotal[]): { category: string; totalSen: Sen; percent: number }[] {
  const sum = totals.reduce((acc, t) => acc + Math.max(0, t.totalSen), 0);
  if (sum === 0) return totals.map((t) => ({ ...t, percent: 0 }));
  // Largest remainder method so percentages sum to exactly 100.
  const raw = totals.map((t) => {
    const exact = (Math.max(0, t.totalSen) * 100) / sum;
    return { ...t, floor: Math.floor(exact), rem: exact - Math.floor(exact) };
  });
  let remaining = 100 - raw.reduce((acc, r) => acc + r.floor, 0);
  const order = [...raw.keys()].sort((a, b) => raw[b].rem - raw[a].rem);
  const extra = new Set<number>();
  for (const idx of order) {
    if (remaining <= 0) break;
    extra.add(idx);
    remaining -= 1;
  }
  return raw.map((r, i) => ({ category: r.category, totalSen: r.totalSen, percent: r.floor + (extra.has(i) ? 1 : 0) }));
}

export interface MonthTotals {
  incomeSen: Sen;
  expenseSen: Sen;
}

export function monthBalance(t: MonthTotals): Sen {
  return t.incomeSen - t.expenseSen;
}

/** Percentage change between two values, null when previous is zero. */
export function percentChange(previous: Sen, current: Sen): number | null {
  if (previous === 0) return null;
  return Math.round(((current - previous) * 100) / previous);
}
