import Ionicons from '@expo/vector-icons/Ionicons';
import { StyleSheet, View } from 'react-native';

import { Badge, Card, ProgressBar, Text, type BadgeTone } from '@/components/ui';
import { goalIcon, goalProgress, type GoalProgress, type GoalStatus } from '@/features/goals/progress';
import { todayKL } from '@/lib/dates';
import { formatSen } from '@/lib/money';
import { useI18n } from '@/providers/I18nProvider';
import { useAppTheme } from '@/providers/ThemeProvider';
import { radius, spacing } from '@/theme/tokens';
import type { SavingsGoalEntryRow, SavingsGoalRow } from '@/types/database';

export function GoalIcon({ icon, size = 44 }: { icon: string; size?: number }) {
  const { colors } = useAppTheme();
  return (
    <View style={[styles.icon, { width: size, height: size, backgroundColor: colors.primarySoft }]}>
      <Ionicons name={goalIcon(icon)} size={Math.round(size * 0.5)} color={colors.primary} />
    </View>
  );
}

const STATUS_TONE: Record<GoalStatus, BadgeTone> = {
  completed: 'neutral',
  reached: 'success',
  onTrack: 'success',
  behind: 'warning',
  overdue: 'danger',
  noDeadline: 'info',
};

export function GoalStatusBadge({ status }: { status: GoalStatus }) {
  const { t } = useI18n();
  return <Badge label={t(`goals.status_${status}`)} tone={STATUS_TONE[status]} />;
}

export function progressFor(goal: SavingsGoalRow, entries: readonly SavingsGoalEntryRow[]): GoalProgress {
  return goalProgress({
    targetSen: goal.target_sen,
    targetDate: goal.target_date,
    completedAt: goal.completed_at,
    entries: entries.filter((e) => e.goal_id === goal.id),
    today: todayKL(),
  });
}

export function GoalCard({ goal, entries, onPress }: { goal: SavingsGoalRow; entries: readonly SavingsGoalEntryRow[]; onPress: () => void }) {
  const { t, formatDate } = useI18n();
  const p = progressFor(goal, entries);
  return (
    <Card onPress={onPress} accessibilityLabel={`${goal.name}, ${t('goals.savedOf', { saved: formatSen(p.savedSen), target: formatSen(p.targetSen) })}`}>
      <View style={styles.row}>
        <GoalIcon icon={goal.icon} />
        <View style={styles.flex}>
          <Text variant="bodyStrong" numberOfLines={1}>
            {goal.name}
          </Text>
          <Text variant="caption" tone="muted" numberOfLines={1}>
            {goal.target_date ? t('goals.byDate', { date: formatDate(goal.target_date, 'short') }) : t('goals.noTargetDate')}
          </Text>
        </View>
        <GoalStatusBadge status={p.status} />
      </View>
      <View style={styles.progress}>
        <ProgressBar value={p.fill} tone={p.reached ? 'success' : 'primary'} />
        <View style={styles.between}>
          <Text variant="caption">{t('goals.savedOf', { saved: formatSen(p.savedSen), target: formatSen(p.targetSen) })}</Text>
          <Text variant="caption" tone="muted">
            {p.pct}%
          </Text>
        </View>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  icon: { borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  progress: { gap: spacing.xs, marginTop: spacing.md },
  between: { flexDirection: 'row', justifyContent: 'space-between' },
});
