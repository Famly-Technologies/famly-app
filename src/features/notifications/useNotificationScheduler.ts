import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { useQueries, type UseQueryResult } from '@tanstack/react-query';
import { router, type Href } from 'expo-router';
import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';

import { useNotificationPrefs } from '@/hooks/queries';
import { env } from '@/lib/env';
import { formatSen } from '@/lib/money';
import { qk } from '@/lib/query';
import { supabase } from '@/lib/supabase';
import { useFamily } from '@/providers/FamilyProvider';
import { useI18n, type I18nValue } from '@/providers/I18nProvider';
import { addDays, klDateOf, klToISO, todayKL } from '@/lib/dates';
import { listBills } from '@/services/bills';
import { listEvents, type EventWithParticipants } from '@/services/calendar';
import type { BillRow } from '@/types/database';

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

async function reschedule(planned: PlannedReminder[], i18n: I18nValue, familyNames: ReadonlyMap<string, string>) {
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
    // Named only when the user has several families; with one it is just noise.
    const familyName = familyNames.size > 1 ? familyNames.get(p.familyId) : undefined;
    await Notifications.scheduleNotificationAsync({
      identifier: p.id, // same id replaces -> no duplicates
      content: {
        title,
        body: familyName ? `${familyName} · ${body}` : body,
        data: { kind: p.kind, entityId: p.entityId, familyId: p.familyId },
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

const merge = <T,>(results: UseQueryResult<T[]>[]): T[] | null => {
  // Null until every family has loaded, so a slow one never has its reminders cancelled.
  if (results.some((r) => !r.data)) return null;
  return results.flatMap((r) => r.data ?? []);
};
const mergeBills = (r: UseQueryResult<BillRow[]>[]) => merge(r);
const mergeEvents = (r: UseQueryResult<EventWithParticipants[]>[]) => merge(r);

/** Screen to open once the shell of another family has mounted (switching remounts it). */
let afterSwitch: Href | null = null;

/**
 * Keeps local reminders in sync with bills, events and preferences for ALL the
 * user's families, not only the open one. Mounted inside the signed-in app
 * shell only.
 */
export function useNotificationScheduler() {
  const i18n = useI18n();
  const { family, families, switchFamily } = useFamily();
  // Same keys as useBills/useEvents, so the open family is not loaded twice.
  const scheduled = Platform.OS === 'web' ? [] : families;
  const from = addDays(todayKL(), -60);
  const bills = useQueries({
    queries: scheduled.map((f) => ({ queryKey: qk.bills(f.id), queryFn: () => listBills(f.id) })),
    combine: mergeBills,
  });
  const events = useQueries({
    queries: scheduled.map((f) => ({ queryKey: [...qk.events(f.id), from], queryFn: () => listEvents(f.id, klToISO(from)) })),
    combine: mergeEvents,
  });
  const prefs = useNotificationPrefs();
  const registered = useRef(false);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    if (!bills || !events || !prefs.data) return;
    let cancelled = false;
    const run = async () => {
      if ((await getPermissionStatus()) !== 'granted') return;
      if (!registered.current) {
        registered.current = true;
        void registerPushToken();
      }
      if (cancelled) return;
      const planned = planReminders({ bills, events, prefs: prefs.data, now: new Date() });
      await reschedule(planned, i18n, new Map(families.map((f) => [f.id, f.name])));
    };
    const timer = setTimeout(() => void run().catch(() => undefined), 800);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [bills, events, prefs.data, i18n, families]);

  useEffect(() => {
    if (!afterSwitch) return;
    const href = afterSwitch;
    afterSwitch = null;
    router.push(href);
  }, []);

  // Tapping a reminder opens the related screen, in the family it belongs to.
  const openFamilyId = family?.id;
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const go = (href: Href, familyId: string | undefined) => {
      // Reminders scheduled by older versions carry no family: the open one is all there was.
      if (!familyId || familyId === openFamilyId) return router.push(href);
      if (!families.some((f) => f.id === familyId)) return; // no longer a member
      afterSwitch = href;
      switchFamily(familyId).catch(() => {
        afterSwitch = null;
      });
    };
    const sub = Notifications.addNotificationResponseReceivedListener((response) => {
      const data = response.notification.request.content.data as { kind?: string; entityId?: string; url?: string; familyId?: string } | undefined;
      // Server push (supabase/functions/send-reminders) only ever links to balances.
      if (data?.url === '/expenses/balances') {
        go('/expenses/balances', data.familyId);
        return;
      }
      if (!data?.entityId) return;
      if (data.kind === 'event') go({ pathname: '/calendar/[id]', params: { id: data.entityId } }, data.familyId);
      else if (data.kind?.startsWith('bill')) go({ pathname: '/bills/[id]', params: { id: data.entityId } }, data.familyId);
    });
    return () => sub.remove();
  }, [families, openFamilyId, switchFamily]);
}
