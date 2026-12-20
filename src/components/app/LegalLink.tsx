import { Link, type Href } from 'expo-router';
import { Platform, StyleSheet } from 'react-native';

import { legalUrl, openLegalPage, type LegalPage } from '@/lib/legal';
import { useI18n } from '@/providers/I18nProvider';
import { useAppTheme } from '@/providers/ThemeProvider';

/**
 * Inline link to the Terms or Privacy page. Opens outside the current screen (new
 * tab on web, in-app browser on iOS/Android) so a half-filled form is not lost.
 */
export function LegalLink({ page }: { page: LegalPage }) {
  const { t, language } = useI18n();
  const { colors } = useAppTheme();
  return (
    <Link
      href={legalUrl(page, language) as Href}
      target="_blank"
      rel="noopener"
      onPress={(event) => {
        if (Platform.OS === 'web') return; // the browser follows the <a> itself
        event.preventDefault();
        void openLegalPage(page, language);
      }}
      style={[styles.link, { color: colors.primary }]}>
      {t(page === 'terms' ? 'auth.termsOfService' : 'auth.privacyPolicy')}
    </Link>
  );
}

const styles = StyleSheet.create({
  link: { fontWeight: '600', textDecorationLine: 'underline' },
});
