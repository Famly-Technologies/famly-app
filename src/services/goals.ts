import { AppError, unwrap, unwrapOne } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import type { SavingsGoalEntryRow, SavingsGoalRow } from '@/types/database';

/**
 * Savings goals ("Tabung Matlamat"). A Famly Plus module; the database rejects
 * writes for families without an active Plus plan (PLUS_REQUIRED), so nothing
 * here relies on client-side plan state.
 */

export async function listGoals(familyId: string): Promise<SavingsGoalRow[]> {
  return unwrap(
    await supabase.from('savings_goals').select('*').eq('family_id', familyId).order('completed_at', { ascending: true, nullsFirst: true }).order('created_at', { ascending: false }),
  );
}

export async function listGoalEntries(familyId: string, goalId?: string): Promise<SavingsGoalEntryRow[]> {
  let q = supabase.from('savings_goal_entries').select('*').eq('family_id', familyId);
  if (goalId) q = q.eq('goal_id', goalId);
  return unwrap(await q.order('entry_date', { ascending: false }).order('created_at', { ascending: false }).limit(2000));
}

export interface GoalInput {
  name: string;
  icon: string;
  targetSen: number;
  targetDate: string | null;
  notes: string | null;
}

export async function createGoal(familyId: string, input: GoalInput): Promise<SavingsGoalRow> {
  return unwrapOne(
    await supabase
      .from('savings_goals')
      .insert({
        family_id: familyId,
        name: input.name,
        icon: input.icon,
        target_sen: input.targetSen,
        target_date: input.targetDate,
        notes: input.notes,
      })
      .select('*')
      .single(),
  );
}

export async function updateGoal(id: string, input: GoalInput): Promise<void> {
  const rows = unwrap(
    await supabase
      .from('savings_goals')
      .update({ name: input.name, icon: input.icon, target_sen: input.targetSen, target_date: input.targetDate, notes: input.notes })
      .eq('id', id)
      .select('id'),
  );
  if (rows.length === 0) throw new AppError('FORBIDDEN');
}

export async function setGoalCompleted(id: string, completed: boolean): Promise<void> {
  const rows = unwrap(
    await supabase
      .from('savings_goals')
      .update({ completed_at: completed ? new Date().toISOString() : null })
      .eq('id', id)
      .select('id'),
  );
  if (rows.length === 0) throw new AppError('FORBIDDEN');
}

export async function deleteGoal(id: string): Promise<void> {
  const rows = unwrap(await supabase.from('savings_goals').delete().eq('id', id).select('id'));
  if (rows.length === 0) throw new AppError('FORBIDDEN');
}

export async function addGoalEntry(input: {
  familyId: string;
  goalId: string;
  amountSen: number;
  memberId: string | null;
  entryDate: string;
  note: string | null;
}): Promise<void> {
  unwrap(
    await supabase.from('savings_goal_entries').insert({
      family_id: input.familyId,
      goal_id: input.goalId,
      amount_sen: input.amountSen,
      member_id: input.memberId,
      entry_date: input.entryDate,
      note: input.note,
    }),
  );
}

export async function deleteGoalEntry(id: string): Promise<void> {
  const rows = unwrap(await supabase.from('savings_goal_entries').delete().eq('id', id).select('id'));
  if (rows.length === 0) throw new AppError('FORBIDDEN');
}
