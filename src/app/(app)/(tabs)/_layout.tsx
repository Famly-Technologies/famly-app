import Ionicons from '@expo/vector-icons/Ionicons';
import { Tabs } from 'expo-router';
import { type ColorValue } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { IconName } from '@/constants/categories';
import { useI18n } from '@/providers/I18nProvider';
import { useAppTheme } from '@/providers/ThemeProvider';

function icon(name: IconName, active: IconName) {
  const TabIcon = ({ color, focused, size }: { color: ColorValue; focused: boolean; size: number }) => (
    <Ionicons name={focused ? active : name} size={size} color={typeof color === 'string' ? color : undefined} />
  );
  return TabIcon;
}

export default function TabsLayout() {
  const { colors } = useAppTheme();
  const { t } = useI18n();
  // Size the bar from the real safe-area inset (iPhone home indicator, incl. the installed
  // PWA with viewport-fit=cover) instead of a fixed height, which clipped the labels.
  const bottom = Math.max(useSafeAreaInsets().bottom, 10);
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textSubtle,
        tabBarLabelStyle: { fontSize: 11, lineHeight: 15, fontWeight: '600' },
        tabBarStyle: {
          backgroundColor: colors.tabBar,
          borderTopColor: colors.divider,
          height: 58 + bottom,
          paddingTop: 6,
          paddingBottom: bottom,
        },
      }}>
      <Tabs.Screen name="home" options={{ title: t('tabs.home'), tabBarIcon: icon('home-outline', 'home') }} />
      <Tabs.Screen name="expenses" options={{ title: t('tabs.expenses'), tabBarIcon: icon('pie-chart-outline', 'pie-chart') }} />
      <Tabs.Screen name="bills" options={{ title: t('tabs.bills'), tabBarIcon: icon('receipt-outline', 'receipt') }} />
      <Tabs.Screen name="shopping" options={{ title: t('tabs.shopping'), tabBarIcon: icon('cart-outline', 'cart') }} />
      <Tabs.Screen name="calendar" options={{ title: t('tabs.calendar'), tabBarIcon: icon('calendar-outline', 'calendar') }} />
    </Tabs>
  );
}
