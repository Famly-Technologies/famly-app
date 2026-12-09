import { zodResolver } from '@hookform/resolvers/zod';
import { useController, useForm } from 'react-hook-form';
import { StyleSheet, View } from 'react-native';

import { FormDateField, FormMoneyField, FormTextField } from '@/components/form/FormFields';
import { Button, Sheet, SwitchRow, Text, useToast } from '@/components/ui';
import { useInvalidate } from '@/hooks/queries';
import { useAction } from '@/hooks/useAction';
import { todayKL } from '@/lib/dates';
import { parseMoneyToSen, senToInput } from '@/lib/money';
import { billPaymentSchema, type BillPaymentValues } from '@/lib/validation';
import { useCurrentFamily } from '@/providers/FamilyProvider';
import { useI18n } from '@/providers/I18nProvider';
import { markBillPaid } from '@/services/bills';
import { spacing } from '@/theme/tokens';
import type { BillRow } from '@/types/database';

/** Bottom sheet to record a payment for the bill's current cycle. */
export function MarkPaidSheet({ bill, onClose }: { bill: BillRow | null; onClose: () => void }) {
  const { t } = useI18n();
  return (
    <Sheet visible={bill !== null} onClose={onClose} title={t('bills.markPaid')}>
      {bill ? <MarkPaidForm key={`${bill.id}-${bill.next_due_date}`} bill={bill} onDone={onClose} /> : null}
    </Sheet>
  );
}

function MarkPaidForm({ bill, onDone }: { bill: BillRow; onDone: () => void }) {
  const { t, formatDate } = useI18n();
  const { canSeeFinance } = useCurrentFamily();
  const invalidate = useInvalidate();
  const { show } = useToast();
  const { busy, run } = useAction();
  const { control, handleSubmit } = useForm<BillPaymentValues>({
    resolver: zodResolver(billPaymentSchema),
    defaultValues: { amount: senToInput(bill.amount_sen), paidOn: todayKL(), note: '', recordInWallet: canSeeFinance },
  });
  const wallet = useController({ control, name: 'recordInWallet' });

  const submit = handleSubmit((v) =>
    run(async () => {
      const amountSen = parseMoneyToSen(v.amount);
      if (amountSen === null) return;
      await markBillPaid({ billId: bill.id, amountSen, paidOn: v.paidOn, note: v.note, recordInWallet: canSeeFinance && v.recordInWallet });
      await invalidate('bills', 'wallet', 'activity');
      show(t('bills.paidMarked'));
      onDone();
    }),
  );

  return (
    <View style={styles.body}>
      <Text variant="bodyStrong">{bill.name}</Text>
      <Text tone="muted">{t('bills.payCycle', { date: formatDate(bill.next_due_date, 'long') })}</Text>
      <FormMoneyField control={control} name="amount" label={t('common.amount')} />
      <FormDateField control={control} name="paidOn" label={t('bills.paidOn')} maximumDate={todayKL()} />
      {canSeeFinance ? (
        <SwitchRow icon="wallet-outline" label={t('bills.recordInWallet')} value={wallet.field.value} onValueChange={wallet.field.onChange} />
      ) : null}
      <FormTextField control={control} name="note" label={t('common.notes')} placeholder={t('common.notesPlaceholder')} optional maxLength={300} />
      <Button title={t('bills.markPaid')} icon="checkmark-circle-outline" onPress={() => void submit()} loading={busy} fullWidth />
    </View>
  );
}

const styles = StyleSheet.create({
  body: { gap: spacing.md },
});
