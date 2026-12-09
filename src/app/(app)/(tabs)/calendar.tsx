import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { EventRow } from '@/components/app/ItemCards';
import { TabHeader } from '@/components/app/TabHeader';
import { EmptyState, ErrorState, Fab, IconButton, Screen, SectionHeader, SegmentedControl, SkeletonList, Text } from '@/components/ui';
import { expandEvents, groupByDate, type Occurrence } from '@/features/calendar/recurrence';
import { useEvents } from '@/hooks/queries';
import { addDays, addMonths, dayOfWeek, endOfMonth, isSameMonth, klToISO, monthGrid, parseDate, startOfMonth, startOfWeek, todayKL, weekDates } from '@/lib/dates';
import { useI18n } from '@/providers/I18nProvider';
import { useAppTheme } from '@/providers/ThemeProvider';
import { radius, spacing } from '@/theme/tokens';

type View3 = 'month' | 'week' | 'agenda';
const AGENDA_DAYS = 60;

export default function CalendarTab() {
  const { t, monthName, weekdayName, formatDate, formatRelativeDay } = useI18n();
  const { colors } = useAppTheme();
  const today = todayKL();
  const [view, setView] = useState<View3>('month');
  const [selected, setSelected] = useState(today);

  // Range of dates the current view needs.
  const [rangeStart, rangeEnd] = useMemo(() => {
    if (view === 'month') {
      const grid = monthGrid(selected);
      return [grid[0], grid[grid.length - 1]];
    }
    if (view === 'week') {
      const w = weekDates(selected);
      return [w[0], w[6]];
    }
    return [today, addDays(today, AGENDA_DAYS)];
  }, [view, selected, today]);

  const loadFrom = rangeStart < addDays(today, -60) ? rangeStart : addDays(today, -60);
  const events = useEvents(loadFrom);
  const byDate = useMemo(() => {
    const occ = expandEvents(events.data ?? [], klToISO(rangeStart), klToISO(addDays(rangeEnd, 1)));
    return groupByDate(occ);
  }, [events.data, rangeStart, rangeEnd]);

  const open = (o: Occurrence) => router.push({ pathname: '/calendar/[id]', params: { id: o.event.id, date: o.date } });
  const { year, month } = parseDate(selected);

  const shift = (dir: 1 | -1) => {
    if (view === 'month') setSelected(startOfMonth(addMonths(startOfMonth(selected), dir)));
    else if (view === 'week') setSelected(addDays(startOfWeek(selected), 7 * dir));
  };

  const dayList = (date: string) => byDate.get(date) ?? [];

  return (
    <View style={styles.flex}>
      <Screen safeTop refreshing={events.isRefetching} onRefresh={() => void events.refetch()}>
        <TabHeader
          title={t('calendar.title')}
          right={
            selected !== today ? (
              <Pressable onPress={() => setSelected(today)} accessibilityRole="button" hitSlop={8}>
                <Text variant="label" tone="primary">
                  {t('common.today')}
                </Text>
              </Pressable>
            ) : undefined
          }
        />
        <SegmentedControl
          value={view}
          onChange={setView}
          options={[
            { value: 'month', label: t('calendar.month') },
            { value: 'week', label: t('calendar.week') },
            { value: 'agenda', label: t('calendar.agenda') },
          ]}
        />

        {view !== 'agenda' ? (
          <View style={styles.nav}>
            <IconButton icon="chevron-back" accessibilityLabel={t('common.previous')} onPress={() => shift(-1)} />
            <Text variant="subheading" align="center" style={styles.flex}>
              {view === 'month'
                ? `${monthName(month)} ${year}`
                : `${formatDate(weekDates(selected)[0], 'dayMonth')} – ${formatDate(weekDates(selected)[6], 'dayMonth')}`}
            </Text>
            <IconButton icon="chevron-forward" accessibilityLabel={t('common.next')} onPress={() => shift(1)} />
          </View>
        ) : null}

        {events.isError ? <ErrorState error={events.error} onRetry={() => void events.refetch()} /> : null}

        {view === 'month' ? (
          <>
            <View style={styles.weekHeader}>
              {monthGrid(selected)
                .slice(0, 7)
                .map((d) => (
                  <Text key={d} variant="tiny" tone="subtle" align="center" style={styles.cell}>
                    {weekdayName(dayOfWeek(d), true)}
                  </Text>
                ))}
            </View>
            <View style={styles.grid}>
              {monthGrid(selected).map((d) => {
                const inMonth = isSameMonth(d, selected);
                const isSel = d === selected;
                const isToday = d === today;
                const count = dayList(d).length;
                return (
                  <Pressable
                    key={d}
                    onPress={() => setSelected(d)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: isSel }}
                    accessibilityLabel={`${formatDate(d, 'long')}${count ? `, ${count}` : ''}`}
                    style={[styles.cell, styles.day, isSel && { backgroundColor: colors.primary }, !isSel && isToday && { backgroundColor: colors.primarySoft }]}>
                    <Text variant="bodyStrong" tone={isSel ? 'inverse' : inMonth ? 'default' : 'subtle'}>
                      {Number(d.slice(8, 10))}
                    </Text>
                    <View style={styles.dots}>
                      {dayList(d)
                        .slice(0, 3)
                        .map((o) => (
                          <View key={o.key} style={[styles.dot, { backgroundColor: isSel ? colors.onPrimary : (o.event.color ?? colors.primary) }]} />
                        ))}
                    </View>
                  </Pressable>
                );
              })}
            </View>
            <SectionHeader title={formatRelativeDay(selected, today)} />
            {events.isPending ? (
              <SkeletonList rows={2} />
            ) : dayList(selected).length === 0 ? (
              <Text tone="muted">{t('calendar.noEventsDay')}</Text>
            ) : (
              <View style={styles.list}>
                {dayList(selected).map((o) => (
                  <EventRow key={o.key} occurrence={o} onPress={() => open(o)} />
                ))}
              </View>
            )}
          </>
        ) : view === 'week' ? (
          <View style={styles.list}>
            {weekDates(selected).map((d) => (
              <View key={d} style={styles.weekDay}>
                <Text variant="label" tone={d === today ? 'primary' : 'muted'}>
                  {formatDate(d, 'weekday')}
                </Text>
                {dayList(d).length === 0 ? (
                  <Text variant="caption" tone="subtle">
                    —
                  </Text>
                ) : (
                  dayList(d).map((o) => <EventRow key={o.key} occurrence={o} onPress={() => open(o)} />)
                )}
              </View>
            ))}
          </View>
        ) : events.isPending ? (
          <SkeletonList />
        ) : byDate.size === 0 ? (
          <EmptyState icon="calendar-outline" title={t('calendar.noEvents')} message={t('calendar.noEventsBody')} actionLabel={t('calendar.newEvent')} onAction={() => router.push('/calendar/new')} />
        ) : (
          <View style={styles.list}>
            {[...byDate.entries()]
              .filter(([d]) => d >= today && d <= endOfMonth(addMonths(today, 2)))
              .map(([d, occ]) => (
                <View key={d} style={styles.weekDay}>
                  <Text variant="label" tone={d === today ? 'primary' : 'muted'}>
                    {formatRelativeDay(d, today)}
                  </Text>
                  {occ.map((o) => (
                    <EventRow key={o.key} occurrence={o} onPress={() => open(o)} />
                  ))}
                </View>
              ))}
          </View>
        )}
        <View style={styles.fabSpace} />
      </Screen>
      <Fab accessibilityLabel={t('calendar.newEvent')} onPress={() => router.push({ pathname: '/calendar/new', params: { date: selected } })} />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  nav: { flexDirection: 'row', alignItems: 'center', marginTop: spacing.md },
  weekHeader: { flexDirection: 'row', marginTop: spacing.sm },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: `${100 / 7}%` },
  day: { alignItems: 'center', justifyContent: 'center', minHeight: 46, borderRadius: radius.md, paddingVertical: 4 },
  dots: { flexDirection: 'row', gap: 2, height: 6, marginTop: 2 },
  dot: { width: 5, height: 5, borderRadius: 3 },
  list: { gap: spacing.sm },
  weekDay: { gap: spacing.xs, marginBottom: spacing.sm },
  fabSpace: { height: 80 },
});
