import { Stack } from 'expo-router';

import { useFamily } from '@/providers/FamilyProvider';
import { useAppTheme } from '@/providers/ThemeProvider';

export default function SetupLayout() {
  const { colors } = useAppTheme();
  const { profile } = useFamily();
  const onboarded = !!profile?.onboarded_at;
  return (
    <Stack
      screenOptions={{
        headerTransparent: true,
        headerTitle: '',
        headerShadowVisible: false,
        headerTintColor: colors.text,
        headerBackButtonDisplayMode: 'minimal',
        contentStyle: { backgroundColor: colors.background },
      }}>
      <Stack.Protected guard={!onboarded}>
        <Stack.Screen name="profile-setup" options={{ headerShown: false }} />
      </Stack.Protected>
      <Stack.Protected guard={onboarded}>
        <Stack.Screen name="family-setup" options={{ headerShown: false }} />
        <Stack.Screen name="create-family" />
        <Stack.Screen name="join-family" />
      </Stack.Protected>
    </Stack>
  );
}
