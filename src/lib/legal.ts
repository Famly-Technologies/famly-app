import type { Language } from '@/types/database';

export type LegalPage = 'terms' | 'privacy';

const WEBSITE = 'https://famlytechnologies.com';

/** Public legal page on the Famly website, opened in the given language (`#ms` / `#en`). */
export function legalUrl(page: LegalPage, language: Language): string {
  return `${WEBSITE}/${page}#${language}`;
}
