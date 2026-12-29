import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery } from '@tanstack/react-query';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { StyleSheet, View } from 'react-native';

import { CategoryIcon } from '@/components/app/ItemCards';
import { FormMoneyField, FormTextField } from '@/components/form/FormFields';
import { Avatar, Badge, Button, Card, Divider, ErrorState, IconButton, LoadingState, ProgressBar, Screen, SectionHeader, Sheet, Text, useToast } from '@/components/ui';
import { outstandingSen, participantStatus, summarizeExpense } from '@/features/expenses/settlement';
import { canEditExpense, canRecordSettlement } from '@/features/family/permissions';
import { useInvalidate } from '@/hooks/queries';
import { useAction } from '@/hooks/useAction';
import { confirmAction } from '@/lib/confirm';
import { formatSen, parseMoneyToSen, senToInput } from '@/lib/money';
import { qk } from '@/lib/query';
import { uuidv4 } from '@/lib/uuid';
import { settlementSchema, type SettlementValues } from '@/lib/validation';
import { useCurrentFamily } from '@/providers/FamilyProvider';
import { useI18n } from '@/providers/I18nProvider';
import { deleteExpense, deleteSettlement, getExpense, recordSettlement } from '@/services/expenses';
import { spacing } from '@/theme/tokens';
import type { ExpenseParticipantRow } from '@/types/database';

export default function ExpenseDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, tDynamic, formatDate, formatRelativeTime } = useI18n();
  const { familyId, userId, role, memberName, member } = useCurrentFamily();
  const invalidate = useInvalidate();
  const { show } = useToast();
  const { busy, run } = useAction();
  const [paying, setPaying] = useState<ExpenseParticipantRow | null>(null);

  const q = useQuery({ queryKey: qk.expense(familyId, id), queryFn: () => getExpense(familyId, id) });

  if (q.isPending) return <LoadingState />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;

  const { expense, participants, settlements } = q.data;
  const states = participants.map((p) => ({ id: p.id, userId: p.user_id, shareSen: p.share_sen, settledSen: p.settled_sen }));
  const summary = summarizeExpense(states, expense.paid_by);
  const canEdit = canEditExpense(role, userId, expense);
  const refresh = () => invalidate('expenses', 'wallet', 'activity');

  const onDelete = async () => {
    const ok = await confirmAction({
      title: t('common.delete'),
      message: t('expenses.deleteConfirm'),
      confirmLabel: t('common.delete'),
      cancelLabel: t('common.cancel'),
      destructive: true,
    });
    if (!ok) return;
    const done = await run(async () => {
      await deleteExpense(expense.id);
      return true;
    });
    if (done) {
      void refresh();
      show(t('expenses.deleted'));
      router.back();
    }
  };

  const onDeleteSettlement = async (settlementId: string) => {
    const ok = await confirmAction({
      title: t('common.remove'),
      message: t('expenses.deleteSettlementConfirm'),
      confirmLabel: t('common.remove'),
      cancelLabel: t('common.cancel'),
      destructive: true,
    });
    if (!ok) return;
    await run(async () => {
      await deleteSettlement(settlementId);
      await refresh();
    });
  };

  return (
    <>
      <Stack.Screen
        options={{
          headerRight: canEdit
            ? () => (
                <View style={styles.headerActions}>
                  <IconButton icon="create-outline" accessibilityLabel={t('common.edit')} onPress={() => router.push({ pathname: '/expenses/[id]/edit', params: { id: expense.id } })} />
                  <IconButton icon="trash-outline" tone="danger" accessibilityLabel={t('common.delete')} onPress={() => void onDelete()} />
                </View>
              )
            : undefined,
        }}
      />
      <Screen refreshing={q.isRefetching} onRefresh={() => void q.refetch()}>
        <Card>
          <View style={styles.head}>
            <CategoryIcon category={expense.category} size={52} />
            <View style={styles.flex}>
              <Text variant="title" numberOfLines={2}>
                {expense.title}
              </Text>
              <Text tone="muted">
                {tDynamic(`categories.${expense.category}`, expense.category)} · {formatDate(expense.expense_date, 'long')}
              </Text>
            </View>
          </View>
          <Text variant="display" style={styles.amount}>
            {formatSen(expense.amount_sen)}
          </Text>
          <Text tone="muted">
            {t('expenses.paidByLine', {
              name: expense.paid_by === userId ? t('common.you') : expense.paid_by ? memberName(expense.paid_by) : t('common.formerMember'),
              amount: formatSen(expense.amount_sen),
            })}
          </Text>
          {summary.totalOwedSen > 0 ? (
            <View style={styles.progress}>
              <ProgressBar value={summary.progress} tone={summary.isSettled ? 'success' : 'primary'} />
              <Text variant="caption" tone="muted">
                {t('expenses.settledProgress', { settled: formatSen(summary.settledSen), total: formatSen(summary.totalOwedSen) })}
              </Text>
            </View>
          ) : null}
          {expense.notes ? (
            <Text tone="muted" style={styles.notes}>
              {expense.notes}
            </Text>
          ) : null}
        </Card>

        <SectionHeader title={t('expenses.participants')} />
        <Card padded={false}>
          {participants.map((p, i) => {
            const state = states[i];
            const status = participantStatus(state, expense.paid_by);
            const owed = outstandingSen(state);
            const m = member(p.user_id);
            const allowed = status !== 'payer' && owed > 0 && canRecordSettlement(role, userId, p.user_id, expense.paid_by);
            return (
              <View key={p.id}>
                {i > 0 ? <Divider /> : null}
                <View style={styles.participant}>
                  <Avatar name={m?.name ?? t('common.formerMember')} path={m?.avatarPath} size={36} seed={p.user_id ?? p.id} />
                  <View style={styles.flex}>
                    <Text variant="bodyStrong" numberOfLines={1}>
                      {p.user_id === userId ? t('common.you') : p.user_id ? memberName(p.user_id) : t('common.formerMember')}
                    </Text>
                    <Text variant="caption" tone="muted">
                      {t('expenses.share', { amount: formatSen(p.share_sen) })}
                      {owed > 0 && status !== 'payer' ? ` · ${t('expenses.outstanding', { amount: formatSen(owed) })}` : ''}
                    </Text>
                  </View>
                  {status === 'payer' ? (
                    <Badge label={t('expenses.payer')} tone="primary" />
                  ) : status === 'settled' ? (
                    <Badge label={t('expenses.settled')} tone="success" icon="checkmark" />
                  ) : allowed ? (
                    <Button title={t('expenses.recordPayment')} size="sm" variant="secondary" onPress={() => setPaying(p)} />
                  ) : (
                    <Badge label={status === 'partial' ? t('expenses.partial') : t('expenses.unpaid')} tone="warning" />
                  )}
                </View>
              </View>
            );
          })}
        </Card>

        <SectionHeader title={t('expenses.settlements')} />
        {settlements.length === 0 ? (
          <Text tone="muted">{t('expenses.noSettlements')}</Text>
        ) : (
          <Card padded={false}>
            {settlements.map((s, i) => {
              const removable = s.recorded_by === userId || s.to_user === userId || role === 'OWNER' || role === 'ADMIN';
              return (
                <View key={s.id}>
                  {i > 0 ? <Divider /> : null}
                  <View style={styles.participant}>
                    <View style={styles.flex}>
                      <Text variant="bodyStrong">{formatSen(s.amount_sen)}</Text>
                      <Text variant="caption" tone="muted">
                        {t('expenses.owes', {
                          from: s.from_user ? memberName(s.from_user) : t('common.formerMember'),
                          to: s.to_user ? memberName(s.to_user) : t('common.formerMember'),
                        })}{' '}
                        · {formatRelativeTime(s.settled_at)}
                      </Text>
                      {s.note ? (
                        <Text variant="caption" tone="subtle">
                          {s.note}
                        </Text>
                      ) : null}
                    </View>
                    {removable ? (
                      <IconButton icon="close-circle-outline" accessibilityLabel={t('common.remove')} onPress={() => void onDeleteSettlement(s.id)} />
                    ) : null}
                  </View>
                </View>
              );
            })}
          </Card>
        )}
      </Screen>

      <Sheet visible={paying !== null} onClose={() => setPaying(null)} title={t('expenses.recordPayment')}>
        {paying ? (
          <PaymentForm
            participant={paying}
            name={paying.user_id ? memberName(paying.user_id) : t('common.formerMember')}
            busy={busy}
            onSubmit={(amountSen, note) =>
              run(async () => {
                await recordSettlement(paying.id, amountSen, uuidv4(), note);
                await refresh();
                setPaying(null);
                show(t('expenses.paymentRecorded'));
              })
            }
          />
        ) : null}
      </Sheet>
    </>
  );
}

function PaymentForm({
  participant,
  name,
  busy,
  onSubmit,
}: {
  participant: ExpenseParticipantRow;
  name: string;
  busy: boolean;
  onSubmit: (amountSen: number, note: string | null) => Promise<unknown>;
}) {
  const { t } = useI18n();
  const owed = Math.max(0, participant.share_sen - participant.settled_sen);
  const { control, handleSubmit, setValue, setError } = useForm<SettlementValues>({
    resolver: zodResolver(settlementSchema),
    defaultValues: { amount: senToInput(owed), note: '' },
  });
  const submit = handleSubmit((v) => {
    const sen = parseMoneyToSen(v.amount);
    if (sen === null || sen > owed) {
      setError('amount', { message: 'errors.INVALID_SETTLEMENT_AMOUNT' });
      return;
    }
    return onSubmit(sen, v.note.trim() || null);
  });
  return (
    <View style={styles.sheetBody}>
      <Text tone="muted">
        {t('expenses.recordPaymentFor', { name })} · {t('expenses.outstanding', { amount: formatSen(owed) })}
      </Text>
      <FormMoneyField control={control} name="amount" label={t('common.amount')} />
      <Button title={t('expenses.payFull')} variant="ghost" size="sm" onPress={() => setValue('amount', senToInput(owed))} />
      <FormTextField control={control} name="note" label={t('common.notes')} placeholder={t('common.notesPlaceholder')} optional maxLength={300} />
      <Button title={t('expenses.recordPayment')} onPress={() => void submit()} loading={busy} fullWidth />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  headerActions: { flexDirection: 'row' },
  head: { flexDirection: 'row', gap: spacing.md, alignItems: 'center' },
  amount: { marginTop: spacing.lg },
  progress: { marginTop: spacing.md, gap: spacing.xs },
  notes: { marginTop: spacing.md },
  participant: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.lg },
  sheetBody: { gap: spacing.md },
});
