import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, StyleSheet, View } from 'react-native';

import { Avatar, Badge, ProgressBar, Text, type BadgeTone } from '@/components/ui';
import { categoryDef } from '@/constants/categories';
import { billStatus, daysUntil, type BillStatus } from '@/features/bills/recurrence';
import type { Occurrence } from '@/features/calendar/recurrence';
import { summarizeExpense } from '@/features/expenses/settlement';
import { addDays, klDateOf, todayKL } from '@/lib/dates';
import { formatSen } from '@/lib/money';
import { useFamily } from '@/providers/FamilyProvider';
import { useI18n } from '@/providers/I18nProvider';
import { useAppTheme } from '@/providers/ThemeProvider';
import type { ExpenseListItem } from '@/services/expenses';
import { radius, spacing } from '@/theme/tokens';
import type { ActivityLogRow, BillRow } from '@/types/database';

export function CategoryIcon({ category, size = 44 }: { category: string; size?: number }) {
  const def = categoryDef(category);
  return (
    <View style={[styles.catIcon, { width: size, height: size, borderRadius: size * 0.32, backgroundColor: `${def.color}1F` }]}>
      <Ionicons name={def.icon} size={size * 0.48} color={def.color} />
    </View>
  );
}

function Row({ onPress, label, children }: { onPress: () => void; label: string; children: React.ReactNode }) {
  const { colors } = useAppTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [styles.row, { backgroundColor: pressed ? colors.surfaceAlt : colors.surface, borderColor: colors.border }]}>
      {children}
    </Pressable>
  );
}

export function ExpenseCard({ expense, onPress }: { expense: ExpenseListItem; onPress: () => void }) {
  const { t, formatDate } = useI18n();
  const { memberName, userId } = useFamily();
  const summary = summarizeExpense(
    expense.participants.map((p) => ({ id: p.id, userId: p.user_id, shareSen: p.share_sen, settledSen: p.settled_sen })),
    expense.paid_by,
  );
  const mine = expense.participants.find((p) => p.user_id === userId);
  const iOwe = mine && expense.paid_by !== userId ? mine.share_sen - mine.settled_sen : 0;
  const label = `${expense.title}, ${formatSen(expense.amount_sen)}`;
  return (
    <Row onPress={onPress} label={label}>
      <CategoryIcon category={expense.category} />
      <View style={styles.flex}>
        <Text variant="bodyStrong" numberOfLines={1}>
          {expense.title}
        </Text>
        <Text variant="caption" tone="muted" numberOfLines={1}>
          {t('expenses.paidByLine', { name: memberName(expense.paid_by), amount: formatSen(expense.amount_sen) })} ·{' '}
          {formatDate(expense.expense_date, 'dayMonth')}
        </Text>
        {!expense.is_settled ? (
          <View style={styles.progress}>
            <ProgressBar value={summary.progress} height={5} tone="success" />
          </View>
        ) : null}
      </View>
      <View style={styles.right}>
        {iOwe > 0 ? (
          <Text variant="bodyStrong" tone="danger">
            -{formatSen(iOwe)}
          </Text>
        ) : (
          <Text variant="bodyStrong">{formatSen(expense.amount_sen)}</Text>
        )}
        <Badge
          label={expense.is_settled ? t('expenses.settled') : t('expenses.pending')}
          tone={expense.is_settled ? 'success' : 'warning'}
        />
      </View>
    </Row>
  );
}

export function billStatusBadge(status: BillStatus, days: number, t: ReturnType<typeof useI18n>['t']): { label: string; tone: BadgeTone } {
  switch (status) {
    case 'overdue':
      return { label: t('bills.overdueBy', { count: Math.abs(days) }), tone: 'danger' };
    case 'due_today':
      return { label: t('bills.dueToday'), tone: 'warning' };
    case 'due_soon':
      return { label: t('bills.dueIn', { count: days }), tone: 'warning' };
    case 'upcoming':
      return { label: t('bills.dueIn', { count: days }), tone: 'neutral' };
    case 'completed':
      return { label: t('bills.completed'), tone: 'success' };
  }
}

export function BillCard({ bill, onPress, onMarkPaid }: { bill: BillRow; onPress: () => void; onMarkPaid?: () => void }) {
  const { t, formatDate } = useI18n();
  const { colors } = useAppTheme();
  const { memberName } = useFamily();
  const today = todayKL();
  const status = billStatus(bill.next_due_date, today, bill.is_active);
  const badge = billStatusBadge(status, daysUntil(bill.next_due_date, today), t);
  const showPay = Boolean(onMarkPaid && bill.is_active);
  const amount = <Text variant="bodyStrong">{formatSen(bill.amount_sen)}</Text>;
  // An action, not a status: outlined and worded as one, so an unpaid bill never reads as paid.
  const payContent = (
    <>
      <Ionicons name="checkmark-circle-outline" size={16} color={colors.primary} />
      <Text variant="tiny" tone="primary">
        {t('bills.markPaidShort')}
      </Text>
    </>
  );
  // The pay button sits on top of the row instead of inside it: a button
  // inside a button is invalid on web and confuses screen readers.
  return (
    <View>
      <Row onPress={onPress} label={`${bill.name}, ${formatSen(bill.amount_sen)}, ${badge.label}`}>
        <CategoryIcon category={bill.category} />
        <View style={styles.flex}>
          <Text variant="bodyStrong" numberOfLines={1}>
            {bill.name}
            {bill.provider ? <Text tone="muted"> · {bill.provider}</Text> : null}
          </Text>
          <Text variant="caption" tone="muted" numberOfLines={1}>
            {bill.is_active ? t('bills.dueOn', { date: formatDate(bill.next_due_date, 'dayMonth') }) : t('bills.completed')}
            {bill.assigned_to ? ` · ${memberName(bill.assigned_to)}` : ''}
          </Text>
          <Badge label={badge.label} tone={badge.tone} />
        </View>
        <View style={styles.right}>
          {amount}
          {showPay ? (
            <View style={[styles.payBtn, styles.hidden]} aria-hidden importantForAccessibility="no-hide-descendants">
              {payContent}
            </View>
          ) : null}
        </View>
      </Row>
      {showPay ? (
        <View style={styles.payOverlay}>
          <View style={styles.hidden} aria-hidden importantForAccessibility="no-hide-descendants">
            {amount}
          </View>
          <Pressable
            onPress={onMarkPaid}
            accessibilityRole="button"
            accessibilityLabel={`${t('bills.markPaid')}: ${bill.name}`}
            hitSlop={8}
            style={[styles.payBtn, { borderColor: colors.primary }]}>
            {payContent}
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

export function EventRow({ occurrence, onPress }: { occurrence: Occurrence; onPress: () => void }) {
  const { t, formatTime, formatDate, formatRelativeDay } = useI18n();
  const { colors } = useAppTheme();
  const { member } = useFamily();
  const e = occurrence.event;
  // Multi-day timed events show their end date, so a long event is not mistaken for a past one.
  const endDate = klDateOf(occurrence.endsAt);
  const color = e.color ?? colors.primary;
  const today = todayKL();
  const isSoon = occurrence.date === today || occurrence.date === addDays(today, 1);
  const time = e.all_day
    ? t('calendar.allDayLabel')
    : t('calendar.timeRange', {
        start: formatTime(occurrence.startsAt),
        end: endDate === occurrence.date ? formatTime(occurrence.endsAt) : `${formatDate(endDate, 'dayMonth')}, ${formatTime(occurrence.endsAt)}`,
      });
  const participants = 'participantIds' in e ? ((e as { participantIds: string[] }).participantIds ?? []) : [];
  return (
    <Row onPress={onPress} label={`${e.title}, ${formatRelativeDay(occurrence.date, today)}, ${time}`}>
      <View style={[styles.dateBox, { backgroundColor: `${color}1F` }]}>
        {/* Short month ("Jan"): a word like "Tomorrow" does not fit this box. */}
        <Text variant="tiny" numberOfLines={1} style={{ color }}>
          {formatDate(occurrence.date, 'dayMonth').split(' ')[1]}
        </Text>
        <Text variant="heading" style={{ color }}>
          {Number(occurrence.date.slice(8, 10))}
        </Text>
      </View>
      <View style={styles.flex}>
        <Text variant="bodyStrong" numberOfLines={1}>
          {e.title}
        </Text>
        <Text variant="caption" tone="muted" numberOfLines={1}>
          {isSoon ? `${formatRelativeDay(occurrence.date, today)} · ` : ''}
          {time}
          {e.location ? ` · ${e.location}` : ''}
        </Text>
      </View>
      <View style={styles.avatars}>
        {participants.slice(0, 3).map((id, i) => {
          const m = member(id);
          return (
            <View key={id} style={{ marginLeft: i === 0 ? 0 : -8 }}>
              <Avatar name={m?.name ?? '?'} path={m?.avatarPath} size={24} seed={id} ring />
            </View>
          );
        })}
        {e.recurrence !== 'NONE' ? <Ionicons name="repeat" size={16} color={colors.textSubtle} /> : null}
      </View>
    </Row>
  );
}

export function ActivityItem({ item }: { item: ActivityLogRow }) {
  const { tDynamic, formatRelativeTime } = useI18n();
  const { member, memberName } = useFamily();
  const actor = member(item.actor_id);
  const key = `activity.${item.action.replace('.', '__')}`;
  const text = tDynamic(key, tDynamic('activity.unknown', '{{actor}}', { actor: memberName(item.actor_id) }), {
    actor: memberName(item.actor_id),
    label: item.label ?? '',
  });
  return (
    <View style={styles.activity} accessible accessibilityLabel={`${text}, ${formatRelativeTime(item.created_at)}`}>
      <Avatar name={actor?.name ?? '?'} path={actor?.avatarPath} size={34} seed={item.actor_id ?? 'x'} />
      <View style={styles.flex}>
        <Text variant="body" numberOfLines={2}>
          {text}
        </Text>
        <Text variant="caption" tone="subtle">
          {formatRelativeTime(item.created_at)}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
  },
  catIcon: { alignItems: 'center', justifyContent: 'center' },
  flex: { flex: 1, gap: 3 },
  right: { alignItems: 'flex-end', gap: 4 },
  progress: { marginTop: 4, maxWidth: 160 },
  payOverlay: { pointerEvents: 'box-none', position: 'absolute', top: 0, bottom: 0, right: spacing.md, justifyContent: 'center', alignItems: 'flex-end', gap: 4 },
  hidden: { opacity: 0 },
  payBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: spacing.sm, paddingVertical: 4, borderRadius: radius.pill, borderWidth: 1, borderColor: 'transparent' },
  dateBox: { width: 48, height: 52, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  avatars: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  activity: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.sm },
});
