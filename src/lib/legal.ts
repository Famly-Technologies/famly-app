import * as WebBrowser from 'expo-web-browser';
import { Linking, Platform } from 'react-native';

import type { Language } from '@/types/database';

export type LegalPage = 'terms' | 'privacy';

const WEBSITE = 'https://famlytechnologies.com';

/** Public legal page on the Famly website, opened in the given language (`#ms` / `#en`). */
export function legalUrl(page: LegalPage, language: Language): string {
  return `${WEBSITE}/${page}#${language}`;
}

/** Opens a legal page without leaving the app: a new tab on web, an in-app browser on iOS/Android. */
export async function openLegalPage(page: LegalPage, language: Language): Promise<void> {
  const url = legalUrl(page, language);
  if (Platform.OS === 'web') await Linking.openURL(url);
  else await WebBrowser.openBrowserAsync(url);
}
