import { zodResolver } from '@hookform/resolvers/zod';
import { useController, useForm, useWatch } from 'react-hook-form';
import { StyleSheet, View } from 'react-native';

import { MemberPicker } from '@/components/app/Pickers';
import { FormDateField, FormMoneyField, FormTextField } from '@/components/form/FormFields';
import { Button, SegmentedControl, Text } from '@/components/ui';
import { useAction } from '@/hooks/useAction';
import { todayKL } from '@/lib/dates';
import { formatSen, parseMoneyToSen } from '@/lib/money';
import { goalEntrySchema, type GoalEntryValues } from '@/lib/validation';
import { useCurrentFamily } from '@/providers/FamilyProvider';
import { useI18n } from '@/providers/I18nProvider';
import { addGoalEntry } from '@/services/goals';
import { spacing } from '@/theme/tokens';

export function EntryForm({
  goalId,
  savedSen,
  initialKind,
  onSaved,
}: {
  goalId: string;
  savedSen: number;
  initialKind: 'DEPOSIT' | 'WITHDRAW';
  onSaved: () => void;
}) {
  const { t } = useI18n();
  const { familyId, members, userId } = useCurrentFamily();
  const { busy, run } = useAction();
  const { control, handleSubmit, setError } = useForm<GoalEntryValues>({
    resolver: zodResolver(goalEntrySchema),
    defaultValues: { kind: initialKind, amount: '', memberId: userId, date: todayKL(), note: '' },
  });
  const kind = useController({ control, name: 'kind' });
  const member = useController({ control, name: 'memberId' });
  const currentKind = useWatch({ control, name: 'kind' });

  const onSubmit = handleSubmit((v) =>
    run(async () => {
      const amountSen = parseMoneyToSen(v.amount);
      if (amountSen === null) return;
      if (v.kind === 'WITHDRAW' && amountSen > savedSen) {
        setError('amount', { message: 'validation.goalWithdrawTooMuch' });
        return;
      }
      await addGoalEntry({
        familyId,
        goalId,
        amountSen: v.kind === 'DEPOSIT' ? amountSen : -amountSen,
        memberId: v.memberId,
        entryDate: v.date,
        note: v.note.trim() || null,
      });
      onSaved();
    }),
  );

  return (
    <View style={styles.form}>
      <SegmentedControl
        value={kind.field.value}
        onChange={kind.field.onChange}
        options={[
          { value: 'DEPOSIT', label: t('goals.deposit') },
          { value: 'WITHDRAW', label: t('goals.withdraw') },
        ]}
      />
      <FormMoneyField control={control} name="amount" label={t('common.amount')} />
      {currentKind === 'WITHDRAW' ? (
        <Text variant="caption" tone="muted">
          {t('goals.available', { amount: formatSen(savedSen) })}
        </Text>
      ) : null}
      <MemberPicker
        label={currentKind === 'DEPOSIT' ? t('goals.byMember') : t('goals.takenBy')}
        members={members}
        value={member.field.value}
        onChange={member.field.onChange}
        allowNone
        currentUserId={userId}
      />
      <FormDateField control={control} name="date" label={t('common.date')} maximumDate={todayKL()} />
      <FormTextField control={control} name="note" label={t('common.notes')} maxLength={200} />
      <Button title={t('common.save')} onPress={() => void onSubmit()} loading={busy} fullWidth />
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: spacing.md },
});
