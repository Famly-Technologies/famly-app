import { useQuery } from '@tanstack/react-query';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { reminderLabel } from '@/components/calendar/EventForm';
import { Avatar, Badge, Button, Card, Divider, ErrorState, IconButton, ListRow, LoadingState, Screen, SectionHeader, Text, useToast } from '@/components/ui';
import { canEditOwnedRecord } from '@/features/family/permissions';
import { useInvalidate } from '@/hooks/queries';
import { useAction } from '@/hooks/useAction';
import { confirmAction } from '@/lib/confirm';
import { addDays, diffDays, isDateString, klDateOf } from '@/lib/dates';
import { qk } from '@/lib/query';
import { useCurrentFamily } from '@/providers/FamilyProvider';
import { useI18n } from '@/providers/I18nProvider';
import { useAppTheme } from '@/providers/ThemeProvider';
import { deleteEvent, getEvent } from '@/services/calendar';
import { spacing } from '@/theme/tokens';

export default function EventDetailScreen() {
  const { id, date } = useLocalSearchParams<{ id: string; date?: string }>();
  const { t, formatDate, formatTime } = useI18n();
  const { colors } = useAppTheme();
  const { familyId, userId, role, memberName, member } = useCurrentFamily();
  const invalidate = useInvalidate();
  const { show } = useToast();
  const { run } = useAction();
  const q = useQuery({ queryKey: qk.event(familyId, id), queryFn: () => getEvent(familyId, id) });

  if (q.isPending) return <LoadingState />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;

  const e = q.data;
  const canEdit = canEditOwnedRecord(role, userId, e.created_by);
  const shownDate = date && isDateString(date) ? date : klDateOf(e.starts_at);
  const endDate = klDateOf(e.ends_at);
  const firstDate = klDateOf(e.starts_at);
  // For a recurring occurrence, shift the end date by the same offset as the start.
  const multiDay = endDate !== firstDate;
  const shownEnd = addDays(shownDate, diffDays(firstDate, endDate));
  const when = e.all_day
    ? `${formatDate(shownDate, 'long')}${multiDay ? ` – ${formatDate(shownEnd, 'long')}` : ''} · ${t('calendar.allDayLabel')}`
    : multiDay
      ? t('calendar.timeRange', { start: `${formatDate(shownDate, 'long')}, ${formatTime(e.starts_at)}`, end: `${formatDate(shownEnd, 'long')}, ${formatTime(e.ends_at)}` })
      : `${formatDate(shownDate, 'long')} · ${t('calendar.timeRange', { start: formatTime(e.starts_at), end: formatTime(e.ends_at) })}`;

  const onDelete = async () => {
    const ok = await confirmAction({
      title: t('common.delete'),
      message: e.recurrence !== 'NONE' ? `${t('calendar.deleteConfirm')} ${t('calendar.deleteRecurringConfirm')}` : t('calendar.deleteConfirm'),
      confirmLabel: t('common.delete'),
      cancelLabel: t('common.cancel'),
      destructive: true,
    });
    if (!ok) return;
    const done = await run(async () => {
      await deleteEvent(e.id);
      return true;
    });
    if (done) {
      void invalidate('events', 'activity');
      show(t('common.deleted'));
      router.back();
    }
  };

  return (
    <>
      <Stack.Screen
        options={{
          headerRight: canEdit
            ? () => <IconButton icon="create-outline" accessibilityLabel={t('common.edit')} onPress={() => router.push({ pathname: '/calendar/[id]/edit', params: { id: e.id } })} />
            : undefined,
        }}
      />
      <Screen refreshing={q.isRefetching} onRefresh={() => void q.refetch()}>
        <Card>
          <View style={[styles.colorBar, { backgroundColor: e.color ?? colors.primary }]} />
          <Text variant="title">{e.title}</Text>
          <Text tone="muted" style={styles.when}>
            {when}
          </Text>
          {e.recurrence !== 'NONE' ? (
            <View style={styles.badges}>
              <Badge
                icon="repeat"
                label={`${t(`calendar.${e.recurrence}`)}${e.recurrence_until ? ` · ${t('calendar.repeatUntil')} ${formatDate(e.recurrence_until, 'short')}` : ''}`}
              />
            </View>
          ) : null}
        </Card>

        <Card padded={false} style={styles.section}>
          {e.location ? (
            <>
              <ListRow icon="location-outline" title={t('calendar.location')} subtitle={e.location} />
              <Divider />
            </>
          ) : null}
          <ListRow
            icon="notifications-outline"
            title={t('calendar.reminders')}
            subtitle={e.reminder_minutes.length ? e.reminder_minutes.map((m) => reminderLabel(m, t)).join(', ') : t('common.none')}
          />
          {e.description ? (
            <>
              <Divider />
              <ListRow icon="document-text-outline" title={t('calendar.description')} subtitle={e.description} />
            </>
          ) : null}
          <Divider />
          <ListRow icon="person-circle-outline" title={t('calendar.createdBy', { name: e.created_by ? memberName(e.created_by) : t('common.formerMember') })} />
        </Card>

        <SectionHeader title={t('calendar.participants')} />
        {e.participantIds.length === 0 ? (
          <Text tone="muted">{t('common.none')}</Text>
        ) : (
          <Card padded={false}>
            {e.participantIds.map((pid, i) => {
              const m = member(pid);
              return (
                <View key={pid}>
                  {i > 0 ? <Divider /> : null}
                  <ListRow left={<Avatar name={m?.name} path={m?.avatarPath} size={32} seed={pid} />} title={pid === userId ? t('common.you') : memberName(pid)} />
                </View>
              );
            })}
          </Card>
        )}

        {canEdit ? <Button title={t('common.delete')} icon="trash-outline" variant="dangerGhost" onPress={() => void onDelete()} fullWidth style={styles.section} /> : null}
      </Screen>
    </>
  );
}

const styles = StyleSheet.create({
  colorBar: { width: 40, height: 6, borderRadius: 3, marginBottom: spacing.md },
  when: { marginTop: spacing.xs },
  badges: { flexDirection: 'row', marginTop: spacing.sm },
  section: { marginTop: spacing.lg },
});
