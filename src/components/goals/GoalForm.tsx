import { zodResolver } from '@hookform/resolvers/zod';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useController, useForm, useWatch } from 'react-hook-form';
import { Pressable, StyleSheet, View } from 'react-native';

import { FormDateField, FormMoneyField, FormTextField } from '@/components/form/FormFields';
import { Button, SwitchRow, Text } from '@/components/ui';
import { GOAL_ICONS, goalIcon } from '@/features/goals/progress';
import { useAction } from '@/hooks/useAction';
import { addMonths, todayKL } from '@/lib/dates';
import { parseMoneyToSen, senToInput } from '@/lib/money';
import { goalSchema, type GoalValues } from '@/lib/validation';
import { useCurrentFamily } from '@/providers/FamilyProvider';
import { useI18n } from '@/providers/I18nProvider';
import { useAppTheme } from '@/providers/ThemeProvider';
import { createGoal, updateGoal } from '@/services/goals';
import { radius, spacing } from '@/theme/tokens';
import type { SavingsGoalRow } from '@/types/database';

function defaults(goal: SavingsGoalRow | null): GoalValues {
  return {
    name: goal?.name ?? '',
    icon: goal ? goalIcon(goal.icon) : 'wallet',
    target: goal ? senToInput(goal.target_sen) : '',
    hasTargetDate: goal ? goal.target_date !== null : true,
    targetDate: goal?.target_date ?? addMonths(todayKL(), 6),
    notes: goal?.notes ?? '',
  };
}

const PRESETS: { key: 'raya' | 'umrah' | 'holiday' | 'school' | 'emergency'; icon: string }[] = [
  { key: 'raya', icon: 'moon' },
  { key: 'umrah', icon: 'airplane' },
  { key: 'holiday', icon: 'airplane' },
  { key: 'school', icon: 'school' },
  { key: 'emergency', icon: 'medkit' },
];

export function GoalForm({ goal, onSaved }: { goal: SavingsGoalRow | null; onSaved: (id: string) => void }) {
  const { t } = useI18n();
  const { colors } = useAppTheme();
  const { familyId } = useCurrentFamily();
  const { busy, run } = useAction();
  const { control, handleSubmit, setValue } = useForm<GoalValues>({ resolver: zodResolver(goalSchema), defaultValues: defaults(goal) });
  const hasTargetDate = useWatch({ control, name: 'hasTargetDate' });
  const icon = useController({ control, name: 'icon' });
  const dateToggle = useController({ control, name: 'hasTargetDate' });

  const onSubmit = handleSubmit((v) =>
    run(async () => {
      const targetSen = parseMoneyToSen(v.target);
      if (targetSen === null) return;
      const input = {
        name: v.name.trim(),
        icon: v.icon,
        targetSen,
        targetDate: v.hasTargetDate ? v.targetDate : null,
        notes: v.notes.trim() || null,
      };
      if (goal) {
        await updateGoal(goal.id, input);
        onSaved(goal.id);
      } else {
        const created = await createGoal(familyId, input);
        onSaved(created.id);
      }
    }),
  );

  return (
    <View style={styles.form}>
      {!goal ? (
        <View style={styles.block}>
          <Text variant="label" tone="muted">
            {t('goals.ideas')}
          </Text>
          <View style={styles.wrap}>
            {PRESETS.map((p) => (
              <Pressable
                key={p.key}
                onPress={() => {
                  setValue('name', t(`goals.preset_${p.key}`), { shouldValidate: true });
                  setValue('icon', p.icon);
                }}
                accessibilityRole="button"
                style={({ pressed }) => [styles.preset, { backgroundColor: colors.surfaceAlt, opacity: pressed ? 0.7 : 1 }]}
              >
                <Ionicons name={goalIcon(p.icon)} size={16} color={colors.primary} />
                <Text variant="caption">{t(`goals.preset_${p.key}`)}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}

      <FormTextField control={control} name="name" label={t('goals.name')} placeholder={t('goals.namePlaceholder')} maxLength={60} />

      <View style={styles.block}>
        <Text variant="label" tone="muted">
          {t('goals.icon')}
        </Text>
        <View style={styles.wrap}>
          {GOAL_ICONS.map((name) => {
            const selected = icon.field.value === name;
            return (
              <Pressable
                key={name}
                onPress={() => icon.field.onChange(name)}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                accessibilityLabel={name}
                style={[
                  styles.iconChoice,
                  { backgroundColor: selected ? colors.primary : colors.surfaceAlt, borderColor: selected ? colors.primary : colors.border },
                ]}
              >
                <Ionicons name={name} size={20} color={selected ? colors.onPrimary : colors.textMuted} />
              </Pressable>
            );
          })}
        </View>
      </View>

      <FormMoneyField control={control} name="target" label={t('goals.target')} />

      <SwitchRow label={t('goals.setTargetDate')} value={dateToggle.field.value} onValueChange={dateToggle.field.onChange} icon="calendar-outline" />
      {hasTargetDate ? <FormDateField control={control} name="targetDate" label={t('goals.targetDate')} minimumDate={todayKL()} /> : null}

      <FormTextField control={control} name="notes" label={t('common.notes')} multiline maxLength={500} />

      <Text variant="caption" tone="subtle">
        {t('goals.disclaimer')}
      </Text>
      <Button title={t('common.save')} onPress={() => void onSubmit()} loading={busy} fullWidth />
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: spacing.lg },
  block: { gap: spacing.sm },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  preset: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: radius.pill },
  iconChoice: { width: 44, height: 44, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
});
