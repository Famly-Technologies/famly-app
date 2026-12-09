import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, Card, Screen, Text } from '@/components/ui';
import type { IconName } from '@/constants/categories';
import { takePendingInvite } from '@/features/family/pendingInvite';
import { useFamily } from '@/providers/FamilyProvider';
import { useI18n } from '@/providers/I18nProvider';
import { useAppTheme } from '@/providers/ThemeProvider';
import { signOut } from '@/services/auth';
import { radius, spacing } from '@/theme/tokens';

function OptionCard({ icon, title, body, onPress }: { icon: IconName; title: string; body: string; onPress: () => void }) {
  const { colors } = useAppTheme();
  return (
    <Card onPress={onPress} accessibilityLabel={title}>
      <View style={styles.option}>
        <View style={[styles.optionIcon, { backgroundColor: colors.primarySoft }]}>
          <Ionicons name={icon} size={26} color={colors.primary} />
        </View>
        <View style={styles.flex}>
          <Text variant="subheading">{title}</Text>
          <Text variant="caption" tone="muted">
            {body}
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={20} color={colors.textSubtle} />
      </View>
    </Card>
  );
}

export default function FamilySetup() {
  const { t } = useI18n();
  const { profile } = useFamily();
  const [pendingCode, setPendingCode] = useState<string | null>(null);

  useEffect(() => {
    void takePendingInvite().then(setPendingCode);
  }, []);

  return (
    <Screen safeTop>
      <View style={styles.header}>
        <Text variant="title" accessibilityRole="header">
          {t('setup.familyTitle')}
        </Text>
        <Text tone="muted">{t('setup.familySubtitle')}</Text>
      </View>
      {pendingCode ? (
        <Card tone="soft" style={styles.pending}>
          <Text variant="bodyStrong">{t('setup.pendingInvite')}</Text>
          <Button
            title={t('setup.joinFamily')}
            icon="enter"
            onPress={() => router.push({ pathname: '/join-family', params: { code: pendingCode } })}
          />
        </Card>
      ) : null}
      <View style={styles.options}>
        <OptionCard icon="add-circle" title={t('setup.createFamily')} body={t('setup.createFamilyDesc')} onPress={() => router.push('/create-family')} />
        <OptionCard icon="enter" title={t('setup.joinFamily')} body={t('setup.joinFamilyDesc')} onPress={() => router.push('/join-family')} />
      </View>
      <Button
        title={`${t('auth.signOut')}${profile?.full_name ? ` (${profile.full_name})` : ''}`}
        variant="ghost"
        onPress={() => void signOut().catch(() => undefined)}
        style={styles.signOut}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { gap: spacing.xs, marginBottom: spacing.xxl, marginTop: spacing.xl },
  options: { gap: spacing.md },
  option: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg },
  optionIcon: { width: 52, height: 52, borderRadius: radius.lg, alignItems: 'center', justifyContent: 'center' },
  flex: { flex: 1, gap: 2 },
  pending: { gap: spacing.md, marginBottom: spacing.lg },
  signOut: { marginTop: spacing.xxxl },
});
