import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Tip } from '@/components/app/Tip';
import { PlusHint } from '@/components/app/Plus';
import { EntryForm } from '@/components/goals/EntryForm';
import { GoalIcon, GoalStatusBadge } from '@/components/goals/GoalCard';
import { Avatar, Button, Card, Divider, EmptyState, ErrorState, IconButton, LoadingState, ProgressBar, Screen, SectionHeader, Sheet, Text } from '@/components/ui';
import { WalletRestricted } from '@/components/wallet/WalletRestricted';
import { canEditOwnedRecord } from '@/features/family/permissions';
import { contributionsByMember, goalProgress } from '@/features/goals/progress';
import { useGoalEntries, useGoals, useInvalidate } from '@/hooks/queries';
import { useAction } from '@/hooks/useAction';
import { confirmAction } from '@/lib/confirm';
import { todayKL } from '@/lib/dates';
import { formatSen } from '@/lib/money';
import { useCurrentFamily } from '@/providers/FamilyProvider';
import { useI18n } from '@/providers/I18nProvider';
import { deleteGoal, deleteGoalEntry, setGoalCompleted } from '@/services/goals';
import { spacing } from '@/theme/tokens';
import type { SavingsGoalEntryRow, SavingsGoalRow } from '@/types/database';

export default function GoalDetailScreen() {
  const { canSeeFinance } = useCurrentFamily();
  if (!canSeeFinance) return <WalletRestricted />;
  return <GoalDetail />;
}

function GoalDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useI18n();
  const goals = useGoals();
  const entries = useGoalEntries(id);
  if (goals.isPending || entries.isPending) return <LoadingState />;
  if (goals.isError) return <ErrorState error={goals.error} onRetry={() => void goals.refetch()} />;
  if (entries.isError) return <ErrorState error={entries.error} onRetry={() => void entries.refetch()} />;
  const goal = goals.data.find((g) => g.id === id);
  if (!goal) {
    return (
      <Screen>
        <EmptyState icon="search-outline" title={t('errors.NOT_FOUND')} />
      </Screen>
    );
  }
  return (
    <GoalBody
      goal={goal}
      entries={entries.data}
      refreshing={goals.isRefetching || entries.isRefetching}
      onRefresh={() => void Promise.all([goals.refetch(), entries.refetch()])}
    />
  );
}

function GoalBody({
  goal,
  entries,
  refreshing,
  onRefresh,
}: {
  goal: SavingsGoalRow;
  entries: SavingsGoalEntryRow[];
  refreshing: boolean;
  onRefresh: () => void;
}) {
  const { t, formatDate } = useI18n();
  const { role, userId, entitlements, member, memberName } = useCurrentFamily();
  const invalidate = useInvalidate();
  const { busy, run } = useAction();
  const [sheet, setSheet] = useState<'DEPOSIT' | 'WITHDRAW' | null>(null);

  const canWrite = entitlements.savings_goals;
  const canManage = canEditOwnedRecord(role, userId, goal.created_by);
  const p = goalProgress({ targetSen: goal.target_sen, targetDate: goal.target_date, completedAt: goal.completed_at, entries, today: todayKL() });
  const byMember = contributionsByMember(entries);
  const isCompleted = goal.completed_at !== null;

  const removeGoal = async () => {
    const ok = await confirmAction({
      title: t('goals.delete'),
      message: t('goals.deleteConfirm', { name: goal.name }),
      confirmLabel: t('common.delete'),
      cancelLabel: t('common.cancel'),
      destructive: true,
    });
    if (!ok) return;
    await run(async () => {
      await deleteGoal(goal.id);
      await invalidate('goals');
      router.back();
    });
  };

  const removeEntry = async (entry: SavingsGoalEntryRow) => {
    const ok = await confirmAction({
      title: t('common.delete'),
      message: t('goals.deleteEntryConfirm'),
      confirmLabel: t('common.delete'),
      cancelLabel: t('common.cancel'),
      destructive: true,
    });
    if (!ok) return;
    await run(async () => {
      await deleteGoalEntry(entry.id);
      await invalidate('goals');
    });
  };

  const toggleCompleted = () =>
    run(async () => {
      await setGoalCompleted(goal.id, !isCompleted);
      await invalidate('goals');
    });

  return (
    <View style={styles.flex}>
      <Screen refreshing={refreshing} onRefresh={onRefresh}>
        <Card>
          <View style={styles.row}>
            <GoalIcon icon={goal.icon} size={52} />
            <View style={styles.flex}>
              <Text variant="heading" numberOfLines={2}>
                {goal.name}
              </Text>
              <Text variant="caption" tone="muted">
                {goal.target_date ? t('goals.byDate', { date: formatDate(goal.target_date, 'long') }) : t('goals.noTargetDate')}
              </Text>
            </View>
            <GoalStatusBadge status={p.status} />
          </View>
          <Text variant="amount" style={styles.amount}>
            {formatSen(p.savedSen)}
          </Text>
          <Text variant="caption" tone="muted">
            {t('goals.ofTarget', { target: formatSen(p.targetSen), pct: p.pct })}
          </Text>
          <View style={styles.bar}>
            <ProgressBar value={p.fill} tone={p.reached ? 'success' : 'primary'} height={10} />
          </View>
        </Card>

        <Card style={styles.mt}>
          <Stat label={t('goals.remaining')} value={formatSen(p.remainingSen)} />
          {p.monthlyNeededSen !== null && p.monthsLeft !== null ? (
            <Stat label={t('goals.monthlyNeeded')} value={t('goals.perMonthFor', { amount: formatSen(p.monthlyNeededSen), count: p.monthsLeft })} />
          ) : null}
          <Stat label={t('goals.pace')} value={p.avgMonthlySen !== null ? t('goals.perMonth', { amount: formatSen(p.avgMonthlySen) }) : t('goals.noPace')} />
          {p.projectedMonth ? <Stat label={t('goals.projected')} value={formatDate(p.projectedMonth, 'monthYear')} /> : null}
        </Card>

        {canWrite && !isCompleted ? <Tip id="goals.entries" style={styles.mt} /> : null}
        {!canWrite ? (
          <View style={styles.mt}>
            <PlusHint text={t('goals.readOnly')} />
          </View>
        ) : !isCompleted ? (
          <View style={styles.actions}>
            <Button title={t('goals.deposit')} icon="add-circle-outline" onPress={() => setSheet('DEPOSIT')} style={styles.flex} />
            <Button
              title={t('goals.withdraw')}
              icon="remove-circle-outline"
              variant="outline"
              onPress={() => setSheet('WITHDRAW')}
              disabled={p.savedSen <= 0}
              style={styles.flex}
            />
          </View>
        ) : null}

        {byMember.length > 0 ? (
          <>
            <SectionHeader title={t('goals.byMemberTitle')} />
            <Card>
              {byMember.map((r) => {
                const m = member(r.memberId);
                const share = p.savedSen > 0 ? Math.max(0, r.netSen) / p.savedSen : 0;
                return (
                  <View key={r.memberId ?? 'none'} style={styles.memberRow}>
                    <Avatar name={m?.name ?? '?'} path={m?.avatarPath} size={32} seed={r.memberId ?? 'none'} />
                    <View style={styles.flex}>
                      <View style={styles.between}>
                        <Text numberOfLines={1} style={styles.flex}>
                          {r.memberId ? memberName(r.memberId) : t('goals.unassigned')}
                        </Text>
                        <Text variant="bodyStrong">{formatSen(r.netSen)}</Text>
                      </View>
                      <ProgressBar value={share} height={6} />
                    </View>
                  </View>
                );
              })}
            </Card>
          </>
        ) : null}

        <SectionHeader title={t('goals.history')} />
        {entries.length === 0 ? (
          <EmptyState icon="time-outline" title={t('goals.noEntries')} compact />
        ) : (
          <Card padded={false}>
            {entries.map((e, i) => {
              const canDelete = canEditOwnedRecord(role, userId, e.created_by);
              return (
                <View key={e.id}>
                  {i > 0 ? <Divider /> : null}
                  <View style={styles.entry}>
                    <View style={styles.flex}>
                      <Text variant="bodyStrong" tone={e.amount_sen > 0 ? 'success' : 'danger'}>
                        {e.amount_sen > 0 ? '+' : '−'}
                        {formatSen(Math.abs(e.amount_sen))}
                      </Text>
                      <Text variant="caption" tone="muted" numberOfLines={2}>
                        {[formatDate(e.entry_date, 'short'), e.member_id ? memberName(e.member_id) : null, e.note].filter(Boolean).join(' · ')}
                      </Text>
                    </View>
                    {canDelete ? (
                      <IconButton icon="trash-outline" tone="danger" accessibilityLabel={t('common.delete')} onPress={() => void removeEntry(e)} />
                    ) : null}
                  </View>
                </View>
              );
            })}
          </Card>
        )}

        {canManage ? (
          <View style={styles.footer}>
            {canWrite ? (
              <>
                <Button
                  title={t('common.edit')}
                  icon="create-outline"
                  variant="secondary"
                  onPress={() => router.push({ pathname: '/goals/[id]/edit', params: { id: goal.id } })}
                  fullWidth
                />
                <Button
                  title={isCompleted ? t('goals.reopen') : t('goals.markDone')}
                  icon={isCompleted ? 'refresh-outline' : 'checkmark-done-outline'}
                  variant="outline"
                  loading={busy}
                  onPress={() => void toggleCompleted()}
                  fullWidth
                />
              </>
            ) : null}
            <Button title={t('goals.delete')} icon="trash-outline" variant="dangerGhost" onPress={() => void removeGoal()} fullWidth />
          </View>
        ) : null}
        <Text variant="caption" tone="subtle" align="center" style={styles.mt}>
          {t('goals.disclaimer')}
        </Text>
      </Screen>

      <Sheet visible={sheet !== null} onClose={() => setSheet(null)} title={sheet === 'WITHDRAW' ? t('goals.withdraw') : t('goals.deposit')}>
        {sheet ? (
          <EntryForm
            key={sheet}
            goalId={goal.id}
            savedSen={p.savedSen}
            initialKind={sheet}
            onSaved={() => {
              void invalidate('goals', 'activity');
              setSheet(null);
            }}
          />
        ) : null}
      </Sheet>
    </View>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.stat}>
      <Text tone="muted" style={styles.flex}>
        {label}
      </Text>
      <Text variant="bodyStrong">{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  between: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: 4 },
  amount: { marginTop: spacing.lg },
  bar: { marginTop: spacing.md },
  mt: { marginTop: spacing.md },
  stat: { flexDirection: 'row', alignItems: 'center', paddingVertical: spacing.xs, gap: spacing.md },
  actions: { flexDirection: 'row', gap: spacing.md, marginTop: spacing.md },
  memberRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.xs },
  entry: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md },
  footer: { gap: spacing.sm, marginTop: spacing.xl },
});
