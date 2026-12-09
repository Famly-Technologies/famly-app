import { zodResolver } from '@hookform/resolvers/zod';
import { useController, useForm, useWatch } from 'react-hook-form';
import { StyleSheet, View } from 'react-native';

import { CategoryPicker, MemberPicker } from '@/components/app/Pickers';
import { FormDateField, FormMoneyField, FormTextField } from '@/components/form/FormFields';
import { Button, SegmentedControl } from '@/components/ui';
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES } from '@/constants/categories';
import { useAction } from '@/hooks/useAction';
import { todayKL } from '@/lib/dates';
import { parseMoneyToSen, senToInput } from '@/lib/money';
import { walletTxSchema, type WalletTxValues } from '@/lib/validation';
import { useCurrentFamily } from '@/providers/FamilyProvider';
import { useI18n } from '@/providers/I18nProvider';
import { createTransaction, updateTransaction } from '@/services/wallet';
import { spacing } from '@/theme/tokens';
import type { WalletTransactionRow } from '@/types/database';

export function WalletTxForm({ tx, onSaved }: { tx: WalletTransactionRow | null; onSaved: () => void }) {
  const { t } = useI18n();
  const { familyId, members, userId } = useCurrentFamily();
  const { busy, run } = useAction();
  const { control, handleSubmit, setValue } = useForm<WalletTxValues>({
    resolver: zodResolver(walletTxSchema),
    defaultValues: {
      type: tx?.type ?? 'EXPENSE',
      amount: tx ? senToInput(tx.amount_sen) : '',
      category: tx?.category ?? 'groceries',
      description: tx?.description ?? '',
      occurredOn: tx?.occurred_on ?? todayKL(),
      memberId: tx ? tx.member_id : userId,
      notes: tx?.notes ?? '',
    },
  });
  const type = useWatch({ control, name: 'type' });
  const category = useController({ control, name: 'category' });
  const memberId = useController({ control, name: 'memberId' });

  const submit = handleSubmit((v) =>
    run(async () => {
      const amountSen = parseMoneyToSen(v.amount);
      if (amountSen === null) return;
      const payload = {
        type: v.type,
        amount_sen: amountSen,
        category: v.category,
        description: v.description.trim(),
        occurred_on: v.occurredOn,
        member_id: v.memberId,
        notes: v.notes.trim() || null,
      };
      if (tx) await updateTransaction(tx.id, payload);
      else await createTransaction({ family_id: familyId, ...payload });
      onSaved();
    }),
  );

  return (
    <View style={styles.form}>
      <SegmentedControl
        value={type}
        onChange={(v) => {
          setValue('type', v);
          setValue('category', v === 'INCOME' ? 'salary' : 'groceries');
        }}
        options={[
          { value: 'EXPENSE', label: t('wallet.expense') },
          { value: 'INCOME', label: t('wallet.income') },
        ]}
      />
      <FormMoneyField control={control} name="amount" label={t('common.amount')} />
      <FormTextField control={control} name="description" label={t('wallet.description')} placeholder={t('wallet.descriptionPlaceholder')} maxLength={120} />
      <CategoryPicker
        label={t('common.category')}
        categories={type === 'INCOME' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES}
        value={category.field.value}
        onChange={category.field.onChange}
      />
      <FormDateField control={control} name="occurredOn" label={t('common.date')} maximumDate={todayKL()} />
      <MemberPicker label={t('wallet.member')} members={members} value={memberId.field.value} onChange={memberId.field.onChange} allowNone currentUserId={userId} />
      <FormTextField control={control} name="notes" label={t('common.notes')} placeholder={t('common.notesPlaceholder')} multiline optional maxLength={1000} />
      <Button title={tx ? t('common.saveChanges') : t('wallet.add')} onPress={() => void submit()} loading={busy} fullWidth size="lg" />
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: spacing.lg },
});
