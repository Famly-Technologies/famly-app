import { zodResolver } from '@hookform/resolvers/zod';
import { Link, router } from 'expo-router';
import { useForm } from 'react-hook-form';
import { Pressable, StyleSheet, View } from 'react-native';

import { AuthHeader } from '@/components/app/AuthHeader';
import { FormTextField } from '@/components/form/FormFields';
import { Button, Screen, Text, useToast } from '@/components/ui';
import { toAppError } from '@/lib/errors';
import { signInSchema, type SignInValues } from '@/lib/validation';
import { useI18n } from '@/providers/I18nProvider';
import { signIn } from '@/services/auth';
import { spacing } from '@/theme/tokens';

export default function SignIn() {
  const { t } = useI18n();
  const toast = useToast();
  const {
    control,
    handleSubmit,
    getValues,
    formState: { isSubmitting },
  } = useForm<SignInValues>({ resolver: zodResolver(signInSchema), defaultValues: { email: '', password: '' } });

  const onSubmit = handleSubmit(async (values) => {
    try {
      await signIn(values.email, values.password);
      // Root navigator reacts to the new session.
    } catch (e) {
      const err = toAppError(e);
      if (err.code === 'EMAIL_NOT_CONFIRMED') {
        router.push({ pathname: '/check-email', params: { email: getValues('email') } });
        return;
      }
      toast.showError(err);
    }
  });

  return (
    <Screen keyboard>
      <AuthHeader icon="log-in" title={t('auth.signInTitle')} subtitle={t('auth.signInSubtitle')} />
      <View style={styles.form}>
        <FormTextField
          control={control}
          name="email"
          label={t('auth.email')}
          placeholder={t('auth.emailPlaceholder')}
          icon="mail-outline"
          autoCapitalize="none"
          autoComplete="email"
          keyboardType="email-address"
          textContentType="emailAddress"
        />
        <FormTextField
          control={control}
          name="password"
          label={t('auth.password')}
          icon="lock-closed-outline"
          secureToggle
          autoComplete="current-password"
          textContentType="password"
          onSubmitEditing={() => void onSubmit()}
        />
        <Link href="/forgot-password" asChild>
          <Pressable accessibilityRole="link" hitSlop={8} style={styles.forgot}>
            <Text variant="label" tone="primary">
              {t('auth.forgotPassword')}
            </Text>
          </Pressable>
        </Link>
        <Button title={t('auth.signIn')} size="lg" onPress={() => void onSubmit()} loading={isSubmitting} fullWidth />
        <View style={styles.footer}>
          <Text tone="muted">{t('auth.noAccount')}</Text>
          <Link href="/sign-up" replace asChild>
            <Pressable accessibilityRole="link" hitSlop={8}>
              <Text variant="bodyStrong" tone="primary">
                {t('auth.signUp')}
              </Text>
            </Pressable>
          </Link>
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  form: { gap: spacing.lg },
  forgot: { alignSelf: 'flex-end' },
  footer: { flexDirection: 'row', justifyContent: 'center', gap: spacing.xs, marginTop: spacing.sm },
});
