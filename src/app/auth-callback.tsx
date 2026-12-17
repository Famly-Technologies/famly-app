import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, EmptyState, LoadingState } from '@/components/ui';
import { useAuth } from '@/providers/AuthProvider';
import { useI18n } from '@/providers/I18nProvider';
import { useAppTheme } from '@/providers/ThemeProvider';
import { type EmailLinkType, exchangeAuthCode, verifyEmailLink } from '@/services/auth';

/**
 * Landing page for links in Supabase auth emails:
 *   /auth-callback?token_hash=...&type=email      sign-up confirmation
 *   /auth-callback?token_hash=...&type=recovery   password reset
 * token_hash links work in any browser or device. Older PKCE links
 * (?code=...[&next=reset-password]) are still accepted.
 */
function emailLinkType(type: string | undefined): EmailLinkType | null {
  if (type === 'recovery') return 'recovery';
  if (type === 'email' || type === 'signup') return 'email';
  return null;
}

export default function AuthCallback() {
  const params = useLocalSearchParams<{
    code?: string;
    next?: string;
    token_hash?: string;
    type?: string;
    error_description?: string;
  }>();
  const { setRecovering } = useAuth();
  const { t } = useI18n();
  const { colors } = useAppTheme();
  const [exchangeFailed, setExchangeFailed] = useState(false);
  const handled = useRef(false);
  const tokenHash = typeof params.token_hash === 'string' ? params.token_hash : null;
  const linkType = emailLinkType(params.type);
  const code = typeof params.code === 'string' ? params.code : null;
  const valid = !params.error_description && ((tokenHash !== null && linkType !== null) || code !== null);
  const failed = !valid || exchangeFailed;

  useEffect(() => {
    if (handled.current || !valid) return;
    handled.current = true;
    const recovery = tokenHash && linkType ? linkType === 'recovery' : params.next === 'reset-password';
    const verify = tokenHash && linkType ? verifyEmailLink(tokenHash, linkType) : exchangeAuthCode(code as string);
    verify
      .then(() => {
        if (recovery) {
          setRecovering(true);
          router.replace('/reset-password');
        } else {
          router.replace('/');
        }
      })
      .catch(() => setExchangeFailed(true));
  }, [valid, tokenHash, linkType, code, params.next, setRecovering]);

  if (!failed) return <LoadingState label={t('auth.verifying')} />;
  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <EmptyState icon="link" title={t('errors.title')} message={t('auth.callbackError')} />
      <Button title={t('auth.backToSignIn')} onPress={() => router.replace('/')} style={styles.button} />
    </View>
  );
}

const styles = StyleSheet.create({ container: { flex: 1, justifyContent: 'center', padding: 24 }, button: { marginTop: 8 } });
