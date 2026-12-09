import * as Linking from 'expo-linking';

import { toAppError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import type { Language } from '@/types/database';

/** Deep link that Supabase redirects to after email verification / reset. */
export function authCallbackUrl(next?: 'reset-password'): string {
  return Linking.createURL('auth-callback', next ? { queryParams: { next } } : undefined);
}

export async function signIn(email: string, password: string) {
  const { error } = await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
  if (error) throw toAppError(error);
}

export async function signUp(input: { email: string; password: string; fullName: string; language: Language }) {
  const { data, error } = await supabase.auth.signUp({
    email: input.email.trim().toLowerCase(),
    password: input.password,
    options: {
      emailRedirectTo: authCallbackUrl(),
      data: { full_name: input.fullName.trim(), preferred_language: input.language },
    },
  });
  if (error) throw toAppError(error);
  // When email confirmation is enabled no session is returned yet.
  return { needsVerification: !data.session };
}

export async function resendVerification(email: string) {
  const { error } = await supabase.auth.resend({
    type: 'signup',
    email: email.trim().toLowerCase(),
    options: { emailRedirectTo: authCallbackUrl() },
  });
  if (error) throw toAppError(error);
}

export async function sendPasswordReset(email: string) {
  const { error } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
    redirectTo: authCallbackUrl('reset-password'),
  });
  // Do not reveal whether the account exists (avoid account enumeration).
  if (error && toAppError(error).code === 'RATE_LIMITED') throw toAppError(error);
}

export async function updatePassword(password: string) {
  const { error } = await supabase.auth.updateUser({ password });
  if (error) throw toAppError(error);
}

/** Exchanges the PKCE `code` from a verification / recovery deep link. */
export async function exchangeAuthCode(code: string) {
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) throw toAppError(error);
}

/**
 * Signs out of THIS device. `local` scope removes the stored session before
 * calling the server, so signing out works even offline or when the token was
 * already revoked (the default `global` scope keeps the session on any error).
 */
export async function signOut() {
  const { error } = await supabase.auth.signOut({ scope: 'local' });
  // The session is already gone locally; a failed revoke request is not fatal.
  if (error) {
    const { data } = await supabase.auth.getSession();
    if (data.session) throw toAppError(error);
  }
}
