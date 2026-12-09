import { zodResolver } from '@hookform/resolvers/zod';
import { router } from 'expo-router';
import { useForm } from 'react-hook-form';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AuthHeader } from '@/components/app/AuthHeader';
import { FormTextField } from '@/components/form/FormFields';
import { Button, Screen, useToast } from '@/components/ui';
import { resetPasswordSchema, type ResetPasswordValues } from '@/lib/validation';
import { useAuth } from '@/providers/AuthProvider';
import { useI18n } from '@/providers/I18nProvider';
import { signOut, updatePassword } from '@/services/auth';
import { spacing } from '@/theme/tokens';

/**
 * Set a new password after following a recovery link (also reused from
 * Settings → Change password while signed in).
 */
export default function ResetPassword() {
  const { t } = useI18n();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const { setRecovering } = useAuth();
  const {
    control,
    handleSubmit,
    formState: { isSubmitting },
  } = useForm<ResetPasswordValues>({ resolver: zodResolver(resetPasswordSchema), defaultValues: { password: '', confirmPassword: '' } });

  const onSubmit = handleSubmit(async ({ password }) => {
    try {
      await updatePassword(password);
      toast.show(t('auth.passwordUpdated'));
      setRecovering(false);
      router.replace('/');
    } catch (e) {
      toast.showError(e);
    }
  });

  return (
    <View style={[styles.flex, { paddingTop: insets.top }]}>
      <Screen keyboard>
        <AuthHeader icon="shield-checkmark" title={t('auth.newPasswordTitle')} subtitle={t('auth.newPasswordSubtitle')} />
        <View style={styles.form}>
          <FormTextField control={control} name="password" label={t('auth.newPassword')} icon="lock-closed-outline" secureToggle autoComplete="new-password" />
          <FormTextField
            control={control}
            name="confirmPassword"
            label={t('auth.confirmPassword')}
            icon="lock-closed-outline"
            secureToggle
            autoComplete="new-password"
          />
          <Button title={t('auth.updatePassword')} size="lg" onPress={() => void onSubmit()} loading={isSubmitting} fullWidth />
          <Button
            title={t('common.cancel')}
            variant="ghost"
            onPress={() => {
              setRecovering(false);
              void signOut().catch(() => undefined);
            }}
            fullWidth
          />
        </View>
      </Screen>
    </View>
  );
}

const styles = StyleSheet.create({ flex: { flex: 1 }, form: { gap: spacing.lg } });
