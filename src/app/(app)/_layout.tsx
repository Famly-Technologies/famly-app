import { Stack } from 'expo-router';

import { useNotificationScheduler } from '@/features/notifications/useNotificationScheduler';
import { useFamily } from '@/providers/FamilyProvider';
import { useI18n } from '@/providers/I18nProvider';
import { useAppTheme } from '@/providers/ThemeProvider';

// Opening a screen directly (web refresh, deep link, notification tap) still
// puts the tabs underneath it, so the header back button always has somewhere
// to go.
export const unstable_settings = { anchor: '(tabs)' };

export default function AppLayout() {
  const { family, userId } = useFamily();
  // While leaving/deleting a family the guard switches groups; render nothing
  // meanwhile so screens that require a family never mount without one.
  if (!family || !userId) return null;
  // Keyed by family: switching starts every screen afresh, so no filter, draft or
  // selection from one family can carry over to another.
  return <AppShell key={family.id} />;
}

function AppShell() {
  const { colors } = useAppTheme();
  const { t } = useI18n();
  useNotificationScheduler();

  const modal = { presentation: 'modal' as const };

  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: colors.background },
        headerShadowVisible: false,
        headerTintColor: colors.primary,
        headerTitleStyle: { color: colors.text, fontWeight: '700' },
        headerBackButtonDisplayMode: 'minimal',
        contentStyle: { backgroundColor: colors.background },
      }}>
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />

      <Stack.Screen name="expenses/new" options={{ title: t('expenses.add'), ...modal }} />
      <Stack.Screen name="expenses/[id]/index" options={{ title: t('common.details') }} />
      <Stack.Screen name="expenses/[id]/edit" options={{ title: t('expenses.edit'), ...modal }} />
      <Stack.Screen name="expenses/balances" options={{ title: t('expenses.balancesTitle') }} />

      <Stack.Screen name="wallet/index" options={{ title: t('wallet.title') }} />
      <Stack.Screen name="wallet/new" options={{ title: t('wallet.add'), ...modal }} />
      <Stack.Screen name="wallet/[id]" options={{ title: t('wallet.edit'), ...modal }} />
      <Stack.Screen name="wallet/budgets" options={{ title: t('wallet.budgets') }} />
      <Stack.Screen name="wallet/insights" options={{ title: t('wallet.insights') }} />
      <Stack.Screen name="goals/index" options={{ title: t('goals.title') }} />
      <Stack.Screen name="goals/new" options={{ title: t('goals.add'), ...modal }} />
      <Stack.Screen name="goals/[id]/index" options={{ title: t('common.details') }} />
      <Stack.Screen name="goals/[id]/edit" options={{ title: t('goals.edit'), ...modal }} />

      <Stack.Screen name="bills/new" options={{ title: t('bills.add'), ...modal }} />
      <Stack.Screen name="bills/[id]/index" options={{ title: t('common.details') }} />
      <Stack.Screen name="bills/[id]/edit" options={{ title: t('bills.edit'), ...modal }} />

      <Stack.Screen name="shopping/lists" options={{ title: t('shopping.manageLists') }} />

      <Stack.Screen name="calendar/new" options={{ title: t('calendar.newEvent'), ...modal }} />
      <Stack.Screen name="calendar/[id]/index" options={{ title: t('common.details') }} />
      <Stack.Screen name="calendar/[id]/edit" options={{ title: t('calendar.editEvent'), ...modal }} />

      <Stack.Screen name="family/index" options={{ title: t('family.title') }} />
      <Stack.Screen name="family/invite" options={{ title: t('family.invite') }} />
      <Stack.Screen name="family/create" options={{ title: t('setup.createFamily'), ...modal }} />
      <Stack.Screen name="family/join" options={{ title: t('setup.joinFamily'), ...modal }} />
      <Stack.Screen name="family/edit" options={{ title: t('family.editFamily'), ...modal }} />

      <Stack.Screen name="settings/index" options={{ title: t('settings.title') }} />
      <Stack.Screen name="settings/profile" options={{ title: t('settings.editProfile') }} />
      <Stack.Screen name="settings/notifications" options={{ title: t('notifications.title') }} />
      <Stack.Screen name="settings/subscription" options={{ title: t('subscription.title') }} />
      <Stack.Screen name="settings/password" options={{ title: t('settings.changePassword') }} />
      <Stack.Screen name="settings/feedback" options={{ title: t('feedback.title') }} />
      <Stack.Screen name="settings/delete-account" options={{ title: t('settings.deleteAccount') }} />

      <Stack.Screen name="activity" options={{ title: t('activity.title') }} />
    </Stack>
  );
}
