import Ionicons from '@expo/vector-icons/Ionicons';
import { useQueryClient } from '@tanstack/react-query';
import Constants from 'expo-constants';
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { InstallAppRow } from '@/components/app/InstallApp';
import { PlusBanner } from '@/components/app/Plus';
import { FamilySwitcher } from '@/components/family/FamilySwitcher';
import { Avatar, Badge, Card, Divider, ListRow, Screen, SectionHeader, SegmentedControl, Text, useToast } from '@/components/ui';
import { useTips } from '@/features/tips/useTips';
import { useAction } from '@/hooks/useAction';
import { confirmAction } from '@/lib/confirm';
import { openLegalPage } from '@/lib/legal';
import { qk } from '@/lib/query';
import { useAuth } from '@/providers/AuthProvider';
import { useCurrentFamily } from '@/providers/FamilyProvider';
import { useI18n } from '@/providers/I18nProvider';
import { useAppTheme } from '@/providers/ThemeProvider';
import { signOut } from '@/services/auth';
import { updateProfile } from '@/services/profile';
import { spacing } from '@/theme/tokens';
import type { Language } from '@/types/database';

export default function SettingsScreen() {
  const { t, language, setLanguage } = useI18n();
  const { colors, preference, setPreference } = useAppTheme();
  const { email } = useAuth();
  const { profile, userId, family, entitlements } = useCurrentFamily();
  const client = useQueryClient();
  const { run } = useAction();
  const tips = useTips();
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const { show } = useToast();

  const changeLanguage = (lang: Language) => {
    setLanguage(lang);
    void run(async () => {
      await updateProfile(userId, { preferred_language: lang });
      await client.invalidateQueries({ queryKey: qk.profile(userId) });
    });
  };

  const onSignOut = async () => {
    const ok = await confirmAction({ title: t('auth.signOut'), message: t('auth.signOutConfirm'), confirmLabel: t('auth.signOut'), cancelLabel: t('common.cancel') });
    if (!ok) return;
    await run(() => signOut());
  };

  const version = Constants.expoConfig?.version ?? '1.0.0';

  return (
    <Screen>
      <Card onPress={() => router.push('/settings/profile')} accessibilityLabel={t('settings.editProfile')}>
        <View style={styles.profile}>
          <Avatar name={profile?.full_name} path={profile?.avatar_path} size={56} seed={userId} />
          <View style={styles.flex}>
            <Text variant="heading" numberOfLines={1}>
              {profile?.full_name}
            </Text>
            <Text variant="caption" tone="muted" numberOfLines={1}>
              {email ? t('settings.signedInAs', { email }) : ''}
            </Text>
          </View>
        </View>
      </Card>

      <View style={styles.plus}>
        <PlusBanner />
      </View>

      <SectionHeader title={t('settings.family')} />
      <Card padded={false}>
        <ListRow icon="people-outline" title={family.name} subtitle={t('family.title')} chevron onPress={() => router.push('/family')} />
        <Divider />
        <ListRow icon="swap-horizontal-outline" title={t('family.switchOrAdd')} chevron onPress={() => setSwitcherOpen(true)} />
        <Divider />
        <ListRow
          icon="sparkles-outline"
          title={t('settings.subscription')}
          right={<Badge label={entitlements.plan === 'PLUS' ? t('subscription.plus') : t('subscription.free')} tone={entitlements.plan === 'PLUS' ? 'plus' : 'neutral'} />}
          chevron
          onPress={() => router.push('/settings/subscription')}
        />
        <Divider />
        <ListRow icon="wallet-outline" title={t('wallet.title')} chevron onPress={() => router.push('/wallet')} />
        <Divider />
        <ListRow icon="pulse-outline" title={t('settings.activity')} chevron onPress={() => router.push('/activity')} />
      </Card>

      <FamilySwitcher visible={switcherOpen} onClose={() => setSwitcherOpen(false)} />

      <SectionHeader title={t('settings.appearance')} />
      <SegmentedControl
        value={preference}
        onChange={setPreference}
        options={[
          { value: 'system', label: t('settings.themeSystem') },
          { value: 'light', label: t('settings.themeLight') },
          { value: 'dark', label: t('settings.themeDark') },
        ]}
      />

      <SectionHeader title={t('settings.language')} />
      <SegmentedControl
        value={language}
        onChange={changeLanguage}
        options={[
          { value: 'en', label: t('languages.en') },
          { value: 'ms', label: t('languages.ms') },
        ]}
      />

      <SectionHeader title={t('settings.account')} />
      <Card padded={false}>
        <ListRow icon="person-outline" title={t('settings.editProfile')} chevron onPress={() => router.push('/settings/profile')} />
        <Divider />
        <ListRow icon="notifications-outline" title={t('settings.notifications')} chevron onPress={() => router.push('/settings/notifications')} />
        <Divider />
        <InstallAppRow />
        <ListRow icon="chatbubbles-outline" title={t('feedback.title')} subtitle={t('feedback.rowSubtitle')} chevron onPress={() => router.push('/settings/feedback')} />
        <Divider />
        <ListRow
          icon="bulb-outline"
          title={t('tips.showAgain')}
          subtitle={t('tips.showAgainHint')}
          onPress={() =>
            void tips.resetAll().then(() => {
              show(t('tips.resetDone'));
            })
          }
        />
        <Divider />
        <ListRow icon="key-outline" title={t('settings.changePassword')} chevron onPress={() => router.push('/settings/password')} />
        <Divider />
        <ListRow icon="log-out-outline" title={t('auth.signOut')} onPress={() => void onSignOut()} />
        <Divider />
        <ListRow icon="trash-outline" title={t('settings.deleteAccount')} destructive chevron onPress={() => router.push('/settings/delete-account')} />
      </Card>

      <SectionHeader title={t('settings.legal')} />
      <Card padded={false}>
        <ListRow
          icon="document-text-outline"
          title={t('auth.termsOfService')}
          right={<Ionicons name="open-outline" size={18} color={colors.textSubtle} />}
          accessibilityHint={t('settings.opensBrowser')}
          onPress={() => void run(() => openLegalPage('terms', language))}
        />
        <Divider />
        <ListRow
          icon="shield-checkmark-outline"
          title={t('auth.privacyPolicy')}
          right={<Ionicons name="open-outline" size={18} color={colors.textSubtle} />}
          accessibilityHint={t('settings.opensBrowser')}
          onPress={() => void run(() => openLegalPage('privacy', language))}
        />
      </Card>

      <Card tone="soft" style={styles.privacy}>
        <Text variant="bodyStrong">{t('settings.privacy')}</Text>
        <Text variant="caption" tone="muted">
          {t('settings.privacyBody')}
        </Text>
      </Card>
      <Text variant="caption" tone="subtle" align="center" style={styles.version}>
        {t('common.appName')} · {t('settings.version', { version })}
      </Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  plus: { marginTop: spacing.md },
  flex: { flex: 1 },
  profile: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  privacy: { marginTop: spacing.xl, gap: spacing.xs },
  version: { marginTop: spacing.lg },
});
