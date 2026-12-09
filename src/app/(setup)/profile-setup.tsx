import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { ProfileForm } from '@/components/app/ProfileForm';
import { ErrorState, LoadingState, Screen, Text } from '@/components/ui';
import { useFamily } from '@/providers/FamilyProvider';
import { useI18n } from '@/providers/I18nProvider';
import { spacing } from '@/theme/tokens';

export default function ProfileSetup() {
  const { t } = useI18n();
  const { profile, loading, error, refresh } = useFamily();

  if (loading) return <LoadingState />;
  if (!profile) return <ErrorState error={error} onRetry={refresh} />;

  return (
    <Screen keyboard safeTop>
      <View style={styles.header}>
        <Text variant="title" accessibilityRole="header">
          {t('setup.profileTitle')}
        </Text>
        <Text tone="muted">{t('setup.profileSubtitle')}</Text>
      </View>
      <ProfileForm profile={profile} submitLabel={t('common.continue')} onSaved={() => router.replace('/')} />
    </Screen>
  );
}

const styles = StyleSheet.create({ header: { gap: spacing.xs, marginBottom: spacing.xxl, marginTop: spacing.xl } });
