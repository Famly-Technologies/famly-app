import { zodResolver } from '@hookform/resolvers/zod';
import { useController, useForm, useWatch } from 'react-hook-form';
import { StyleSheet, View } from 'react-native';

import { CategoryPicker, MemberPicker } from '@/components/app/Pickers';
import { FormDateField, FormMoneyField, FormTextField } from '@/components/form/FormFields';
import { Button, ChipGroup, SwitchRow, Text } from '@/components/ui';
import { BILL_CATEGORIES, BILL_PRESETS } from '@/constants/categories';
import { useAction } from '@/hooks/useAction';
import { todayKL } from '@/lib/dates';
import { parseMoneyToSen, senToInput } from '@/lib/money';
import { billSchema, type BillValues } from '@/lib/validation';
import { useCurrentFamily } from '@/providers/FamilyProvider';
import { useI18n } from '@/providers/I18nProvider';
import { createBill, updateBill } from '@/services/bills';
import { spacing } from '@/theme/tokens';
import type { BillRow } from '@/types/database';

const RECURRENCES = ['NONE', 'WEEKLY', 'MONTHLY', 'YEARLY', 'CUSTOM'] as const;
const REMINDER_DAYS = [0, 1, 2, 3, 5, 7] as const;

function defaults(bill: BillRow | null): BillValues {
  return {
    name: bill?.name ?? '',
    provider: bill?.provider ?? '',
    amount: bill ? senToInput(bill.amount_sen) : '',
    category: bill?.category ?? 'electricity',
    recurrence: bill?.recurrence ?? 'MONTHLY',
    intervalDays: bill?.interval_days ? String(bill.interval_days) : '30',
    nextDueDate: bill?.next_due_date ?? todayKL(),
    assignedTo: bill?.assigned_to ?? null,
    remindersEnabled: bill?.reminders_enabled ?? true,
    reminderDaysBefore: bill?.reminder_days_before ?? 3,
    notes: bill?.notes ?? '',
  };
}

export function BillForm({ bill, onSaved }: { bill: BillRow | null; onSaved: (id: string) => void }) {
  const { t, tDynamic } = useI18n();
  const { familyId, members, userId } = useCurrentFamily();
  const { busy, run } = useAction();
  const { control, handleSubmit, setValue } = useForm<BillValues>({ resolver: zodResolver(billSchema), defaultValues: defaults(bill) });
  const [recurrence, remindersEnabled] = useWatch({ control, name: ['recurrence', 'remindersEnabled'] });
  const category = useController({ control, name: 'category' });
  const assigned = useController({ control, name: 'assignedTo' });
  const reminderDays = useController({ control, name: 'reminderDaysBefore' });

  const onSubmit = handleSubmit((v) =>
    run(async () => {
      const amountSen = parseMoneyToSen(v.amount);
      if (amountSen === null) return;
      const payload = {
        name: v.name.trim(),
        provider: v.provider.trim() || null,
        amount_sen: amountSen,
        category: v.category,
        recurrence: v.recurrence,
        interval_days: v.recurrence === 'CUSTOM' ? Number(v.intervalDays) : null,
        next_due_date: v.nextDueDate,
        assigned_to: v.assignedTo,
        reminders_enabled: v.remindersEnabled,
        reminder_days_before: v.reminderDaysBefore,
        notes: v.notes.trim() || null,
      };
      if (bill) {
        await updateBill(bill.id, payload);
        onSaved(bill.id);
      } else {
        const created = await createBill({ family_id: familyId, ...payload });
        onSaved(created.id);
      }
    }),
  );

  return (
    <View style={styles.form}>
      {!bill ? (
        <View style={styles.block}>
          <Text variant="label" tone="muted">
            {t('bills.presets')}
          </Text>
          <ChipGroup
            scroll
            value={null}
            onChange={(key) => {
              const preset = BILL_PRESETS.find((p) => `${p.name}|${p.provider}` === key);
              if (!preset) return;
              setValue('name', tDynamic(`categories.${preset.category}`, preset.name), { shouldValidate: true });
              setValue('provider', preset.provider);
              setValue('category', preset.category);
            }}
            options={BILL_PRESETS.map((p) => ({
              value: `${p.name}|${p.provider}`,
              label: p.provider || tDynamic(`categories.${p.category}`, p.name),
              icon: BILL_CATEGORIES.find((c) => c.key === p.category)?.icon,
            }))}
          />
        </View>
      ) : null}
      <FormTextField control={control} name="name" label={t('bills.name')} placeholder={t('bills.namePlaceholder')} maxLength={80} />
      <FormTextField control={control} name="provider" label={t('bills.provider')} placeholder={t('bills.providerPlaceholder')} optional maxLength={80} />
      <FormMoneyField control={control} name="amount" label={t('common.amount')} />
      <CategoryPicker label={t('common.category')} categories={BILL_CATEGORIES} value={category.field.value} onChange={category.field.onChange} />
      <FormDateField control={control} name="nextDueDate" label={t('bills.nextDue')} />
      <View style={styles.block}>
        <Text variant="label" tone="muted">
          {t('bills.recurrence')}
        </Text>
        <ChipGroup
          value={recurrence}
          onChange={(v) => setValue('recurrence', v, { shouldValidate: true })}
          options={RECURRENCES.map((r) => ({ value: r, label: t(`bills.${r}`) }))}
        />
      </View>
      {recurrence === 'CUSTOM' ? (
        <FormTextField control={control} name="intervalDays" label={t('bills.everyNDays')} keyboardType="number-pad" maxLength={3} />
      ) : null}
      <MemberPicker
        label={t('bills.assignedTo')}
        members={members}
        value={assigned.field.value}
        onChange={assigned.field.onChange}
        allowNone
        currentUserId={userId}
      />
      <SwitchRow
        icon="notifications-outline"
        label={t('bills.reminders')}
        value={remindersEnabled}
        onValueChange={(v) => setValue('remindersEnabled', v)}
      />
      {remindersEnabled ? (
        <ChipGroup
          scroll
          value={String(reminderDays.field.value)}
          onChange={(v) => reminderDays.field.onChange(Number(v))}
          options={REMINDER_DAYS.map((d) => ({
            value: String(d),
            label: d === 0 ? t('bills.remindOnDayShort') : t('bills.remindDaysBeforeShort', { count: d }),
          }))}
        />
      ) : null}
      <FormTextField control={control} name="notes" label={t('common.notes')} placeholder={t('common.notesPlaceholder')} multiline optional maxLength={1000} />
      <Button title={bill ? t('common.saveChanges') : t('bills.add')} onPress={() => void onSubmit()} loading={busy} fullWidth size="lg" />
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: spacing.lg },
  block: { gap: spacing.sm },
});
