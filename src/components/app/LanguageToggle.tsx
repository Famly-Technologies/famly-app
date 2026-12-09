import { Pressable, StyleSheet } from 'react-native';

import { Text } from '@/components/ui';
import { useI18n } from '@/providers/I18nProvider';
import { useAppTheme } from '@/providers/ThemeProvider';
import { radius, spacing } from '@/theme/tokens';

/** Compact EN / BM switch used before sign-in (profile language takes over after). */
export function LanguageToggle({ onHero = false }: { onHero?: boolean }) {
  const { language, setLanguage, t } = useI18n();
  const { colors } = useAppTheme();
  const next = language === 'en' ? 'ms' : 'en';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t(`languages.${next}`)}
      onPress={() => setLanguage(next)}
      hitSlop={8}
      style={[styles.pill, { backgroundColor: onHero ? 'rgba(255,255,255,0.18)' : colors.surfaceAlt }]}>
      <Text variant="label" tone={onHero ? 'hero' : 'default'}>
        {language === 'en' ? 'EN · BM' : 'BM · EN'}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pill: { paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: radius.pill, minHeight: 36, justifyContent: 'center' },
});
