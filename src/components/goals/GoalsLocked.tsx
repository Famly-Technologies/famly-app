import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Badge, Button, Card, ProgressBar, Screen, Text } from '@/components/ui';
import type { IconName } from '@/constants/categories';
import { useCurrentFamily } from '@/providers/FamilyProvider';
import { useI18n } from '@/providers/I18nProvider';
import { useAppTheme } from '@/providers/ThemeProvider';
import { spacing } from '@/theme/tokens';

import { GoalIcon } from './GoalCard';

const POINTS: { icon: IconName; key: 'goals.lockedPoint1' | 'goals.lockedPoint2' | 'goals.lockedPoint3' }[] = [
  { icon: 'flag', key: 'goals.lockedPoint1' },
  { icon: 'people', key: 'goals.lockedPoint2' },
  { icon: 'trending-up', key: 'goals.lockedPoint3' },
];

/**
 * Preview shown to Free families. It explains the module with a clearly
 * labelled sample and links to the real subscription screen; nothing here
 * writes data or unlocks anything.
 */
export function GoalsLocked() {
  const { t } = useI18n();
  const { colors } = useAppTheme();
  const { isAdmin } = useCurrentFamily();
  return (
    <Screen>
      <View style={styles.head}>
        <Badge label={t('subscription.plusOnly')} tone="plus" icon="sparkles" />
        <Text variant="title">{t('goals.title')}</Text>
        <Text tone="muted">{t('goals.lockedBody')}</Text>
      </View>

      <Card style={styles.sample} accessibilityLabel={t('goals.sampleLabel')}>
        <View style={styles.row}>
          <GoalIcon icon="moon" />
          <View style={styles.flex}>
            <Text variant="bodyStrong">{t('goals.preset_raya')}</Text>
            <Text variant="caption" tone="muted">
              {t('goals.sampleProgress')}
            </Text>
          </View>
          <Badge label={t('goals.sample')} tone="neutral" />
        </View>
        <View style={styles.bar}>
          <ProgressBar value={0.6} />
        </View>
      </Card>

      <View style={styles.points}>
        {POINTS.map((p) => (
          <View key={p.key} style={styles.point}>
            <Ionicons name={p.icon} size={20} color={colors.primary} />
            <Text style={styles.flex}>{t(p.key)}</Text>
          </View>
        ))}
      </View>

      <Button title={t('subscription.seePlus')} icon="sparkles" onPress={() => router.push('/settings/subscription')} fullWidth />
      {!isAdmin ? (
        <Text variant="caption" tone="muted" align="center" style={styles.note}>
          {t('subscription.adminOnly')}
        </Text>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  head: { gap: spacing.sm, marginBottom: spacing.lg },
  sample: { opacity: 0.85 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  bar: { marginTop: spacing.md },
  points: { gap: spacing.md, marginVertical: spacing.xl },
  point: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  note: { marginTop: spacing.sm },
});
