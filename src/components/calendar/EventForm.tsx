import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useRef } from 'react';
import { useController, useForm, useWatch } from 'react-hook-form';
import { Pressable, StyleSheet, View } from 'react-native';

import { PlusHint } from '@/components/app/Plus';
import { MemberMultiPicker } from '@/components/app/Pickers';
import { FormDateField, FormTextField, FormTimeField } from '@/components/form/FormFields';
import { Button, Chip, ChipGroup, DateField, SwitchRow, Text } from '@/components/ui';
import { useAction } from '@/hooks/useAction';
import { addDays, diffDays, isDateString, klDateOf, klTimeOf, klToISO, todayKL, type DateString } from '@/lib/dates';
import { eventSchema, type EventValues } from '@/lib/validation';
import { useCurrentFamily } from '@/providers/FamilyProvider';
import { useI18n } from '@/providers/I18nProvider';
import { useAppTheme } from '@/providers/ThemeProvider';
import { createEvent, updateEvent, type EventWithParticipants } from '@/services/calendar';
import { eventColors, spacing } from '@/theme/tokens';

export const REMINDER_OPTIONS = [0, 5, 10, 15, 30, 60, 120, 1440, 2880, 10080] as const;
const RECURRENCES = ['NONE', 'DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'] as const;

export function reminderLabel(minutes: number, t: ReturnType<typeof useI18n>['t']): string {
  if (minutes === 0) return t('calendar.reminderAt');
  if (minutes === 10080) return t('calendar.reminderWeek');
  if (minutes % 1440 === 0) return t('calendar.reminderDays', { count: minutes / 1440 });
  if (minutes % 60 === 0) return t('calendar.reminderHours', { count: minutes / 60 });
  return t('calendar.reminderMinutes', { count: minutes });
}

function defaults(event: EventWithParticipants | null, date: DateString | undefined, userId: string): EventValues {
  if (event) {
    return {
      title: event.title,
      description: event.description ?? '',
      location: event.location ?? '',
      date: klDateOf(event.starts_at),
      startTime: klTimeOf(event.starts_at),
      endDate: klDateOf(event.ends_at),
      endTime: klTimeOf(event.ends_at),
      allDay: event.all_day,
      recurrence: event.recurrence,
      recurrenceUntil: event.recurrence_until,
      reminderMinutes: event.reminder_minutes,
      participantIds: event.participantIds,
      color: event.color,
    };
  }
  const d = date && date >= todayKL() ? date : todayKL();
  return {
    title: '',
    description: '',
    location: '',
    date: d,
    startTime: '19:00',
    endDate: d,
    endTime: '20:00',
    allDay: false,
    recurrence: 'NONE',
    recurrenceUntil: null,
    reminderMinutes: [30],
    participantIds: [userId],
    color: eventColors[0],
  };
}

export function EventForm({ event, initialDate, onSaved }: { event: EventWithParticipants | null; initialDate?: DateString; onSaved: (id: string) => void }) {
  const { t } = useI18n();
  const { colors } = useAppTheme();
  const { familyId, members, userId, entitlements } = useCurrentFamily();
  const { busy, run } = useAction();
  const { control, handleSubmit, setValue, getValues } = useForm<EventValues>({
    resolver: zodResolver(eventSchema),
    defaultValues: defaults(event, initialDate, userId),
  });
  const [allDay, recurrence, recurrenceUntil, date] = useWatch({ control, name: ['allDay', 'recurrence', 'recurrenceUntil', 'date'] });
  const reminders = useController({ control, name: 'reminderMinutes' });
  const participants = useController({ control, name: 'participantIds' });
  const color = useController({ control, name: 'color' });
  const maxReminders = entitlements.max_event_reminders;

  // Moving the start date moves the end date by the same number of days, so the
  // event keeps its length. Without this, picking an earlier start left the end
  // on the original day and silently created a multi-day event.
  const prevStart = useRef(date);
  useEffect(() => {
    const prev = prevStart.current;
    prevStart.current = date;
    if (prev === date || !isDateString(prev) || !isDateString(date)) return;
    const end = getValues('endDate');
    if (!isDateString(end)) return;
    setValue('endDate', addDays(end, diffDays(prev, date)), { shouldValidate: true });
  }, [date, getValues, setValue]);

  const toggleReminder = (m: number) => {
    const current = reminders.field.value;
    if (current.includes(m)) reminders.field.onChange(current.filter((x) => x !== m));
    else if (current.length < maxReminders) reminders.field.onChange([...current, m].sort((a, b) => a - b));
    else if (maxReminders === 1) reminders.field.onChange([m]);
  };

  const submit = handleSubmit((v) =>
    run(async () => {
      const payload = {
        title: v.title.trim(),
        description: v.description.trim() || null,
        location: v.location.trim() || null,
        starts_at: klToISO(v.date, v.allDay ? '00:00' : v.startTime),
        ends_at: klToISO(v.endDate, v.allDay ? '23:59' : v.endTime),
        all_day: v.allDay,
        recurrence: v.recurrence,
        recurrence_until: v.recurrence === 'NONE' ? null : v.recurrenceUntil,
        reminder_minutes: v.reminderMinutes.slice(0, maxReminders),
        color: v.color,
      };
      if (event) {
        await updateEvent(event.id, familyId, payload, v.participantIds);
        onSaved(event.id);
      } else {
        onSaved(await createEvent({ family_id: familyId, ...payload }, v.participantIds));
      }
    }),
  );

  return (
    <View style={styles.form}>
      <FormTextField control={control} name="title" label={t('calendar.eventTitle')} placeholder={t('calendar.eventTitlePlaceholder')} maxLength={100} />
      <SwitchRow icon="sunny-outline" label={t('calendar.allDay')} value={allDay} onValueChange={(v) => setValue('allDay', v)} />
      <View style={styles.row}>
        <View style={styles.flex}>
          <FormDateField control={control} name="date" label={t('calendar.starts')} />
        </View>
        {!allDay ? (
          <View style={styles.flex}>
            <FormTimeField control={control} name="startTime" label=" " />
          </View>
        ) : null}
      </View>
      <View style={styles.row}>
        <View style={styles.flex}>
          <FormDateField control={control} name="endDate" label={t('calendar.ends')} minimumDate={date} />
        </View>
        {!allDay ? (
          <View style={styles.flex}>
            <FormTimeField control={control} name="endTime" label=" " />
          </View>
        ) : null}
      </View>
      <FormTextField control={control} name="location" label={t('calendar.location')} placeholder={t('calendar.locationPlaceholder')} icon="location-outline" optional maxLength={160} />

      <View style={styles.block}>
        <Text variant="label" tone="muted">
          {t('calendar.repeat')}
        </Text>
        <ChipGroup scroll value={recurrence} onChange={(v) => setValue('recurrence', v)} options={RECURRENCES.map((r) => ({ value: r, label: t(`calendar.${r}`) }))} />
      </View>
      {recurrence !== 'NONE' ? (
        <>
          <SwitchRow
            icon="infinite-outline"
            label={t('calendar.forever')}
            value={recurrenceUntil === null}
            onValueChange={(v) => setValue('recurrenceUntil', v ? null : addDays(getValues('date'), 90), { shouldValidate: true })}
          />
          {recurrenceUntil !== null ? (
            <DateField label={t('calendar.repeatUntil')} value={recurrenceUntil} onChange={(v) => setValue('recurrenceUntil', v, { shouldValidate: true })} minimumDate={date} />
          ) : null}
        </>
      ) : null}

      <View style={styles.block}>
        <Text variant="label" tone="muted">
          {t('calendar.reminders')}
        </Text>
        <View style={styles.wrap}>
          {REMINDER_OPTIONS.map((m) => (
            <Chip key={m} label={reminderLabel(m, t)} selected={reminders.field.value.includes(m)} onPress={() => toggleReminder(m)} />
          ))}
        </View>
        <PlusHint text={t('subscription.hintReminders')} />
      </View>

      <MemberMultiPicker label={t('calendar.participants')} members={members} value={participants.field.value} onChange={participants.field.onChange} currentUserId={userId} />

      <View style={styles.block}>
        <Text variant="label" tone="muted">
          {t('calendar.color')}
        </Text>
        <View style={styles.wrap}>
          {eventColors.map((c) => (
            <Pressable
              key={c}
              onPress={() => color.field.onChange(c)}
              accessibilityRole="radio"
              accessibilityState={{ selected: color.field.value === c }}
              accessibilityLabel={c}
              style={[styles.swatch, { backgroundColor: c, borderColor: color.field.value === c ? colors.text : 'transparent' }]}
            />
          ))}
        </View>
      </View>

      <FormTextField control={control} name="description" label={t('calendar.description')} placeholder={t('common.notesPlaceholder')} multiline optional maxLength={1000} />
      <Button title={event ? t('common.saveChanges') : t('calendar.newEvent')} onPress={() => void submit()} loading={busy} fullWidth size="lg" />
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: spacing.lg },
  flex: { flex: 1 },
  row: { flexDirection: 'row', gap: spacing.md, alignItems: 'flex-end' },
  block: { gap: spacing.sm },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  swatch: { width: 40, height: 40, borderRadius: 20, borderWidth: 3 },
});
