import { translate } from '@/providers/I18nProvider';

jest.mock('@react-native-async-storage/async-storage', () => ({ __esModule: true, default: { getItem: jest.fn(), setItem: jest.fn() } }));
jest.mock('expo-localization', () => ({ getLocales: () => [{ languageCode: 'en' }] }));

describe('translate with a count', () => {
  it('picks singular or plural in English', () => {
    expect(translate('en', 'bills.dueIn', { count: 1 })).toBe('Due in 1 day');
    expect(translate('en', 'bills.dueIn', { count: 12 })).toBe('Due in 12 days');
    expect(translate('en', 'family.people', { count: 2 })).toBe('2 members');
  });

  it('leaves Malay unchanged', () => {
    expect(translate('ms', 'bills.dueIn', { count: 12 })).toBe('Tarikh akhir dalam 12 hari');
  });
});
