import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Tip } from '@/components/app/Tip';
import { PlusHint } from '@/components/app/Plus';
import { ExpenseCard } from '@/components/app/ItemCards';
import { MonthSwitcher } from '@/components/app/MonthSwitcher';
import { MemberPicker } from '@/components/app/Pickers';
import { TabHeader } from '@/components/app/TabHeader';
import {
  Badge,
  Button,
  Card,
  ChipGroup,
  EmptyState,
  ErrorState,
  Fab,
  IconButton,
  Screen,
  SegmentedControl,
  Sheet,
  SkeletonList,
  Text,
} from '@/components/ui';
import { EXPENSE_CATEGORIES } from '@/constants/categories';
import { summarizeForUser } from '@/features/expenses/settlement';
import { useBalances, useExpenses } from '@/hooks/queries';
import { startOfMonth, todayKL } from '@/lib/dates';
import { formatSen } from '@/lib/money';
import { useCurrentFamily } from '@/providers/FamilyProvider';
import { useI18n } from '@/providers/I18nProvider';
import type { ExpenseFilters } from '@/services/expenses';
import { spacing } from '@/theme/tokens';

type StatusFilter = 'all' | 'pending' | 'settled';

export default function ExpensesTab() {
  const { t, tDynamic } = useI18n();
  const { userId, members, entitlements } = useCurrentFamily();
  const [month, setMonth] = useState<string | null>(startOfMonth(todayKL()));
  const [status, setStatus] = useState<StatusFilter>('all');
  const [category, setCategory] = useState<string | null>(null);
  const [paidBy, setPaidBy] = useState<string | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);

  const filters: ExpenseFilters = useMemo(
    () => ({ month, category, paidBy, status: status === 'all' ? null : status }),
    [month, category, paidBy, status],
  );
  const expenses = useExpenses(filters);
  const balances = useBalances();
  const summary = summarizeForUser(
    userId,
    (balances.data ?? []).map((b) => ({ debtorId: b.debtor_id, creditorId: b.creditor_id, outstandingSen: b.outstanding_sen })),
  );
  const activeFilterCount = (category ? 1 : 0) + (paidBy ? 1 : 0);
  const total = (expenses.data ?? []).reduce((acc, e) => acc + e.amount_sen, 0);

  return (
    <View style={styles.flex}>
      <Screen safeTop refreshing={expenses.isRefetching} onRefresh={() => void expenses.refetch()}>
        <TabHeader
          title={t('expenses.title')}
          right={<IconButton icon="swap-horizontal" accessibilityLabel={t('expenses.balances')} onPress={() => router.push('/expenses/balances')} filled />}
        />
        <Tip id="expenses.split" />

        <Card tone="soft">
          <View style={styles.summary}>
            <View style={styles.flex}>
              <Text variant="caption" tone="muted">
                {t('home.youOwe')}
              </Text>
              <Text variant="heading" tone={summary.youOweSen > 0 ? 'danger' : 'default'}>
                {formatSen(summary.youOweSen)}
              </Text>
            </View>
            <View style={styles.flex}>
              <Text variant="caption" tone="muted">
                {t('home.owedToYou')}
              </Text>
              <Text variant="heading" tone={summary.owedToYouSen > 0 ? 'success' : 'default'}>
                {formatSen(summary.owedToYouSen)}
              </Text>
            </View>
            <Button title={t('expenses.settleUp')} size="sm" variant="primary" onPress={() => router.push('/expenses/balances')} />
          </View>
        </Card>

        <View style={styles.filters}>
          <MonthSwitcher value={month} onChange={setMonth} allowAll />
          <View style={styles.filterRow}>
            <View style={styles.flex}>
              <SegmentedControl
                value={status}
                onChange={setStatus}
                options={[
                  { value: 'all', label: t('common.all') },
                  { value: 'pending', label: t('expenses.pending') },
                  { value: 'settled', label: t('expenses.settled') },
                ]}
              />
            </View>
            <IconButton icon="options-outline" accessibilityLabel={t('common.filters')} onPress={() => setFiltersOpen(true)} filled />
            {activeFilterCount > 0 ? <Badge label={String(activeFilterCount)} tone="primary" /> : null}
          </View>
        </View>

        {expenses.isPending ? (
          <SkeletonList />
        ) : expenses.isError ? (
          <ErrorState error={expenses.error} onRetry={() => void expenses.refetch()} />
        ) : (expenses.data ?? []).length === 0 ? (
          <EmptyState
            icon="pie-chart-outline"
            title={activeFilterCount || status !== 'all' ? t('expenses.emptyFiltered') : t('expenses.emptyTitle')}
            message={activeFilterCount || status !== 'all' ? undefined : t('expenses.emptyBody')}
            actionLabel={t('expenses.add')}
            onAction={() => router.push('/expenses/new')}
          />
        ) : (
          <View style={styles.list}>
            <Text variant="caption" tone="muted">
              {t('common.total')}: {formatSen(total)}
            </Text>
            {(expenses.data ?? []).map((e) => (
              <ExpenseCard key={e.id} expense={e} onPress={() => router.push({ pathname: '/expenses/[id]', params: { id: e.id } })} />
            ))}
          </View>
        )}
        {entitlements.history_months !== null ? (
          <View style={styles.note}>
            <PlusHint text={t('subscription.hintHistory', { months: entitlements.history_months })} />
          </View>
        ) : null}
        <View style={styles.fabSpace} />
      </Screen>
      <Fab accessibilityLabel={t('expenses.add')} onPress={() => router.push('/expenses/new')} />

      <Sheet visible={filtersOpen} onClose={() => setFiltersOpen(false)} title={t('common.filters')}>
        <Text variant="label" tone="muted">
          {t('common.category')}
        </Text>
        <ChipGroup
          value={category ?? '__all'}
          onChange={(v) => setCategory(v === '__all' ? null : v)}
          options={[
            { value: '__all', label: t('common.all') },
            ...EXPENSE_CATEGORIES.map((c) => ({ value: c.key, label: tDynamic(`categories.${c.key}`, c.key), icon: c.icon, color: c.color })),
          ]}
        />
        <MemberPicker label={t('expenses.payerFilter')} members={members} value={paidBy} onChange={setPaidBy} allowNone currentUserId={userId} />
        <View style={styles.sheetActions}>
          <Button
            title={t('common.clear')}
            variant="ghost"
            onPress={() => {
              setCategory(null);
              setPaidBy(null);
            }}
            style={styles.flex}
          />
          <Button title={t('common.done')} onPress={() => setFiltersOpen(false)} style={styles.flex} />
        </View>
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  summary: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  filters: { gap: spacing.md, marginTop: spacing.lg, marginBottom: spacing.md },
  filterRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  list: { gap: spacing.sm },
  note: { marginTop: spacing.lg },
  fabSpace: { height: 80 },
  sheetActions: { flexDirection: 'row', gap: spacing.md },
});
