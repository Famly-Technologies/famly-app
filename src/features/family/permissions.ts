import type { FamilyRole, FinanceVisibility } from '@/types/database';

/**
 * Client-side mirror of the server's role rules (RLS policies + RPC checks in
 * supabase/migrations). Used ONLY to decide what UI to show; the database is
 * the source of truth and rejects anything not allowed here.
 */

export type FamilyAction =
  | 'family.edit'
  | 'family.delete'
  | 'family.invite'
  | 'family.changeRoles'
  | 'family.transferOwnership'
  | 'family.leave'
  | 'budget.manage'
  | 'finance.changeVisibility'
  | 'subscription.manage';

const ADMIN_UP: readonly FamilyRole[] = ['OWNER', 'ADMIN'];

const MATRIX: Record<FamilyAction, readonly FamilyRole[]> = {
  'family.edit': ADMIN_UP,
  'family.delete': ['OWNER'],
  'family.invite': ADMIN_UP,
  'family.changeRoles': ['OWNER'],
  'family.transferOwnership': ['OWNER'],
  'family.leave': ['OWNER', 'ADMIN', 'MEMBER'],
  'budget.manage': ADMIN_UP,
  'finance.changeVisibility': ADMIN_UP,
  'subscription.manage': ADMIN_UP,
};

export function can(role: FamilyRole | null | undefined, action: FamilyAction): boolean {
  if (!role) return false;
  return MATRIX[action].includes(role);
}

export function isAdminRole(role: FamilyRole | null | undefined): boolean {
  return role === 'OWNER' || role === 'ADMIN';
}

/** OWNER may remove ADMIN/MEMBER; ADMIN may remove MEMBER; nobody removes self or OWNER. */
export function canRemoveMember(
  actorRole: FamilyRole | null | undefined,
  targetRole: FamilyRole,
  isSelf: boolean,
): boolean {
  if (!actorRole || isSelf || targetRole === 'OWNER') return false;
  if (actorRole === 'OWNER') return true;
  if (actorRole === 'ADMIN') return targetRole === 'MEMBER';
  return false;
}

/** Owners can always leave only when they are the last member (else transfer first). */
export function canLeaveFamily(role: FamilyRole | null | undefined, memberCount: number): { allowed: boolean; reason?: 'OWNER_MUST_TRANSFER' } {
  if (!role) return { allowed: false };
  if (role === 'OWNER' && memberCount > 1) return { allowed: false, reason: 'OWNER_MUST_TRANSFER' };
  return { allowed: true };
}

/** Creator, payer, or admin may edit/delete a split expense. */
export function canEditExpense(
  role: FamilyRole | null | undefined,
  userId: string,
  expense: { created_by: string | null; paid_by: string | null },
): boolean {
  if (!role) return false;
  return isAdminRole(role) || expense.created_by === userId || expense.paid_by === userId;
}

/** Participant (debtor), payer (creditor) or admin may record a settlement. */
export function canRecordSettlement(
  role: FamilyRole | null | undefined,
  userId: string,
  participantUserId: string | null,
  paidBy: string | null,
): boolean {
  if (!role) return false;
  return isAdminRole(role) || participantUserId === userId || paidBy === userId;
}

/** Creator or admin may edit/delete records such as events, bills, wallet entries. */
export function canEditOwnedRecord(role: FamilyRole | null | undefined, userId: string, createdBy: string | null, extraOwnerId?: string | null): boolean {
  if (!role) return false;
  return isAdminRole(role) || createdBy === userId || (extraOwnerId != null && extraOwnerId === userId);
}

export function canViewFinance(role: FamilyRole | null | undefined, visibility: FinanceVisibility): boolean {
  if (!role) return false;
  return visibility === 'ALL_MEMBERS' || isAdminRole(role);
}
