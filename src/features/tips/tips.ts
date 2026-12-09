/**
 * One-time, dismissible in-app tips. Dismissals are stored on the user's
 * profile (profiles.dismissed_tips / tips_disabled) so they follow the account.
 * Tip ids must match the DB check: lowercase start, letters/digits/_/.
 */

export const TIP_IDS = [
  'home.wallet',
  'expenses.split',
  'expenses.balances',
  'bills.markPaid',
  'shopping.items',
  'family.invite',
  'goals.entries',
] as const;

export type TipId = (typeof TIP_IDS)[number];

export interface TipState {
  /** Missing on servers without the tips migration: treated as "nothing dismissed". */
  dismissed_tips?: readonly string[] | null;
  tips_disabled?: boolean | null;
}

export function isTipVisible(state: TipState | null | undefined, id: TipId): boolean {
  if (!state) return false; // profile not loaded yet: avoid a flash of tips
  if (state.tips_disabled) return false;
  return !(state.dismissed_tips ?? []).includes(id);
}

/** New dismissed list with `id` added once; old unknown ids are dropped to stay under the DB cap. */
export function withDismissed(current: readonly string[] | null | undefined, id: TipId): string[] {
  const known = (current ?? []).filter((t): t is TipId => (TIP_IDS as readonly string[]).includes(t));
  return known.includes(id) ? known : [...known, id];
}
