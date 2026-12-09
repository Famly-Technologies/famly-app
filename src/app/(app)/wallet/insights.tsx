import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { MonthSwitcher } from '@/components/app/MonthSwitcher';
import { WalletRestricted } from '@/components/wallet/WalletRestricted';
import { Badge, Button, Card, ErrorState, GroupedBarChart, Screen, SectionHeader, ShareBars, SkeletonList, Text } from '@/components/ui';
import { categoryDef } from '@/constants/categories';
import { categoryShares, percentChange } from '@/features/wallet/budget';
import { useWalletBreakdown, useWalletMonthly } from '@/hooks/queries';
import { startOfMonth, todayKL } from '@/lib/dates';
import { formatSen } from '@/lib/money';
import { useCurrentFamily } from '@/providers/FamilyProvider';
import { useI18n } from '@/providers/I18nProvider';
import { spacing } from '@/theme/tokens';

export default function InsightsScreen() {
  const { canSeeFinance } = useCurrentFamily();
  if (!canSeeFinance) return <WalletRestricted />;
  return <InsightsContent />;
}

function InsightsContent() {
  const { t, tDynamic, monthName } = useI18n();
  const { entitlements, isAdmin } = useCurrentFamily();
  // The server clamps months to the plan's insight window; the client mirrors it for display.
  const months = entitlements.insight_months;
  const [month, setMonth] = useState(startOfMonth(todayKL()));
  const monthly = useWalletMonthly(months);
  const breakdown = useWalletBreakdown(month);

  const series = (monthly.data ?? []).map((m) => ({
    label: monthName(Number(m.month.slice(5, 7)), true),
    a: m.income_sen,
    b: m.expense_sen,
  }));
  const last = monthly.data?.[monthly.data.length - 1];
  const prev = monthly.data?.[monthly.data.length - 2];
  const change = last && prev ? percentChange(prev.expense_sen, last.expense_sen) : null;

  const spending = (breakdown.data ?? []).filter((b) => b.type === 'EXPENSE').map((b) => ({ category: b.category, totalSen: b.total_sen }));
  const shares = categoryShares(spending).map((s) => ({
    key: s.category,
    label: tDynamic(`categories.${s.category}`, s.category),
    valueSen: s.totalSen,
    percent: s.percent,
    color: categoryDef(s.category).color,
  }));

  return (
    <Screen refreshing={monthly.isRefetching} onRefresh={() => void Promise.all([monthly.refetch(), breakdown.refetch()])}>
      <SectionHeader title={t('wallet.monthlyTrend')} />
      <Card>
        <Text variant="caption" tone="muted">
          {t('wallet.lastMonths', { count: months })}
        </Text>
        {monthly.isPending ? (
          <SkeletonList rows={2} />
        ) : monthly.isError ? (
          <ErrorState error={monthly.error} onRetry={() => void monthly.refetch()} />
        ) : (
          <GroupedBarChart data={series} aLabel={t('wallet.income')} bLabel={t('wallet.expense')} />
        )}
        {change !== null ? (
          <Text variant="caption" tone={change > 0 ? 'danger' : 'success'} style={styles.change}>
            {t('wallet.expense')}: {change > 0 ? '+' : ''}
            {change}% · {t('wallet.thisMonth')}
          </Text>
        ) : null}
      </Card>
      {!entitlements.advanced_insights ? (
        <Card tone="soft" style={styles.section}>
          <View style={styles.row}>
            <Badge label={t('common.plusOnly')} tone="plus" icon="sparkles" />
            <Text tone="muted" style={styles.flex}>
              {t('wallet.plusInsights')}
            </Text>
          </View>
          {isAdmin ? <Button title={t('common.upgrade')} variant="secondary" size="sm" onPress={() => router.push('/settings/subscription')} style={styles.section} /> : null}
        </Card>
      ) : null}

      <SectionHeader title={t('wallet.categoryBreakdown')} />
      <MonthSwitcher value={month} onChange={(v) => setMonth(v ?? startOfMonth(todayKL()))} />
      <Card style={styles.section}>
        {breakdown.isPending ? (
          <SkeletonList rows={3} />
        ) : breakdown.isError ? (
          <ErrorState error={breakdown.error} onRetry={() => void breakdown.refetch()} />
        ) : shares.length === 0 ? (
          <Text tone="muted">{t('wallet.noSpending')}</Text>
        ) : (
          <>
            <Text variant="heading">{formatSen(spending.reduce((a, s) => a + s.totalSen, 0))}</Text>
            <ShareBars items={shares} />
          </>
        )}
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  change: { marginTop: spacing.sm },
  section: { marginTop: spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
});
