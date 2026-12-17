import { QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { Platform } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ConfigRequired } from '@/components/app/ConfigRequired';
import { ConfirmHost } from '@/components/ConfirmHost';
import { LoadingState, ToastProvider } from '@/components/ui';
import { registerServiceWorker } from '@/features/pwa/installPrompt';
import { isSupabaseConfigured } from '@/lib/env';
import { queryClient } from '@/lib/query';
import { AuthProvider, useAuth } from '@/providers/AuthProvider';
import { FamilyProvider, useFamily } from '@/providers/FamilyProvider';
import { I18nProvider } from '@/providers/I18nProvider';
import { RealtimeProvider } from '@/providers/RealtimeProvider';
import { AppThemeProvider, useAppTheme } from '@/providers/ThemeProvider';

void SplashScreen.preventAutoHideAsync().catch(() => undefined);
registerServiceWorker();

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <I18nProvider>
          <AppThemeProvider>
            <QueryClientProvider client={queryClient}>
              <AuthProvider>
                <FamilyProvider>
                  <RealtimeProvider>
                    <ToastProvider>
                      <RootNavigator />
                    </ToastProvider>
                  </RealtimeProvider>
                </FamilyProvider>
              </AuthProvider>
            </QueryClientProvider>
          </AppThemeProvider>
        </I18nProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

function RootNavigator() {
  const { scheme } = useAppTheme();
  const { session, initializing, recovering } = useAuth();
  const { profile, family, loading } = useFamily();

  const ready = !isSupabaseConfigured || (!initializing && !(session && loading));

  useEffect(() => {
    if (ready) void SplashScreen.hideAsync().catch(() => undefined);
  }, [ready]);

  if (!isSupabaseConfigured) return <ConfigRequired />;
  if (!ready) return <LoadingState />;

  const signedIn = !!session;
  const onboarded = !!profile?.onboarded_at;
  const inApp = signedIn && !recovering && onboarded && !!family;
  const inSetup = signedIn && !recovering && !inApp;

  return (
    <>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      {Platform.OS === 'web' ? <ConfirmHost /> : null}
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="index" />
        <Stack.Screen name="auth-callback" />
        <Stack.Screen name="invite/[code]" />
        <Stack.Protected guard={!signedIn} redirectTo="/">
          <Stack.Screen name="(auth)" />
        </Stack.Protected>
        <Stack.Protected guard={signedIn && recovering} redirectTo="/">
          <Stack.Screen name="reset-password" />
        </Stack.Protected>
        <Stack.Protected guard={inSetup} redirectTo="/">
          <Stack.Screen name="(setup)" />
        </Stack.Protected>
        <Stack.Protected guard={inApp} redirectTo="/">
          <Stack.Screen name="(app)" />
        </Stack.Protected>
      </Stack>
    </>
  );
}
