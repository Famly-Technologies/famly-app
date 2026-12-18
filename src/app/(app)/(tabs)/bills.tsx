import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Tip } from '@/components/app/Tip';
import { BillCard } from '@/components/app/ItemCards';
import { TabHeader } from '@/components/app/TabHeader';
import { MarkPaidSheet } from '@/components/bills/MarkPaidSheet';
import { Card, EmptyState, ErrorState, Fab, Screen, SectionHeader, SkeletonList, Text } from '@/components/ui';
import { dueDatesInRange } from '@/features/bills/recurrence';
import { useBillPayments, useBills } from '@/hooks/queries';
import { endOfMonth, startOfMonth, todayKL } from '@/lib/dates';
import { formatSen } from '@/lib/money';
import { useI18n } from '@/providers/I18nProvider';
import { radius, spacing } from '@/theme/tokens';
import type { BillRow } from '@/types/database';

export default function BillsTab() {
  const { t, formatDate } = useI18n();
  const bills = useBills();
  const monthStart = startOfMonth(todayKL());
  const monthEnd = endOfMonth(monthStart);
  const payments = useBillPayments(undefined, monthStart);
  const [paying, setPaying] = useState<BillRow | null>(null);

  const all = bills.data ?? [];
  const active = all.filter((b) => b.is_active).sort((a, b) => a.next_due_date.localeCompare(b.next_due_date));
  const inactive = all.filter((b) => !b.is_active);
  const monthPayments = (payments.data ?? []).filter((p) => p.paid_on <= monthEnd);
  const paidSen = monthPayments.reduce((acc, p) => acc + p.amount_sen, 0);
  // Still to pay this month: every unpaid cycle of active bills due up to month end (overdue included).
  const remainingSen = active.reduce((acc, b) => acc + dueDatesInRange(b.next_due_date, b.recurrence, b.interval_days, b.next_due_date, monthEnd).length * b.amount_sen, 0);
  const today = todayKL();
  const overdueCount = active.filter((b) => b.next_due_date < today).length;
  const monthTotalSen = paidSen + remainingSen;
  const paidShare = monthTotalSen > 0 ? paidSen / monthTotalSen : 0;

  return (
    <View style={styles.flex}>
      <Screen safeTop refreshing={bills.isRefetching} onRefresh={() => void Promise.all([bills.refetch(), payments.refetch()])}>
        <TabHeader title={t('bills.title')} />
        <Tip id="bills.markPaid" />
        <Card tone="hero" style={styles.summary}>
          <View style={styles.summaryTop}>
            <Text variant="label" tone="heroMuted">
              {formatDate(monthStart, 'monthYear')}
            </Text>
            {overdueCount > 0 ? (
              <View style={styles.overdue}>
                <Ionicons name="alert-circle" size={14} color="#3A2600" />
                <Text variant="tiny" style={styles.overdueText}>
                  {t('bills.overdueCount', { count: overdueCount })}
                </Text>
              </View>
            ) : null}
          </View>
          <View>
            <Text variant="caption" tone="heroMuted">
              {t('bills.totalThisMonth')}
            </Text>
            <Text variant="amount" tone="hero" numberOfLines={1} adjustsFontSizeToFit>
              {formatSen(remainingSen)}
            </Text>
          </View>
          {monthTotalSen > 0 ? (
            <View style={styles.progress}>
              <View
                accessibilityRole="progressbar"
                accessibilityValue={{ min: 0, max: 100, now: Math.round(paidShare * 100) }}
                style={styles.track}>
                <View style={[styles.fill, { width: `${paidShare * 100}%` }]} />
              </View>
              <View style={styles.progressRow}>
                <Text variant="caption" tone="heroMuted">
                  {remainingSen === 0 ? t('bills.allPaidThisMonth') : t('bills.paidAmount', { amount: formatSen(paidSen) })}
                </Text>
                <Text variant="caption" tone="hero">
                  {Math.round(paidShare * 100)}%
                </Text>
              </View>
            </View>
          ) : null}
        </Card>

        {bills.isPending ? (
          <SkeletonList />
        ) : bills.isError ? (
          <ErrorState error={bills.error} onRetry={() => void bills.refetch()} />
        ) : all.length === 0 ? (
          <EmptyState icon="receipt-outline" title={t('bills.emptyTitle')} message={t('bills.emptyBody')} actionLabel={t('bills.add')} onAction={() => router.push('/bills/new')} />
        ) : (
          <>
            {active.length > 0 ? (
              <>
                <SectionHeader title={t('bills.activeBills')} />
                <View style={styles.list}>
                  {active.map((b) => (
                    <BillCard key={b.id} bill={b} onPress={() => router.push({ pathname: '/bills/[id]', params: { id: b.id } })} onMarkPaid={() => setPaying(b)} />
                  ))}
                </View>
              </>
            ) : null}
            {inactive.length > 0 ? (
              <>
                <SectionHeader title={t('bills.inactiveBills')} />
                <View style={styles.list}>
                  {inactive.map((b) => (
                    <BillCard key={b.id} bill={b} onPress={() => router.push({ pathname: '/bills/[id]', params: { id: b.id } })} />
                  ))}
                </View>
              </>
            ) : null}
          </>
        )}
        <View style={styles.fabSpace} />
      </Screen>
      <Fab accessibilityLabel={t('bills.add')} onPress={() => router.push('/bills/new')} />
      <MarkPaidSheet bill={paying} onClose={() => setPaying(null)} />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  summary: { padding: spacing.xl, gap: spacing.md },
  summaryTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 22 },
  overdue: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, backgroundColor: '#F5B94A', paddingHorizontal: spacing.sm, paddingVertical: 3, borderRadius: radius.pill },
  overdueText: { color: '#3A2600' },
  progress: { gap: spacing.sm, marginTop: spacing.xs },
  track: { height: 8, borderRadius: 4, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.2)' },
  fill: { height: 8, borderRadius: 4, backgroundColor: '#FFFFFF' },
  progressRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  list: { gap: spacing.sm },
  fabSpace: { height: 80 },
});
