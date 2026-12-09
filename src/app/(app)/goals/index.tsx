import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { PlusHint } from '@/components/app/Plus';
import { GoalCard, progressFor } from '@/components/goals/GoalCard';
import { GoalsLocked } from '@/components/goals/GoalsLocked';
import { Card, EmptyState, ErrorState, Fab, Screen, SectionHeader, SkeletonList, Text } from '@/components/ui';
import { WalletRestricted } from '@/components/wallet/WalletRestricted';
import { useGoalEntries, useGoals } from '@/hooks/queries';
import { formatSen } from '@/lib/money';
import { useCurrentFamily } from '@/providers/FamilyProvider';
import { useI18n } from '@/providers/I18nProvider';
import { spacing } from '@/theme/tokens';

export default function GoalsScreen() {
  const { canSeeFinance } = useCurrentFamily();
  if (!canSeeFinance) return <WalletRestricted />;
  return <GoalsContent />;
}

function GoalsContent() {
  const { t } = useI18n();
  const { entitlements } = useCurrentFamily();
  const goals = useGoals();
  const entries = useGoalEntries();
  const canWrite = entitlements.savings_goals;

  const list = goals.data ?? [];
  // Free families with no goals see the Plus preview. Families that downgraded
  // keep read-only access to what they already recorded.
  if (!canWrite && goals.isSuccess && list.length === 0) return <GoalsLocked />;

  const allEntries = entries.data ?? [];
  const active = list.filter((g) => !g.completed_at);
  const done = list.filter((g) => g.completed_at);
  const totalSaved = active.reduce((acc, g) => acc + progressFor(g, allEntries).savedSen, 0);
  const totalTarget = active.reduce((acc, g) => acc + g.target_sen, 0);
  const open = (id: string) => router.push({ pathname: '/goals/[id]', params: { id } });

  return (
    <View style={styles.flex}>
      <Screen refreshing={goals.isRefetching} onRefresh={() => void Promise.all([goals.refetch(), entries.refetch()])}>
        {!canWrite ? (
          <View style={styles.hint}>
            <PlusHint text={t('goals.readOnly')} />
          </View>
        ) : null}

        {goals.isPending || entries.isPending ? (
          <SkeletonList rows={3} />
        ) : goals.isError ? (
          <ErrorState error={goals.error} onRetry={() => void goals.refetch()} />
        ) : entries.isError ? (
          <ErrorState error={entries.error} onRetry={() => void entries.refetch()} />
        ) : list.length === 0 ? (
          <EmptyState
            icon="flag-outline"
            title={t('goals.emptyTitle')}
            message={t('goals.emptyBody')}
            actionLabel={t('goals.add')}
            onAction={() => router.push('/goals/new')}
          />
        ) : (
          <>
            {active.length > 0 ? (
              <Card tone="hero">
                <Text variant="label" tone="heroMuted">
                  {t('goals.totalSaved')}
                </Text>
                <Text variant="display" tone="hero" numberOfLines={1} adjustsFontSizeToFit>
                  {formatSen(totalSaved)}
                </Text>
                <Text variant="caption" tone="heroMuted">
                  {t('goals.acrossGoals', { count: active.length, target: formatSen(totalTarget) })}
                </Text>
              </Card>
            ) : null}
            <Text variant="caption" tone="subtle" style={styles.disclaimer}>
              {t('goals.disclaimer')}
            </Text>

            {active.length > 0 ? (
              <>
                <SectionHeader title={t('goals.active')} />
                <View style={styles.list}>
                  {active.map((g) => (
                    <GoalCard key={g.id} goal={g} entries={allEntries} onPress={() => open(g.id)} />
                  ))}
                </View>
              </>
            ) : null}
            {done.length > 0 ? (
              <>
                <SectionHeader title={t('goals.completed')} />
                <View style={styles.list}>
                  {done.map((g) => (
                    <GoalCard key={g.id} goal={g} entries={allEntries} onPress={() => open(g.id)} />
                  ))}
                </View>
              </>
            ) : null}
          </>
        )}
        <View style={styles.fabSpace} />
      </Screen>
      {canWrite ? <Fab accessibilityLabel={t('goals.add')} onPress={() => router.push('/goals/new')} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  hint: { marginBottom: spacing.md },
  disclaimer: { marginTop: spacing.sm },
  list: { gap: spacing.md },
  fabSpace: { height: 80 },
});
