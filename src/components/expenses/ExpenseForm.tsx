import { zodResolver } from '@hookform/resolvers/zod';
import { useController, useForm, useWatch } from 'react-hook-form';
import { StyleSheet, View } from 'react-native';

import { CategoryPicker, MemberMultiPicker, MemberPicker } from '@/components/app/Pickers';
import { FormDateField, FormMoneyField, FormTextField } from '@/components/form/FormFields';
import { Avatar, Button, Card, MoneyField, SegmentedControl, SwitchRow, Text } from '@/components/ui';
import { EXPENSE_CATEGORIES } from '@/constants/categories';
import { splitEqualAmong } from '@/features/expenses/split';
import { useAction } from '@/hooks/useAction';
import { todayKL } from '@/lib/dates';
import { formatSen, parseMoneyToSen, senToInput } from '@/lib/money';
import { expenseSchema, type ExpenseValues } from '@/lib/validation';
import { useCurrentFamily } from '@/providers/FamilyProvider';
import { useI18n } from '@/providers/I18nProvider';
import { saveExpense, type ExpenseDetail } from '@/services/expenses';
import { spacing } from '@/theme/tokens';

function defaults(detail: ExpenseDetail | null, userId: string, memberIds: string[]): ExpenseValues {
  if (!detail) {
    return {
      title: '',
      amount: '',
      category: 'groceries',
      expenseDate: todayKL(),
      notes: '',
      paidBy: userId,
      splitType: 'EQUAL',
      participantIds: memberIds,
      customShares: {},
      recordInWallet: false,
    };
  }
  const { expense, participants } = detail;
  const customShares: Record<string, string> = {};
  for (const p of participants) if (p.user_id) customShares[p.user_id] = senToInput(p.share_sen);
  return {
    title: expense.title,
    amount: senToInput(expense.amount_sen),
    category: expense.category,
    expenseDate: expense.expense_date,
    notes: expense.notes ?? '',
    paidBy: expense.paid_by ?? userId,
    splitType: expense.split_type,
    participantIds: participants.flatMap((p) => (p.user_id ? [p.user_id] : [])),
    customShares,
    recordInWallet: detail.walletLinked,
  };
}

export function ExpenseForm({ detail, onSaved }: { detail: ExpenseDetail | null; onSaved: (id: string) => void }) {
  const { t } = useI18n();
  const { familyId, userId, members, canSeeFinance } = useCurrentFamily();
  const { busy, run } = useAction();
  const locked = (detail?.settlements.length ?? 0) > 0;

  const { control, handleSubmit, setValue } = useForm<ExpenseValues>({
    resolver: zodResolver(expenseSchema),
    defaultValues: defaults(detail, userId, members.map((m) => m.id)),
  });
  const [amount, splitType, participantIds, customShares] = useWatch({ control, name: ['amount', 'splitType', 'participantIds', 'customShares'] });
  const paidBy = useController({ control, name: 'paidBy' });
  const category = useController({ control, name: 'category' });
  const participants = useController({ control, name: 'participantIds' });
  const recordInWallet = useController({ control, name: 'recordInWallet' });
  const sharesError = useController({ control, name: 'customShares' }).fieldState.error;

  const amountSen = parseMoneyToSen(amount ?? '') ?? 0;
  const equalShares = amountSen > 0 && participantIds.length > 0 ? splitEqualAmong(amountSen, participantIds) : [];
  const customTotal = participantIds.reduce((acc, id) => acc + (parseMoneyToSen(customShares[id] ?? '') ?? 0), 0);
  const diff = amountSen - customTotal;

  const onSubmit = handleSubmit((v) =>
    run(async () => {
      const total = parseMoneyToSen(v.amount);
      if (total === null) return;
      const id = await saveExpense({
        familyId,
        expenseId: detail?.expense.id ?? null,
        title: v.title,
        amountSen: total,
        category: v.category,
        expenseDate: v.expenseDate,
        notes: v.notes,
        paidBy: v.paidBy,
        splitType: v.splitType,
        participants: v.participantIds.map((uid) => ({ userId: uid, shareSen: parseMoneyToSen(v.customShares[uid] ?? '') ?? 0 })),
        recordInWallet: canSeeFinance && v.recordInWallet,
      });
      onSaved(id);
    }),
  );

  return (
    <View style={styles.form}>
      <FormTextField control={control} name="title" label={t('expenses.titleLabel')} placeholder={t('expenses.titlePlaceholder')} maxLength={100} />
      <FormMoneyField control={control} name="amount" label={t('common.amount')} editable={!locked} />
      {locked ? (
        <Text variant="caption" tone="warning">
          {t('expenses.lockedHint')}
        </Text>
      ) : null}
      <CategoryPicker label={t('common.category')} categories={EXPENSE_CATEGORIES} value={category.field.value} onChange={category.field.onChange} />
      <FormDateField control={control} name="expenseDate" label={t('common.date')} maximumDate={todayKL()} />

      {!locked ? (
        <>
          <MemberPicker label={t('expenses.paidBy')} members={members} value={paidBy.field.value} onChange={(id) => id && paidBy.field.onChange(id)} currentUserId={userId} />
          <MemberMultiPicker
            label={t('expenses.splitBetween')}
            members={members}
            value={participants.field.value}
            onChange={participants.field.onChange}
            currentUserId={userId}
            error={participants.fieldState.error?.message ? t('validation.participants') : undefined}
          />
          <SegmentedControl
            value={splitType}
            onChange={(v) => setValue('splitType', v, { shouldValidate: false })}
            options={[
              { value: 'EQUAL', label: t('expenses.splitEqual') },
              { value: 'CUSTOM', label: t('expenses.splitCustom') },
            ]}
          />
          <Card tone="soft">
            {splitType === 'EQUAL' ? (
              equalShares.length > 0 ? (
                <View style={styles.shares}>
                  {equalShares.map((s) => {
                    const m = members.find((x) => x.id === s.userId);
                    return (
                      <View key={s.userId} style={styles.shareRow}>
                        <Avatar name={m?.name} path={m?.avatarPath} size={28} seed={s.userId} />
                        <Text style={styles.flex} numberOfLines={1}>
                          {s.userId === userId ? t('common.you') : (m?.name ?? t('common.formerMember'))}
                        </Text>
                        <Text variant="bodyStrong">{formatSen(s.shareSen)}</Text>
                      </View>
                    );
                  })}
                </View>
              ) : (
                <Text tone="muted">{t('validation.participants')}</Text>
              )
            ) : (
              <View style={styles.shares}>
                {participantIds.map((id) => {
                  const m = members.find((x) => x.id === id);
                  return (
                    <View key={id} style={styles.shareRow}>
                      <Avatar name={m?.name} path={m?.avatarPath} size={28} seed={id} />
                      <Text style={styles.flex} numberOfLines={1}>
                        {id === userId ? t('common.you') : (m?.name ?? t('common.formerMember'))}
                      </Text>
                      <View style={styles.shareInput}>
                        <MoneyField
                          value={customShares[id] ?? ''}
                          onChangeText={(v) => setValue(`customShares.${id}`, v.replace(/[^0-9.,]/g, ''), { shouldValidate: false })}
                          accessibilityLabel={m?.name}
                        />
                      </View>
                    </View>
                  );
                })}
                <Text variant="caption" tone={diff === 0 ? 'success' : 'danger'}>
                  {diff === 0
                    ? t('expenses.allocated')
                    : diff > 0
                      ? t('expenses.remaining', { amount: formatSen(diff) })
                      : t('expenses.overBy', { amount: formatSen(-diff) })}
                </Text>
                {sharesError ? (
                  <Text variant="caption" tone="danger">
                    {t('validation.splitMismatch')}
                  </Text>
                ) : null}
              </View>
            )}
          </Card>
        </>
      ) : null}

      {canSeeFinance ? (
        <SwitchRow
          icon="wallet-outline"
          label={t('expenses.recordInWallet')}
          description={t('expenses.recordInWalletHint')}
          value={recordInWallet.field.value}
          onValueChange={recordInWallet.field.onChange}
        />
      ) : null}
      <FormTextField control={control} name="notes" label={t('common.notes')} placeholder={t('common.notesPlaceholder')} multiline optional maxLength={1000} />
      <Button title={detail ? t('common.saveChanges') : t('expenses.add')} onPress={() => void onSubmit()} loading={busy} fullWidth size="lg" />
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: spacing.lg },
  flex: { flex: 1 },
  shares: { gap: spacing.sm },
  shareRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  shareInput: { width: 130 },
});
