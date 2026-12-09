import { zodResolver } from '@hookform/resolvers/zod';
import { router } from 'expo-router';
import { useForm } from 'react-hook-form';
import { StyleSheet, View } from 'react-native';

import { FormTextField } from '@/components/form/FormFields';
import { Button, Screen, Text, useToast } from '@/components/ui';
import { useAction } from '@/hooks/useAction';
import { resetPasswordSchema, type ResetPasswordValues } from '@/lib/validation';
import { useI18n } from '@/providers/I18nProvider';
import { updatePassword } from '@/services/auth';
import { spacing } from '@/theme/tokens';

export default function ChangePasswordScreen() {
  const { t } = useI18n();
  const { show } = useToast();
  const { busy, run } = useAction();
  const { control, handleSubmit } = useForm<ResetPasswordValues>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: { password: '', confirmPassword: '' },
  });
  const submit = handleSubmit((v) =>
    run(async () => {
      await updatePassword(v.password);
      show(t('auth.passwordUpdated'));
      router.back();
    }),
  );
  return (
    <Screen keyboard>
      <View style={styles.form}>
        <Text tone="muted">{t('auth.newPasswordSubtitle')}</Text>
        <FormTextField control={control} name="password" label={t('auth.newPassword')} secureToggle autoComplete="new-password" textContentType="newPassword" autoCapitalize="none" />
        <FormTextField control={control} name="confirmPassword" label={t('auth.confirmPassword')} secureToggle autoComplete="new-password" textContentType="newPassword" autoCapitalize="none" />
        <Button title={t('auth.updatePassword')} onPress={() => void submit()} loading={busy} fullWidth size="lg" />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({ form: { gap: spacing.lg } });
