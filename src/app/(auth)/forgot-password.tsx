import { zodResolver } from '@hookform/resolvers/zod';
import { router } from 'expo-router';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { StyleSheet, View } from 'react-native';

import { AuthHeader } from '@/components/app/AuthHeader';
import { FormTextField } from '@/components/form/FormFields';
import { Button, Card, Screen, Text, useToast } from '@/components/ui';
import { forgotPasswordSchema, type ForgotPasswordValues } from '@/lib/validation';
import { useI18n } from '@/providers/I18nProvider';
import { sendPasswordReset } from '@/services/auth';
import { spacing } from '@/theme/tokens';

export default function ForgotPassword() {
  const { t } = useI18n();
  const toast = useToast();
  const [sentTo, setSentTo] = useState<string | null>(null);
  const {
    control,
    handleSubmit,
    formState: { isSubmitting },
  } = useForm<ForgotPasswordValues>({ resolver: zodResolver(forgotPasswordSchema), defaultValues: { email: '' } });

  const onSubmit = handleSubmit(async ({ email }) => {
    try {
      await sendPasswordReset(email);
      setSentTo(email);
    } catch (e) {
      toast.showError(e);
    }
  });

  return (
    <Screen keyboard>
      <AuthHeader icon="key" title={t('auth.resetTitle')} subtitle={t('auth.resetSubtitle')} />
      <View style={styles.form}>
        {sentTo ? (
          <Card tone="soft">
            <Text>{t('auth.resetSent', { email: sentTo })}</Text>
          </Card>
        ) : (
          <FormTextField
            control={control}
            name="email"
            label={t('auth.email')}
            placeholder={t('auth.emailPlaceholder')}
            icon="mail-outline"
            autoCapitalize="none"
            keyboardType="email-address"
            autoComplete="email"
          />
        )}
        {sentTo ? (
          <Button title={t('auth.backToSignIn')} size="lg" onPress={() => router.replace('/sign-in')} fullWidth />
        ) : (
          <Button title={t('auth.sendResetLink')} size="lg" onPress={() => void onSubmit()} loading={isSubmitting} fullWidth />
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({ form: { gap: spacing.lg } });
