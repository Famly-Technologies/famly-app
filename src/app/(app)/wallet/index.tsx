import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { CategoryIcon } from '@/components/app/ItemCards';
import { MonthSwitcher } from '@/components/app/MonthSwitcher';
import { WalletRestricted } from '@/components/wallet/WalletRestricted';
import { Badge, Card, EmptyState, ErrorState, Fab, ProgressBar, Screen, SectionHeader, SegmentedControl, SkeletonList, Text } from '@/components/ui';
import { budgetProgress } from '@/features/wallet/budget';
import { useBudgets, useWalletBreakdown, useWalletTotals, useWalletTransactions } from '@/hooks/queries';
import { startOfMonth, todayKL } from '@/lib/dates';
import { formatSen } from '@/lib/money';
import { useCurrentFamily } from '@/providers/FamilyProvider';
import { useI18n } from '@/providers/I18nProvider';
import { useAppTheme } from '@/providers/ThemeProvider';
import type { WalletFilters } from '@/services/wallet';
import { radius, spacing } from '@/theme/tokens';
import type { WalletTransactionRow } from '@/types/database';

type TypeFilter = 'all' | 'INCOME' | 'EXPENSE';

export default function WalletScreen() {
  const { canSeeFinance } = useCurrentFamily();
  if (!canSeeFinance) return <WalletRestricted />;
  return <WalletContent />;
}

function WalletContent() {
  const { t, tDynamic } = useI18n();
  const { colors } = useAppTheme();
  const { entitlements } = useCurrentFamily();
  const [month, setMonth] = useState<string | null>(startOfMonth(todayKL()));
  const [type, setType] = useState<TypeFilter>('all');
  const filters: WalletFilters = useMemo(() => ({ month, type: type === 'all' ? null : type }), [month, type]);
  const totals = useWalletTotals();
  const txs = useWalletTransactions(filters);
  const currentMonth = startOfMonth(todayKL());
  const budgets = useBudgets();
  const breakdown = useWalletBreakdown(currentMonth);

  const list = txs.data ?? [];
  const monthIncome = list.filter((x) => x.type === 'INCOME').reduce((a, x) => a + x.amount_sen, 0);
  const monthExpense = list.filter((x) => x.type === 'EXPENSE').reduce((a, x) => a + x.amount_sen, 0);
  const spentBy = new Map((breakdown.data ?? []).filter((b) => b.type === 'EXPENSE').map((b) => [b.category, b.total_sen]));
  const budgetRows = (budgets.data ?? []).slice(0, 3).map((b) => ({ b, p: budgetProgress(b.monthly_limit_sen, spentBy.get(b.category) ?? 0, b.alert_threshold_pct) }));

  const refetchAll = () => void Promise.all([totals.refetch(), txs.refetch(), budgets.refetch(), breakdown.refetch()]);

  return (
    <View style={styles.flex}>
      <Screen refreshing={txs.isRefetching} onRefresh={refetchAll}>
        <Card tone="hero">
          <Text variant="caption" tone="heroMuted">
            {t('wallet.balance')}
          </Text>
          <Text variant="display" tone="hero">
            {formatSen(totals.data?.balance_sen ?? 0)}
          </Text>
          <View style={styles.totals}>
            <View style={styles.flex}>
              <Text variant="caption" tone="heroMuted">
                {t('wallet.income')}
              </Text>
              <Text variant="subheading" tone="hero">
                {formatSen(totals.data?.income_sen ?? 0)}
              </Text>
            </View>
            <View style={styles.flex}>
              <Text variant="caption" tone="heroMuted">
                {t('wallet.expense')}
              </Text>
              <Text variant="subheading" tone="hero">
                {formatSen(totals.data?.expense_sen ?? 0)}
              </Text>
            </View>
          </View>
        </Card>
        <Text variant="caption" tone="subtle" style={styles.disclaimer}>
          {t('wallet.disclaimer')}
        </Text>

        <View style={styles.links}>
          <Card style={styles.flex} onPress={() => router.push('/wallet/budgets')} accessibilityLabel={t('wallet.budgets')}>
            <Text variant="bodyStrong">{t('wallet.budgets')}</Text>
          </Card>
          <Card style={styles.flex} onPress={() => router.push('/wallet/insights')} accessibilityLabel={t('wallet.insights')}>
            <Text variant="bodyStrong">{t('wallet.insights')}</Text>
          </Card>
        </View>
        <Card style={styles.goalsLink} onPress={() => router.push('/goals')} accessibilityLabel={t('goals.title')}>
          <View style={styles.goalsRow}>
            <Ionicons name="flag" size={20} color={colors.primary} />
            <Text variant="bodyStrong" style={styles.flex}>
              {t('goals.title')}
            </Text>
            {entitlements.savings_goals ? null : <Badge label={t('subscription.plusOnly')} tone="plus" icon="sparkles" />}
            <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
          </View>
        </Card>

        {budgetRows.length > 0 ? (
          <>
            <SectionHeader title={`${t('wallet.budgets')} · ${t('wallet.thisMonth')}`} actionLabel={t('common.seeAll')} onAction={() => router.push('/wallet/budgets')} />
            <Card>
              <View style={styles.budgets}>
                {budgetRows.map(({ b, p }) => (
                  <View key={b.id} style={styles.budget}>
                    <View style={styles.row}>
                      <Text variant="bodyStrong" style={styles.flex}>
                        {tDynamic(`categories.${b.category}`, b.category)}
                      </Text>
                      <Text variant="caption" tone={p.state === 'over' ? 'danger' : p.state === 'warning' ? 'warning' : 'muted'}>
                        {t('wallet.spentOf', { spent: formatSen(p.spentSen), limit: formatSen(p.limitSen) })}
                      </Text>
                    </View>
                    <ProgressBar value={p.fill} tone={p.state === 'over' ? 'danger' : p.state === 'warning' ? 'warning' : 'primary'} />
                  </View>
                ))}
              </View>
            </Card>
          </>
        ) : null}

        <SectionHeader title={t('wallet.transactions')} />
        <View style={styles.filters}>
          <MonthSwitcher value={month} onChange={setMonth} allowAll />
          <SegmentedControl
            value={type}
            onChange={setType}
            options={[
              { value: 'all', label: t('common.all') },
              { value: 'INCOME', label: t('wallet.income') },
              { value: 'EXPENSE', label: t('wallet.expense') },
            ]}
          />
          {list.length > 0 ? (
            <Text variant="caption" tone="muted">
              +{formatSen(monthIncome)} · −{formatSen(monthExpense)}
            </Text>
          ) : null}
        </View>
        {txs.isPending ? (
          <SkeletonList />
        ) : txs.isError ? (
          <ErrorState error={txs.error} onRetry={() => void txs.refetch()} />
        ) : list.length === 0 ? (
          (totals.data?.income_sen ?? 0) + (totals.data?.expense_sen ?? 0) === 0 ? (
            <EmptyState icon="wallet-outline" title={t('wallet.emptyTitle')} message={t('wallet.emptyBody')} actionLabel={t('wallet.add')} onAction={() => router.push('/wallet/new')} />
          ) : (
            <Text tone="muted">{t('wallet.noTransactions')}</Text>
          )
        ) : (
          <View style={styles.list}>
            {list.map((x) => (
              <TxRow key={x.id} tx={x} />
            ))}
          </View>
        )}
        <View style={styles.fabSpace} />
      </Screen>
      <Fab accessibilityLabel={t('wallet.add')} onPress={() => router.push('/wallet/new')} />
    </View>
  );
}

function TxRow({ tx }: { tx: WalletTransactionRow }) {
  const { tDynamic, formatDate } = useI18n();
  const { colors } = useAppTheme();
  const { memberName } = useCurrentFamily();
  const linked = tx.expense_id !== null || tx.bill_payment_id !== null;
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/wallet/[id]', params: { id: tx.id } })}
      accessibilityRole="button"
      style={[styles.tx, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <CategoryIcon category={tx.category} size={40} />
      <View style={styles.flex}>
        <Text variant="bodyStrong" numberOfLines={1}>
          {tx.description}
        </Text>
        <Text variant="caption" tone="muted" numberOfLines={1}>
          {[formatDate(tx.occurred_on, 'dayMonth'), tDynamic(`categories.${tx.category}`, tx.category), tx.member_id ? memberName(tx.member_id) : null].filter(Boolean).join(' · ')}
        </Text>
      </View>
      {linked ? <Ionicons name="link" size={14} color={colors.textSubtle} /> : null}
      <Text variant="bodyStrong" tone={tx.type === 'INCOME' ? 'success' : 'default'}>
        {tx.type === 'INCOME' ? '+' : '−'}
        {formatSen(tx.amount_sen)}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  totals: { flexDirection: 'row', gap: spacing.lg, marginTop: spacing.md },
  disclaimer: { marginTop: spacing.sm },
  links: { flexDirection: 'row', gap: spacing.md, marginTop: spacing.lg },
  budgets: { gap: spacing.md },
  goalsLink: { marginTop: spacing.md },
  goalsRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  budget: { gap: spacing.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  filters: { gap: spacing.md, marginBottom: spacing.md },
  list: { gap: spacing.sm },
  tx: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md, borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth },
  fabSpace: { height: 80 },
});
