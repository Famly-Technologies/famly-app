import { unwrap, unwrapOne } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import type { Database, NotificationPreferencesRow, ProfileRow } from '@/types/database';

type ProfileUpdate = Database['public']['Tables']['profiles']['Update'];
type PrefsUpdate = Database['public']['Tables']['notification_preferences']['Update'];

export async function getProfile(userId: string): Promise<ProfileRow | null> {
  return unwrap(await supabase.from('profiles').select('*').eq('id', userId).maybeSingle());
}

export async function updateProfile(userId: string, patch: ProfileUpdate): Promise<ProfileRow> {
  return unwrapOne(await supabase.from('profiles').update(patch).eq('id', userId).select('*').single());
}

export async function getNotificationPrefs(userId: string): Promise<NotificationPreferencesRow> {
  const existing = unwrap(await supabase.from('notification_preferences').select('*').eq('user_id', userId).maybeSingle());
  if (existing) return existing;
  return unwrapOne(await supabase.from('notification_preferences').insert({ user_id: userId }).select('*').single());
}

export async function updateNotificationPrefs(userId: string, patch: PrefsUpdate): Promise<NotificationPreferencesRow> {
  return unwrapOne(await supabase.from('notification_preferences').update(patch).eq('user_id', userId).select('*').single());
}

export async function deleteMyAccount(): Promise<void> {
  unwrap(await supabase.rpc('delete_my_account'));
}
