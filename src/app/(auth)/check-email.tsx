import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AuthHeader } from '@/components/app/AuthHeader';
import { Button, Screen, Text, useToast } from '@/components/ui';
import { useI18n } from '@/providers/I18nProvider';
import { resendVerification } from '@/services/auth';
import { spacing } from '@/theme/tokens';

export default function CheckEmail() {
  const { email = '' } = useLocalSearchParams<{ email?: string }>();
  const { t } = useI18n();
  const toast = useToast();
  const [sending, setSending] = useState(false);

  const resend = async () => {
    if (!email) return;
    setSending(true);
    try {
      await resendVerification(email);
      toast.show(t('auth.resent'));
    } catch (e) {
      toast.showError(e);
    } finally {
      setSending(false);
    }
  };

  return (
    <Screen>
      <AuthHeader icon="mail-unread" title={t('auth.checkEmailTitle')} />
      <Text tone="muted">{t('auth.checkEmailBody', { email })}</Text>
      <View style={styles.actions}>
        <Button title={t('auth.resendEmail')} variant="secondary" icon="refresh" onPress={resend} loading={sending} disabled={!email} fullWidth />
        <Button title={t('auth.backToSignIn')} variant="ghost" onPress={() => router.replace('/sign-in')} fullWidth />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({ actions: { gap: spacing.sm, marginTop: spacing.xxl } });
