import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, EmptyState, LoadingState } from '@/components/ui';
import { useAuth } from '@/providers/AuthProvider';
import { useI18n } from '@/providers/I18nProvider';
import { useAppTheme } from '@/providers/ThemeProvider';
import { exchangeAuthCode } from '@/services/auth';

/**
 * Deep link target for Supabase email links (PKCE):
 *   famly://auth-callback?code=...            email verification
 *   famly://auth-callback?code=...&next=...   password recovery
 */
export default function AuthCallback() {
  const params = useLocalSearchParams<{ code?: string; next?: string; error_description?: string }>();
  const { setRecovering } = useAuth();
  const { t } = useI18n();
  const { colors } = useAppTheme();
  const [exchangeFailed, setExchangeFailed] = useState(false);
  const handled = useRef(false);
  const code = typeof params.code === 'string' && !params.error_description ? params.code : null;
  const failed = code === null || exchangeFailed;

  useEffect(() => {
    if (handled.current || !code) return;
    handled.current = true;
    exchangeAuthCode(code)
      .then(() => {
        if (params.next === 'reset-password') {
          setRecovering(true);
          router.replace('/reset-password');
        } else {
          router.replace('/');
        }
      })
      .catch(() => setExchangeFailed(true));
  }, [code, params.next, setRecovering]);

  if (!failed) return <LoadingState label={t('auth.verifying')} />;
  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <EmptyState icon="link" title={t('errors.title')} message={t('auth.callbackError')} />
      <Button title={t('auth.backToSignIn')} onPress={() => router.replace('/')} style={styles.button} />
    </View>
  );
}

const styles = StyleSheet.create({ container: { flex: 1, justifyContent: 'center', padding: 24 }, button: { marginTop: 8 } });
