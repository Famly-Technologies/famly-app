import { useQuery } from '@tanstack/react-query';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { PlusHint } from '@/components/app/Plus';
import { billStatusBadge, CategoryIcon } from '@/components/app/ItemCards';
import { MarkPaidSheet } from '@/components/bills/MarkPaidSheet';
import { Badge, Button, Card, Divider, ErrorState, IconButton, ListRow, LoadingState, Screen, SectionHeader, Text, useToast } from '@/components/ui';
import { billStatus, daysUntil } from '@/features/bills/recurrence';
import { canEditOwnedRecord } from '@/features/family/permissions';
import { useBillPayments, useInvalidate } from '@/hooks/queries';
import { useAction } from '@/hooks/useAction';
import { confirmAction } from '@/lib/confirm';
import { todayKL } from '@/lib/dates';
import { formatSen } from '@/lib/money';
import { qk } from '@/lib/query';
import { useCurrentFamily } from '@/providers/FamilyProvider';
import { useI18n } from '@/providers/I18nProvider';
import { deleteBill, getBill, undoBillPayment, updateBill } from '@/services/bills';
import { spacing } from '@/theme/tokens';

export default function BillDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, tDynamic, formatDate } = useI18n();
  const { familyId, userId, role, memberName, entitlements } = useCurrentFamily();
  const invalidate = useInvalidate();
  const { show } = useToast();
  const { busy, run } = useAction();
  const [paying, setPaying] = useState(false);
  const q = useQuery({ queryKey: qk.bill(familyId, id), queryFn: () => getBill(familyId, id) });
  const payments = useBillPayments(id);

  if (q.isPending) return <LoadingState />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;

  const bill = q.data;
  const today = todayKL();
  const status = billStatus(bill.next_due_date, today, bill.is_active);
  const badge = billStatusBadge(status, daysUntil(bill.next_due_date, today), t);
  const canEdit = canEditOwnedRecord(role, userId, bill.created_by, bill.assigned_to);
  const canDelete = canEditOwnedRecord(role, userId, bill.created_by);
  const history = payments.data ?? [];
  const refresh = () => invalidate('bills', 'wallet', 'activity');

  const onUndo = async (paymentId: string) => {
    const ok = await confirmAction({ title: t('bills.markUnpaid'), message: t('bills.undoConfirm'), confirmLabel: t('common.confirm'), cancelLabel: t('common.cancel') });
    if (!ok) return;
    await run(async () => {
      await undoBillPayment(paymentId);
      await refresh();
    });
  };

  const onToggleActive = async () => {
    if (bill.is_active) {
      const ok = await confirmAction({ title: t('bills.archive'), message: t('bills.archiveConfirm'), confirmLabel: t('common.confirm'), cancelLabel: t('common.cancel') });
      if (!ok) return;
    }
    await run(async () => {
      await updateBill(bill.id, { is_active: !bill.is_active });
      await refresh();
    });
  };

  const onDelete = async () => {
    const ok = await confirmAction({
      title: t('common.delete'),
      message: t('bills.deleteConfirm'),
      confirmLabel: t('common.delete'),
      cancelLabel: t('common.cancel'),
      destructive: true,
    });
    if (!ok) return;
    const done = await run(async () => {
      await deleteBill(bill.id);
      return true;
    });
    if (done) {
      void refresh();
      show(t('common.deleted'));
      router.back();
    }
  };

  return (
    <>
      <Stack.Screen
        options={{
          headerRight: canEdit
            ? () => <IconButton icon="create-outline" accessibilityLabel={t('common.edit')} onPress={() => router.push({ pathname: '/bills/[id]/edit', params: { id: bill.id } })} />
            : undefined,
        }}
      />
      <Screen refreshing={q.isRefetching} onRefresh={() => void Promise.all([q.refetch(), payments.refetch()])}>
        <Card>
          <View style={styles.head}>
            <CategoryIcon category={bill.category} size={52} />
            <View style={styles.flex}>
              <Text variant="title" numberOfLines={2}>
                {bill.name}
              </Text>
              <Text tone="muted">{[bill.provider, tDynamic(`categories.${bill.category}`, bill.category)].filter(Boolean).join(' · ')}</Text>
            </View>
          </View>
          <Text variant="display" style={styles.amount}>
            {formatSen(bill.amount_sen)}
          </Text>
          <View style={styles.badges}>
            <Badge label={badge.label} tone={badge.tone} />
            <Badge label={t(`bills.${bill.recurrence}`)} icon="repeat" />
          </View>
          {bill.is_active ? (
            <Button title={t('bills.markPaid')} icon="checkmark-circle-outline" onPress={() => setPaying(true)} fullWidth style={styles.payBtn} />
          ) : null}
        </Card>

        <Card padded={false} style={styles.section}>
          <ListRow icon="calendar-outline" title={t('bills.nextDue')} subtitle={bill.is_active ? formatDate(bill.next_due_date, 'long') : t('bills.completed')} />
          <Divider />
          <ListRow icon="person-outline" title={t('bills.assignedTo')} subtitle={bill.assigned_to ? memberName(bill.assigned_to) : t('common.unassigned')} />
          <Divider />
          <ListRow
            icon="notifications-outline"
            title={t('bills.reminders')}
            subtitle={
              bill.reminders_enabled
                ? bill.reminder_days_before === 0
                  ? t('bills.remindOnDay')
                  : t('bills.remindDaysBefore', { count: bill.reminder_days_before })
                : t('common.none')
            }
          />
          {bill.notes ? (
            <>
              <Divider />
              <ListRow icon="document-text-outline" title={t('common.notes')} subtitle={bill.notes} />
            </>
          ) : null}
        </Card>

        <SectionHeader title={t('bills.paymentHistory')} />
        {history.length === 0 ? (
          <Text tone="muted">{t('bills.noPayments')}</Text>
        ) : (
          <Card padded={false}>
            {history.map((p, i) => (
              <View key={p.id}>
                {i > 0 ? <Divider /> : null}
                <View style={styles.payment}>
                  <View style={styles.flex}>
                    <Text variant="bodyStrong">{formatSen(p.amount_sen)}</Text>
                    <Text variant="caption" tone="muted">
                      {t('bills.payCycle', { date: formatDate(p.due_date, 'dayMonth') })} · {t('bills.paidOn')} {formatDate(p.paid_on, 'short')}
                      {p.paid_by ? ` · ${memberName(p.paid_by)}` : ''}
                    </Text>
                    {p.note ? (
                      <Text variant="caption" tone="subtle">
                        {p.note}
                      </Text>
                    ) : null}
                  </View>
                  {i === 0 && canEdit ? <Button title={t('bills.markUnpaid')} variant="ghost" size="sm" loading={busy} onPress={() => void onUndo(p.id)} /> : null}
                </View>
              </View>
            ))}
          </Card>
        )}
        {entitlements.history_months !== null ? (
          <View style={styles.section}>
            <PlusHint text={t('subscription.hintHistory', { months: entitlements.history_months })} />
          </View>
        ) : null}

        <View style={styles.actions}>
          {canEdit ? (
            <Button
              title={bill.is_active ? t('bills.archive') : t('bills.reactivate')}
              icon={bill.is_active ? 'pause-circle-outline' : 'play-circle-outline'}
              variant="outline"
              onPress={() => void onToggleActive()}
              loading={busy}
              fullWidth
            />
          ) : null}
          {canDelete ? <Button title={t('common.delete')} icon="trash-outline" variant="dangerGhost" onPress={() => void onDelete()} fullWidth /> : null}
        </View>
      </Screen>
      <MarkPaidSheet bill={paying ? bill : null} onClose={() => setPaying(false)} />
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  head: { flexDirection: 'row', gap: spacing.md, alignItems: 'center' },
  amount: { marginTop: spacing.lg },
  badges: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm, flexWrap: 'wrap' },
  payBtn: { marginTop: spacing.lg },
  section: { marginTop: spacing.lg },
  payment: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.lg },
  actions: { gap: spacing.sm, marginTop: spacing.xl },
});
