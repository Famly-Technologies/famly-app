import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Badge, Card, EmptyState, SectionHeader, Skeleton, Text } from '@/components/ui';
import { useGoalEntries, useGoals } from '@/hooks/queries';
import { useCurrentFamily } from '@/providers/FamilyProvider';
import { useI18n } from '@/providers/I18nProvider';
import { useAppTheme } from '@/providers/ThemeProvider';
import { spacing } from '@/theme/tokens';

import { GoalCard } from './GoalCard';

const HOME_LIMIT = 2;

/**
 * Home shortcut to Savings Goals. Hidden when the member cannot see family
 * finances, and when goals cannot be loaded (e.g. migration not applied yet).
 */
export function HomeGoals() {
  const { canSeeFinance } = useCurrentFamily();
  if (!canSeeFinance) return null;
  return <HomeGoalsContent />;
}

function HomeGoalsContent() {
  const { t } = useI18n();
  const { colors } = useAppTheme();
  const { entitlements } = useCurrentFamily();
  const goals = useGoals();
  const entries = useGoalEntries();

  if (goals.isError || entries.isError) return null;

  const active = (goals.data ?? []).filter((g) => !g.completed_at);
  const canWrite = entitlements.savings_goals;

  return (
    <>
      <SectionHeader title={t('goals.title')} actionLabel={t('common.seeAll')} onAction={() => router.push('/goals')} />
      {goals.isPending || entries.isPending ? (
        <Skeleton height={96} />
      ) : active.length > 0 ? (
        <View style={styles.list}>
          {active.slice(0, HOME_LIMIT).map((g) => (
            <GoalCard key={g.id} goal={g} entries={entries.data ?? []} onPress={() => router.push({ pathname: '/goals/[id]', params: { id: g.id } })} />
          ))}
        </View>
      ) : canWrite ? (
        <Card>
          <EmptyState compact icon="flag-outline" title={t('goals.emptyTitle')} actionLabel={t('goals.add')} onAction={() => router.push('/goals/new')} />
        </Card>
      ) : (
        <Card onPress={() => router.push('/goals')} accessibilityLabel={t('goals.title')}>
          <View style={styles.teaser}>
            <Ionicons name="flag" size={22} color={colors.primary} />
            <Text variant="caption" tone="muted" style={styles.flex}>
              {t('goals.homeTeaser')}
            </Text>
            <Badge label={t('subscription.plusOnly')} tone="plus" icon="sparkles" />
            <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
          </View>
        </Card>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  list: { gap: spacing.sm },
  teaser: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
});
