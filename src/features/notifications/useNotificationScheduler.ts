import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';

import { useBills, useEvents, useNotificationPrefs } from '@/hooks/queries';
import { env } from '@/lib/env';
import { formatSen } from '@/lib/money';
import { supabase } from '@/lib/supabase';
import { useI18n, type I18nValue } from '@/providers/I18nProvider';
import { klDateOf, todayKL } from '@/lib/dates';

import { planReminders, type PlannedReminder } from './planner';

// Web has no local/push notification handling in expo-notifications (it only warns).
if (Platform.OS !== 'web') {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: false,
      shouldSetBadge: false,
    }),
  });
}

const ID_PREFIX = 'famly-';

export async function getPermissionStatus(): Promise<'granted' | 'denied' | 'undetermined'> {
  const { status } = await Notifications.getPermissionsAsync();
  return status;
}

export async function requestPermission(): Promise<boolean> {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('reminders', {
      name: 'Reminders',
      importance: AndroidImportance.DEFAULT,
    });
  }
  const { status } = await Notifications.requestPermissionsAsync();
  return status === 'granted';
}

function copyFor(r: PlannedReminder, i18n: I18nValue): { title: string; body: string } {
  const { t, formatRelativeDay, formatTime } = i18n;
  switch (r.kind) {
    case 'bill_upcoming':
      return {
        title: t('notifications.billDueTitle', {
          name: r.meta.name,
          when: formatRelativeDay(r.meta.dueDate ?? todayKL(), klDateOf(r.fireAt)).toLowerCase(),
        }),
        body: t('notifications.billDueBody', { amount: formatSen(r.meta.amountSen ?? 0) }),
      };
    case 'bill_overdue':
      return {
        title: t('notifications.billOverdueTitle', { name: r.meta.name }),
        body: t('notifications.billDueBody', { amount: formatSen(r.meta.amountSen ?? 0) }),
      };
    case 'event':
      return {
        title: t('notifications.eventTitle', { title: r.meta.name }),
        body: t('notifications.eventBody', { when: formatTime(r.meta.startsAt ?? r.fireAt) }),
      };
  }
}

async function reschedule(planned: PlannedReminder[], i18n: I18nValue) {
  const existing = await Notifications.getAllScheduledNotificationsAsync();
  const wanted = new Set(planned.map((p) => p.id));
  // Cancel stale Famly reminders (e.g. bill paid, event deleted).
  await Promise.all(
    existing
      .filter((n) => n.identifier.startsWith(ID_PREFIX) && !wanted.has(n.identifier))
      .map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)),
  );
  for (const p of planned) {
    const { title, body } = copyFor(p, i18n);
    await Notifications.scheduleNotificationAsync({
      identifier: p.id, // same id replaces -> no duplicates
      content: {
        title,
        body,
        data: { kind: p.kind, entityId: p.entityId },
      },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(p.fireAt), channelId: 'reminders' },
    });
  }
}

/** Registers this device's Expo push token for server-sent notifications. */
async function registerPushToken() {
  const projectId = env.easProjectId || (Constants.expoConfig?.extra?.eas as { projectId?: string } | undefined)?.projectId;
  // Requires an EAS project + physical device. Web has no Expo push tokens.
  if (Platform.OS === 'web' || !Device.isDevice || !projectId) return;
  try {
    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
    await supabase.rpc('register_push_token', { p_token: token, p_platform: Platform.OS });
  } catch {
    // Non-fatal: local reminders still work. Never log tokens.
  }
}

/**
 * Keeps local reminders in sync with bills, events and preferences. Mounted
 * inside the signed-in app shell only.
 */
export function useNotificationScheduler() {
  const i18n = useI18n();
  const bills = useBills();
  const events = useEvents();
  const prefs = useNotificationPrefs();
  const registered = useRef(false);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    if (!bills.data || !events.data || !prefs.data) return;
    let cancelled = false;
    const run = async () => {
      if ((await getPermissionStatus()) !== 'granted') return;
      if (!registered.current) {
        registered.current = true;
        void registerPushToken();
      }
      if (cancelled) return;
      const planned = planReminders({ bills: bills.data, events: events.data, prefs: prefs.data, now: new Date() });
      await reschedule(planned, i18n);
    };
    const timer = setTimeout(() => void run().catch(() => undefined), 800);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [bills.data, events.data, prefs.data, i18n]);

  // Tapping a reminder opens the related screen.
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const sub = Notifications.addNotificationResponseReceivedListener((response) => {
      const data = response.notification.request.content.data as { kind?: string; entityId?: string; url?: string } | undefined;
      // Server push (supabase/functions/send-reminders) only ever links to balances.
      if (data?.url === '/expenses/balances') {
        router.push('/expenses/balances');
        return;
      }
      if (!data?.entityId) return;
      if (data.kind === 'event') router.push({ pathname: '/calendar/[id]', params: { id: data.entityId } });
      else if (data.kind?.startsWith('bill')) router.push({ pathname: '/bills/[id]', params: { id: data.entityId } });
    });
    return () => sub.remove();
  }, []);
}
