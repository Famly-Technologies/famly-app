import { AppError, unwrap, unwrapOne } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import { parseEntitlements, type Entitlements } from '@/features/subscription/entitlements';
import type {
  ActivityLogRow,
  Database,
  FamilyInvitationRow,
  FamilyMemberRow,
  FamilyRole,
  FamilyRow,
  OwnershipTransferRow,
  ProfileRow,
  SubscriptionRow,
} from '@/types/database';

export interface MemberInfo {
  id: string;
  name: string;
  avatarPath: string | null;
  role: FamilyRole;
  joinedAt: string;
}

/** One of the signed-in user's families, with their own role in it. */
export interface MyFamily {
  id: string;
  name: string;
  avatarPath: string | null;
  role: FamilyRole;
  memberCount: number;
}

/** The user's families, oldest membership first. RLS returns only rows of families they belong to. */
export async function listMyFamilies(userId: string): Promise<MyFamily[]> {
  const [membersRes, familiesRes] = await Promise.all([supabase.from('family_members').select('*'), supabase.from('families').select('*')]);
  const members: FamilyMemberRow[] = unwrap(membersRes);
  const families = new Map(unwrap(familiesRes).map((f: FamilyRow) => [f.id, f]));
  return members
    .filter((m) => m.user_id === userId)
    .sort((a, b) => a.joined_at.localeCompare(b.joined_at))
    .map((m) => ({
      id: m.family_id,
      name: families.get(m.family_id)?.name ?? '—',
      avatarPath: families.get(m.family_id)?.avatar_path ?? null,
      role: m.role,
      memberCount: members.filter((x) => x.family_id === m.family_id).length,
    }));
}

export async function getFamily(familyId: string): Promise<FamilyRow> {
  return unwrapOne(await supabase.from('families').select('*').eq('id', familyId).single());
}

const ROLE_ORDER: Record<FamilyRole, number> = { OWNER: 0, ADMIN: 1, MEMBER: 2 };

export async function getMembers(familyId: string): Promise<MemberInfo[]> {
  const members = unwrap(await supabase.from('family_members').select('*').eq('family_id', familyId));
  const ids = members.map((m) => m.user_id);
  const profiles: ProfileRow[] = ids.length ? unwrap(await supabase.from('profiles').select('*').in('id', ids)) : [];
  const byId = new Map(profiles.map((p) => [p.id, p]));
  return members
    .map((m) => ({
      id: m.user_id,
      name: byId.get(m.user_id)?.full_name || '—',
      avatarPath: byId.get(m.user_id)?.avatar_path ?? null,
      role: m.role,
      joinedAt: m.joined_at,
    }))
    .sort((a, b) => ROLE_ORDER[a.role] - ROLE_ORDER[b.role] || a.name.localeCompare(b.name));
}

export async function getSubscription(familyId: string): Promise<SubscriptionRow | null> {
  return unwrap(await supabase.from('subscriptions').select('*').eq('family_id', familyId).maybeSingle());
}

export async function getEntitlements(familyId: string): Promise<Entitlements> {
  const data = unwrap(await supabase.rpc('get_family_entitlements', { p_family_id: familyId }));
  return parseEntitlements(data);
}

export async function createFamily(name: string, avatarPath: string | null = null): Promise<string> {
  return unwrap(await supabase.rpc('create_family', { p_name: name.trim(), p_avatar_path: avatarPath }));
}

export async function updateFamily(familyId: string, patch: Database['public']['Tables']['families']['Update']): Promise<FamilyRow> {
  const rows = unwrap(await supabase.from('families').update(patch).eq('id', familyId).select('*'));
  if (rows.length === 0) throw new AppError('FORBIDDEN');
  return rows[0];
}

export async function deleteFamily(familyId: string): Promise<void> {
  const rows = unwrap(await supabase.from('families').delete().eq('id', familyId).select('id'));
  if (rows.length === 0) throw new AppError('FORBIDDEN');
}

// ---------------------------------------------------------------- invitations
export async function listInvitations(familyId: string): Promise<FamilyInvitationRow[]> {
  const rows = unwrap(
    await supabase
      .from('family_invitations')
      .select('*')
      .eq('family_id', familyId)
      .is('revoked_at', null)
      .gt('expires_at', new Date().toISOString())
      .order('created_at', { ascending: false }),
  );
  return rows.filter((r) => r.use_count < r.max_uses);
}

export async function createInvitation(familyId: string): Promise<FamilyInvitationRow> {
  return unwrap(await supabase.rpc('create_invitation', { p_family_id: familyId, p_valid_hours: 168, p_max_uses: 5 }));
}

export async function revokeInvitation(id: string): Promise<void> {
  unwrap(await supabase.rpc('revoke_invitation', { p_invitation_id: id }));
}

export async function previewInvitation(code: string) {
  return unwrap(await supabase.rpc('preview_invitation', { p_code: code }));
}

export async function acceptInvitation(code: string): Promise<string> {
  return unwrap(await supabase.rpc('accept_invitation', { p_code: code }));
}

/** Formats a 10-char code as XXXX-XXXX-XX for readability. */
export function formatInviteCode(code: string): string {
  return `${code.slice(0, 4)}-${code.slice(4, 8)}-${code.slice(8)}`;
}

// ---------------------------------------------------------------- membership
export async function leaveFamily(familyId: string): Promise<void> {
  unwrap(await supabase.rpc('leave_family', { p_family_id: familyId }));
}

export async function removeMember(familyId: string, userId: string): Promise<void> {
  unwrap(await supabase.rpc('remove_family_member', { p_family_id: familyId, p_user_id: userId }));
}

export async function setMemberRole(familyId: string, userId: string, role: FamilyRole): Promise<void> {
  unwrap(await supabase.rpc('set_member_role', { p_family_id: familyId, p_user_id: userId, p_role: role }));
}

export async function getPendingTransfer(familyId: string): Promise<OwnershipTransferRow | null> {
  return unwrap(
    await supabase
      .from('ownership_transfers')
      .select('*')
      .eq('family_id', familyId)
      .eq('status', 'PENDING')
      .gt('expires_at', new Date().toISOString())
      .maybeSingle(),
  );
}

export async function requestTransfer(familyId: string, toUser: string): Promise<void> {
  unwrap(await supabase.rpc('request_ownership_transfer', { p_family_id: familyId, p_to_user: toUser }));
}

export async function respondTransfer(transferId: string, accept: boolean): Promise<void> {
  unwrap(await supabase.rpc('respond_ownership_transfer', { p_transfer_id: transferId, p_accept: accept }));
}

export async function cancelTransfer(transferId: string): Promise<void> {
  unwrap(await supabase.rpc('cancel_ownership_transfer', { p_transfer_id: transferId }));
}

// ---------------------------------------------------------------- activity
export async function getActivity(familyId: string, limit: number): Promise<ActivityLogRow[]> {
  return unwrap(
    await supabase
      .from('family_activity_logs')
      .select('*')
      .eq('family_id', familyId)
      .order('created_at', { ascending: false })
      .limit(limit),
  );
}
