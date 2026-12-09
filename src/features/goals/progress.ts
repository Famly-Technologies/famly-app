import type { IconName } from '@/constants/categories';
import { addMonths, compareDates, monthKey, parseDate, startOfMonth, type DateString } from '@/lib/dates';

/**
 * Savings goals ("Tabung Matlamat") are a ledger of money the family says it
 * has set aside. Famly never holds or moves money. All math is integer sen.
 */

export interface GoalEntryLike {
  amount_sen: number;
  entry_date: DateString;
  member_id: string | null;
}

export type GoalStatus = 'completed' | 'reached' | 'onTrack' | 'behind' | 'overdue' | 'noDeadline';

export interface GoalProgress {
  savedSen: number;
  targetSen: number;
  /** Amount still needed, never negative. */
  remainingSen: number;
  /** 0..1 for progress bars. */
  fill: number;
  /** Whole percent, capped at 100 for display. */
  pct: number;
  reached: boolean;
  status: GoalStatus;
  /** Calendar months left including the current one; null without a target date. */
  monthsLeft: number | null;
  /** Sen per month needed to hit the target date; null when not applicable. */
  monthlyNeededSen: number | null;
  /** Average net saved per month over the last 3 calendar months; null if not positive. */
  avgMonthlySen: number | null;
  /** First day (YYYY-MM-01) of the month the goal is projected to be reached. */
  projectedMonth: DateString | null;
}

export const PACE_MONTHS = 3;

function monthIndex(date: DateString): number {
  const { year, month } = parseDate(date);
  return year * 12 + (month - 1);
}

export function savedTotal(entries: readonly GoalEntryLike[]): number {
  return entries.reduce((acc, e) => acc + e.amount_sen, 0);
}

export function goalProgress(input: {
  targetSen: number;
  targetDate: DateString | null;
  completedAt: string | null;
  entries: readonly GoalEntryLike[];
  today: DateString;
}): GoalProgress {
  const { targetSen, targetDate, completedAt, entries, today } = input;
  const savedSen = savedTotal(entries);
  const remainingSen = Math.max(0, targetSen - savedSen);
  const reached = savedSen >= targetSen;
  const fill = targetSen > 0 ? Math.min(1, Math.max(0, savedSen / targetSen)) : 0;
  const pct = Math.min(100, Math.floor(fill * 100));

  // Pace: net amount over the last PACE_MONTHS calendar months (incl. this one).
  const paceStart = addMonths(startOfMonth(today), -(PACE_MONTHS - 1));
  const recent = entries.filter((e) => compareDates(e.entry_date, paceStart) >= 0 && compareDates(e.entry_date, today) <= 0);
  const recentNet = savedTotal(recent);
  const avgMonthlySen = recentNet > 0 ? Math.round(recentNet / PACE_MONTHS) : null;

  let projectedMonth: DateString | null = null;
  if (!reached && avgMonthlySen) {
    projectedMonth = addMonths(startOfMonth(today), Math.ceil(remainingSen / avgMonthlySen));
  }

  let monthsLeft: number | null = null;
  let monthlyNeededSen: number | null = null;
  if (targetDate) {
    monthsLeft = Math.max(0, monthIndex(targetDate) - monthIndex(today) + 1);
    if (compareDates(targetDate, today) < 0) monthsLeft = 0;
    if (!reached && monthsLeft > 0) monthlyNeededSen = Math.ceil(remainingSen / monthsLeft);
  }

  let status: GoalStatus;
  if (completedAt) status = 'completed';
  else if (reached) status = 'reached';
  else if (!targetDate) status = 'noDeadline';
  else if (compareDates(targetDate, today) < 0) status = 'overdue';
  else if (projectedMonth && monthKey(projectedMonth) <= monthKey(targetDate)) status = 'onTrack';
  else status = 'behind';

  return { savedSen, targetSen, remainingSen, fill, pct, reached, status, monthsLeft, monthlyNeededSen, avgMonthlySen, projectedMonth };
}

/** Net amount per member, largest first. Entries without a member are grouped under null. */
export function contributionsByMember(entries: readonly GoalEntryLike[]): { memberId: string | null; netSen: number }[] {
  const map = new Map<string | null, number>();
  for (const e of entries) map.set(e.member_id, (map.get(e.member_id) ?? 0) + e.amount_sen);
  return [...map.entries()]
    .map(([memberId, netSen]) => ({ memberId, netSen }))
    .filter((r) => r.netSen !== 0)
    .sort((a, b) => b.netSen - a.netSen);
}

/** Icons a goal can use (Ionicons names, also accepted by the DB check). */
export const GOAL_ICONS: readonly IconName[] = [
  'wallet',
  'moon',
  'airplane',
  'school',
  'home',
  'car',
  'gift',
  'medkit',
  'heart',
  'bicycle',
  'phone-portrait',
  'star',
];

export function goalIcon(icon: string): IconName {
  return (GOAL_ICONS as readonly string[]).includes(icon) ? (icon as IconName) : 'wallet';
}
