import * as Linking from 'expo-linking';
import { Platform } from 'react-native';

import { env } from '@/lib/env';
import { toAppError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import type { Language } from '@/types/database';

/**
 * Where links in auth emails land. It must carry NO query string: the email
 * templates append `?token_hash=...&type=...` to `{{ .RedirectTo }}`, and the
 * `type` (email / recovery) tells /auth-callback what to do next.
 *
 * Store builds send the https address, because Gmail and other mail apps drop
 * links with a custom scheme such as hubna://. iOS opens it in the app once the
 * domain is associated; otherwise the web app completes the step.
 */
export function authCallbackUrl(): string {
  if (Platform.OS !== 'web' && !__DEV__ && env.inviteBaseUrl) {
    return `${env.inviteBaseUrl.replace(/\/$/, '')}/auth-callback`;
  }
  return Linking.createURL('auth-callback');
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
    redirectTo: authCallbackUrl(),
  });
  // Do not reveal whether the account exists (avoid account enumeration).
  if (error && toAppError(error).code === 'RATE_LIMITED') throw toAppError(error);
}

export async function updatePassword(password: string) {
  const { error } = await supabase.auth.updateUser({ password });
  if (error) throw toAppError(error);
}

export type EmailLinkType = 'email' | 'recovery';

/**
 * Verifies the one-time `token_hash` from a sign-up or password-reset email.
 * Unlike a PKCE `code`, it does not need a secret stored in the browser that
 * asked for the email, so the link works on any device or browser (for
 * example requested in the PWA, opened from the Gmail app). Still single use.
 */
export async function verifyEmailLink(tokenHash: string, type: EmailLinkType) {
  const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
  if (error) throw toAppError(error);
}

/** Exchanges a PKCE `code` (links sent before the token_hash templates). */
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
