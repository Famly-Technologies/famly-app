import { StyleSheet, View } from 'react-native';

import { EmptyState } from '@/components/ui';
import { useI18n } from '@/providers/I18nProvider';
import { useAppTheme } from '@/providers/ThemeProvider';

/** Shown instead of crashing when Supabase env vars are missing. */
export function ConfigRequired() {
  const { t } = useI18n();
  const { colors } = useAppTheme();
  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <EmptyState icon="construct" title={t('config.title')} message={t('config.message')} />
    </View>
  );
}

const styles = StyleSheet.create({ container: { flex: 1, justifyContent: 'center' } });
