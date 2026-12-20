import Ionicons from '@expo/vector-icons/Ionicons';
import { zodResolver } from '@hookform/resolvers/zod';
import { Link, router } from 'expo-router';
import { useController, useForm } from 'react-hook-form';
import { Pressable, StyleSheet, View } from 'react-native';

import { AuthHeader } from '@/components/app/AuthHeader';
import { LegalLink } from '@/components/app/LegalLink';
import { FormTextField } from '@/components/form/FormFields';
import { Button, Screen, Text, useFieldError, useToast } from '@/components/ui';
import { signUpSchema, type SignUpValues } from '@/lib/validation';
import { useI18n } from '@/providers/I18nProvider';
import { useAppTheme } from '@/providers/ThemeProvider';
import { signUp } from '@/services/auth';
import { radius, spacing } from '@/theme/tokens';

export default function SignUp() {
  const { t, language } = useI18n();
  const { colors } = useAppTheme();
  const toast = useToast();
  const {
    control,
    handleSubmit,
    formState: { isSubmitting },
  } = useForm<SignUpValues>({
    resolver: zodResolver(signUpSchema),
    defaultValues: { fullName: '', email: '', password: '', confirmPassword: '', acceptTerms: false },
  });
  const terms = useController({ control, name: 'acceptTerms' });
  const toggleTerms = () => terms.field.onChange(!terms.field.value);
  const termsError = useFieldError(terms.fieldState.error?.message);

  const onSubmit = handleSubmit(async (values) => {
    try {
      const { needsVerification } = await signUp({
        email: values.email,
        password: values.password,
        fullName: values.fullName,
        language,
      });
      if (needsVerification) {
        router.replace({ pathname: '/check-email', params: { email: values.email } });
      }
    } catch (e) {
      toast.showError(e);
    }
  });

  return (
    <Screen keyboard>
      <AuthHeader icon="person-add" title={t('auth.signUpTitle')} subtitle={t('auth.signUpSubtitle')} />
      <View style={styles.form}>
        <FormTextField
          control={control}
          name="fullName"
          label={t('auth.fullName')}
          placeholder={t('auth.fullNamePlaceholder')}
          icon="person-outline"
          autoComplete="name"
          textContentType="name"
        />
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
          autoComplete="new-password"
          textContentType="newPassword"
          hint={t('validation.passwordStrength')}
        />
        <FormTextField
          control={control}
          name="confirmPassword"
          label={t('auth.confirmPassword')}
          icon="lock-closed-outline"
          secureToggle
          autoComplete="new-password"
          textContentType="newPassword"
        />
        {/* The links sit beside the checkbox, not inside it, so opening one never toggles it. */}
        <View style={styles.terms}>
          <Pressable
            accessibilityRole="checkbox"
            accessibilityLabel={t('auth.acceptTerms')}
            aria-checked={!!terms.field.value}
            hitSlop={10}
            onPress={toggleTerms}
            style={[
              styles.checkbox,
              { borderColor: terms.field.value ? colors.primary : colors.border, backgroundColor: terms.field.value ? colors.primary : 'transparent' },
            ]}>
            {terms.field.value ? <Ionicons name="checkmark" size={16} color={colors.onPrimary} /> : null}
          </Pressable>
          <Text variant="caption" tone="muted" style={styles.flex}>
            <Text variant="caption" tone="muted" onPress={toggleTerms}>
              {t('auth.acceptTermsLead')}{' '}
            </Text>
            <LegalLink page="terms" /> {t('auth.acceptTermsAnd')} <LegalLink page="privacy" />
          </Text>
        </View>
        {termsError ? (
          <Text variant="caption" tone="danger">
            {termsError}
          </Text>
        ) : null}
        <Button title={t('auth.signUp')} size="lg" onPress={() => void onSubmit()} loading={isSubmitting} fullWidth />
        <View style={styles.footer}>
          <Text tone="muted">{t('auth.haveAccount')}</Text>
          <Link href="/sign-in" replace asChild>
            <Pressable accessibilityRole="link" hitSlop={8}>
              <Text variant="bodyStrong" tone="primary">
                {t('auth.signIn')}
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
  terms: { flexDirection: 'row', gap: spacing.md, alignItems: 'center', minHeight: 44 },
  checkbox: { width: 24, height: 24, borderRadius: radius.sm - 2, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  flex: { flex: 1 },
  footer: { flexDirection: 'row', justifyContent: 'center', gap: spacing.xs, marginTop: spacing.sm },
});
