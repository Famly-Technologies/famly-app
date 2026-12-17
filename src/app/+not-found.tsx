import { router, Stack } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { EmptyState, Screen } from '@/components/ui';
import { useI18n } from '@/providers/I18nProvider';

/**
 * Shown for any URL that matches no route (mostly reachable on web / PWA).
 * Replaces Expo Router's default page, which lists every route via "Sitemap".
 */
export default function NotFound() {
  const { t } = useI18n();
  return (
    <Screen scroll={false} safeTop>
      <Stack.Screen options={{ headerShown: false }} />
      <View style={styles.center}>
        <EmptyState
          icon="compass-outline"
          title={t('common.notFoundTitle')}
          message={t('common.notFoundBody')}
          actionLabel={t('common.goHome')}
          onAction={() => router.replace('/')}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, justifyContent: 'center' },
});
