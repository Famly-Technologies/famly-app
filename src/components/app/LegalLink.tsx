import { Link, type Href } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { Platform, StyleSheet } from 'react-native';

import { legalUrl, type LegalPage } from '@/lib/legal';
import { useI18n } from '@/providers/I18nProvider';
import { useAppTheme } from '@/providers/ThemeProvider';

/**
 * Inline link to the Terms or Privacy page. Opens outside the current screen (new
 * tab on web, in-app browser on iOS/Android) so a half-filled form is not lost.
 */
export function LegalLink({ page }: { page: LegalPage }) {
  const { t, language } = useI18n();
  const { colors } = useAppTheme();
  const url = legalUrl(page, language);
  return (
    <Link
      href={url as Href}
      target="_blank"
      rel="noopener"
      onPress={(event) => {
        if (Platform.OS === 'web') return; // the browser follows the <a> itself
        event.preventDefault();
        void WebBrowser.openBrowserAsync(url);
      }}
      style={[styles.link, { color: colors.primary }]}>
      {t(page === 'terms' ? 'auth.termsOfService' : 'auth.privacyPolicy')}
    </Link>
  );
}

const styles = StyleSheet.create({
  link: { fontWeight: '600', textDecorationLine: 'underline' },
});
