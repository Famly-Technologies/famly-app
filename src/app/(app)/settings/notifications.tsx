import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Linking, Platform, StyleSheet, View } from 'react-native';

import { Button, Card, ChipGroup, Divider, ErrorState, LoadingState, Screen, SectionHeader, SwitchRow, Text } from '@/components/ui';
import { getPermissionStatus, requestPermission } from '@/features/notifications/useNotificationScheduler';
import { useNotificationPrefs } from '@/hooks/queries';
import { useAction } from '@/hooks/useAction';
import { qk } from '@/lib/query';
import { useCurrentFamily } from '@/providers/FamilyProvider';
import { useI18n } from '@/providers/I18nProvider';
import { updateNotificationPrefs } from '@/services/profile';
import { spacing } from '@/theme/tokens';
import type { NotificationPreferencesRow } from '@/types/database';

type BoolPref = 'bills_upcoming' | 'bills_overdue' | 'settlements' | 'events' | 'invitations' | 'shopping';
const DAYS = [0, 1, 2, 3, 5, 7] as const;

export default function NotificationSettingsScreen() {
  const { t } = useI18n();
  const { userId } = useCurrentFamily();
  const prefs = useNotificationPrefs();
  const client = useQueryClient();
  const { run } = useAction();
  const permission = useQuery({ queryKey: ['notificationPermission'], queryFn: getPermissionStatus, enabled: Platform.OS !== 'web' });

  const update = (patch: Partial<Omit<NotificationPreferencesRow, 'user_id' | 'updated_at'>>) =>
    run(async () => {
      const key = qk.notificationPrefs(userId);
      const previous = client.getQueryData<NotificationPreferencesRow>(key);
      if (previous) client.setQueryData(key, { ...previous, ...patch });
      try {
        client.setQueryData(key, await updateNotificationPrefs(userId, patch));
      } catch (e) {
        if (previous) client.setQueryData(key, previous);
        throw e;
      }
    });

  const enable = () =>
    run(async () => {
      const granted = await requestPermission();
      await permission.refetch();
      if (!granted) await Linking.openSettings();
    });

  if (prefs.isPending) return <LoadingState />;
  if (prefs.isError) return <ErrorState error={prefs.error} onRetry={() => void prefs.refetch()} />;
  const p = prefs.data;

  const rows: { key: BoolPref; label: string; icon: React.ComponentProps<typeof SwitchRow>['icon'] }[] = [
    { key: 'bills_upcoming', label: t('notifications.billsUpcoming'), icon: 'receipt-outline' },
    { key: 'bills_overdue', label: t('notifications.billsOverdue'), icon: 'alert-circle-outline' },
    { key: 'events', label: t('notifications.events'), icon: 'calendar-outline' },
    { key: 'settlements', label: t('notifications.settlements'), icon: 'swap-horizontal-outline' },
    { key: 'invitations', label: t('notifications.invitations'), icon: 'person-add-outline' },
    { key: 'shopping', label: t('notifications.shopping'), icon: 'cart-outline' },
  ];

  return (
    <Screen>
      {Platform.OS === 'web' ? (
        <Card tone="soft">
          <Text>{t('notifications.webNote')}</Text>
        </Card>
      ) : null}

      {permission.data && permission.data !== 'granted' ? (
        <Card tone="soft">
          <Text>{t('notifications.permissionDenied')}</Text>
          <Button
            title={permission.data === 'denied' ? t('notifications.openSettings') : t('notifications.enable')}
            icon="notifications-outline"
            size="sm"
            style={styles.mt}
            onPress={() => (permission.data === 'denied' ? void Linking.openSettings() : void enable())}
          />
        </Card>
      ) : null}

      <SectionHeader title={t('notifications.title')} />
      <Card padded={false}>
        {rows.map((r, i) => (
          <View key={r.key}>
            {i > 0 ? <Divider /> : null}
            <View style={styles.row}>
              <SwitchRow icon={r.icon} label={r.label} value={p[r.key]} onValueChange={(v) => void update({ [r.key]: v })} />
            </View>
          </View>
        ))}
      </Card>

      <SectionHeader title={t('notifications.billReminderDays')} />
      <ChipGroup
        scroll
        value={String(p.bill_reminder_days)}
        onChange={(v) => void update({ bill_reminder_days: Number(v) })}
        options={DAYS.map((d) => ({ value: String(d), label: d === 0 ? t('bills.remindOnDay') : t('bills.remindDaysBefore', { count: d }) }))}
      />
      {Platform.OS !== 'web' ? (
        <Text variant="caption" tone="subtle" style={styles.mt}>
          {t('notifications.deviceNote')}
        </Text>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  mt: { marginTop: spacing.md },
  row: { paddingHorizontal: spacing.lg },
});
