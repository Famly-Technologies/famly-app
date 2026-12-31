import AsyncStorage from '@react-native-async-storage/async-storage';
import { getLocales } from 'expo-localization';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { dayOfWeek, klDateOf, klTimeOf, parseDate, type DateString } from '@/lib/dates';
import en from '@/locales/en';
import ms from '@/locales/ms';
import type { TranslationKey } from '@/locales/types';
import type { Language } from '@/types/database';

type Params = Record<string, string | number>;

const DICTS = { en, ms } as const;
const STORAGE_KEY = 'famly.language';

function lookup(dict: unknown, key: string): string | undefined {
  let node: unknown = dict;
  for (const part of key.split('.')) {
    if (typeof node !== 'object' || node === null) return undefined;
    node = (node as Record<string, unknown>)[part];
  }
  return typeof node === 'string' ? node : undefined;
}

export function interpolate(template: string, params?: Params): string {
  if (!params) return template;
  // "day(s)" becomes "day" for a count of 1 and "days" otherwise.
  const text = params.count === undefined ? template : template.replace(/\(s\)/g, Number(params.count) === 1 ? '' : 's');
  return text.replace(/\{\{(\w+)\}\}/g, (_, name: string) => (params[name] !== undefined ? String(params[name]) : ''));
}

export function translate(language: Language, key: TranslationKey, params?: Params): string {
  const value = lookup(DICTS[language], key) ?? lookup(DICTS.en, key) ?? key;
  return interpolate(value, params);
}

function deviceLanguage(): Language {
  const code = getLocales()[0]?.languageCode;
  return code === 'ms' ? 'ms' : 'en';
}

export interface I18nValue {
  language: Language;
  setLanguage: (lang: Language) => void;
  t: (key: TranslationKey, params?: Params) => string;
  /** Dynamic keys (e.g. categories.<key>, activity actions) with fallback. */
  tDynamic: (key: string, fallback: string, params?: Params) => string;
  formatDate: (date: DateString, style?: 'short' | 'long' | 'weekday' | 'monthYear' | 'dayMonth') => string;
  formatTime: (instant: string) => string;
  formatRelativeDay: (date: DateString, today: DateString) => string;
  monthName: (month: number, short?: boolean) => string;
  weekdayName: (dow: number, short?: boolean) => string;
  formatRelativeTime: (instant: string) => string;
}

const I18nContext = createContext<I18nValue | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [language, setLanguageState] = useState<Language>(deviceLanguage);

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then((v) => {
        if (v === 'en' || v === 'ms') setLanguageState(v);
      })
      .catch(() => undefined);
  }, []);

  const setLanguage = useCallback((lang: Language) => {
    setLanguageState(lang);
    AsyncStorage.setItem(STORAGE_KEY, lang).catch(() => undefined);
  }, []);

  const value = useMemo<I18nValue>(() => {
    const t = (key: TranslationKey, params?: Params) => translate(language, key, params);
    const list = (key: TranslationKey) => t(key).split(',');
    const months = list('dates.months');
    const monthsShort = list('dates.monthsShort');
    const weekdays = list('dates.weekdays');
    const weekdaysShort = list('dates.weekdaysShort');

    const monthName = (month: number, short = false) => (short ? monthsShort : months)[month - 1] ?? '';
    const weekdayName = (dow: number, short = false) => (short ? weekdaysShort : weekdays)[dow] ?? '';

    const formatDate: I18nValue['formatDate'] = (date, style = 'short') => {
      const { year, month, day } = parseDate(date);
      switch (style) {
        case 'long':
          return `${day} ${monthName(month)} ${year}`;
        case 'weekday':
          return `${weekdayName(dayOfWeek(date), true)}, ${day} ${monthName(month, true)}`;
        case 'monthYear':
          return `${monthName(month)} ${year}`;
        case 'dayMonth':
          return `${day} ${monthName(month, true)}`;
        case 'short':
        default:
          return `${day} ${monthName(month, true)} ${year}`;
      }
    };

    const formatTime = (instant: string) => {
      const [hh, mm] = klTimeOf(instant).split(':').map(Number);
      const suffix = hh < 12 ? t('dates.am') : t('dates.pm');
      const h12 = hh % 12 === 0 ? 12 : hh % 12;
      return `${h12}:${mm.toString().padStart(2, '0')} ${suffix}`;
    };

    const formatRelativeDay = (date: DateString, today: DateString) => {
      if (date === today) return t('common.today');
      const tomorrow = klDateOf(new Date(`${today}T12:00:00+08:00`).getTime() + 86_400_000);
      const yesterday = klDateOf(new Date(`${today}T12:00:00+08:00`).getTime() - 86_400_000);
      if (date === tomorrow) return t('common.tomorrow');
      if (date === yesterday) return t('common.yesterday');
      return formatDate(date, 'weekday');
    };

    const formatRelativeTime = (instant: string) => {
      const diffMs = Date.now() - new Date(instant).getTime();
      const minutes = Math.floor(diffMs / 60_000);
      if (minutes < 1) return t('dates.justNow');
      if (minutes < 60) return t('dates.minutesAgo', { count: minutes });
      const hours = Math.floor(minutes / 60);
      if (hours < 24) return t('dates.hoursAgo', { count: hours });
      const days = Math.floor(hours / 24);
      if (days < 7) return t('dates.daysAgo', { count: days });
      return formatDate(klDateOf(instant), 'short');
    };

    const tDynamic = (key: string, fallback: string, params?: Params) => {
      const v = lookup(DICTS[language], key) ?? lookup(DICTS.en, key);
      return interpolate(v ?? fallback, params);
    };

    return {
      language,
      setLanguage,
      t,
      tDynamic,
      formatDate,
      formatTime,
      formatRelativeDay,
      monthName,
      weekdayName,
      formatRelativeTime,
    };
  }, [language, setLanguage]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nValue {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n must be used inside I18nProvider');
  return ctx;
}
