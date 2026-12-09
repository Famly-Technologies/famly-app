import { Platform } from 'react-native';

/** Famly design tokens: deep indigo brand, soft lavender support, warm neutrals. */

export const palette = {
  indigo900: '#1F2170',
  indigo700: '#2E31A0',
  indigo600: '#3B3FB6',
  indigo500: '#5458D6',
  indigo300: '#9EA1F5',
  indigo200: '#C8CAFB',
  lavender100: '#EEEDFF',
  lavender50: '#F6F5FF',
  white: '#FFFFFF',
} as const;

export interface ColorScheme {
  primary: string;
  primaryPressed: string;
  primarySoft: string;
  onPrimary: string;
  background: string;
  surface: string;
  surfaceAlt: string;
  elevated: string;
  text: string;
  textMuted: string;
  textSubtle: string;
  border: string;
  divider: string;
  success: string;
  successSoft: string;
  danger: string;
  dangerSoft: string;
  warning: string;
  warningSoft: string;
  info: string;
  infoSoft: string;
  overlay: string;
  tabBar: string;
  hero: string;
  heroText: string;
  heroMuted: string;
  shadow: string;
}

export const lightColors: ColorScheme = {
  primary: palette.indigo600,
  primaryPressed: palette.indigo700,
  primarySoft: palette.lavender100,
  onPrimary: palette.white,
  background: '#F6F6FB',
  surface: '#FFFFFF',
  surfaceAlt: '#F0F0F7',
  elevated: '#FFFFFF',
  text: '#15162E',
  textMuted: '#5F6180',
  textSubtle: '#8A8CA6',
  border: '#E3E3EE',
  divider: '#EDEDF4',
  success: '#17865A',
  successSoft: '#E3F6EC',
  danger: '#C93B3B',
  dangerSoft: '#FCE8E8',
  warning: '#B26B00',
  warningSoft: '#FFF2DC',
  info: '#2563B8',
  infoSoft: '#E4EEFB',
  overlay: 'rgba(16, 17, 40, 0.45)',
  tabBar: '#FFFFFF',
  hero: palette.indigo600,
  heroText: '#FFFFFF',
  heroMuted: '#D9DAFF',
  shadow: '#1F2170',
};

export const darkColors: ColorScheme = {
  primary: '#8E92FF',
  primaryPressed: '#A7AAFF',
  primarySoft: '#262850',
  onPrimary: '#0E0F24',
  background: '#0D0E1A',
  surface: '#161728',
  surfaceAlt: '#1E2034',
  elevated: '#1B1C30',
  text: '#F1F1FA',
  textMuted: '#ABADC8',
  textSubtle: '#7D7F9C',
  border: '#2A2C45',
  divider: '#23243A',
  success: '#43D392',
  successSoft: '#123326',
  danger: '#FF7A7A',
  dangerSoft: '#3A1A1E',
  warning: '#F5BB55',
  warningSoft: '#3A2C12',
  info: '#7DB3FF',
  infoSoft: '#16263F',
  overlay: 'rgba(0, 0, 0, 0.6)',
  tabBar: '#131424',
  hero: '#2B2E8F',
  heroText: '#FFFFFF',
  heroMuted: '#C3C5FF',
  shadow: '#000000',
};

export const spacing = {
  xxs: 2,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
  huge: 48,
} as const;

export const radius = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 22,
  xxl: 28,
  pill: 999,
} as const;

export const fontFamily = Platform.select({
  ios: { regular: 'System', medium: 'System', bold: 'System' },
  default: { regular: 'sans-serif', medium: 'sans-serif-medium', bold: 'sans-serif' },
});

export const typography = {
  display: { fontSize: 32, lineHeight: 38, fontWeight: '800' as const, letterSpacing: -0.5 },
  title: { fontSize: 24, lineHeight: 30, fontWeight: '700' as const, letterSpacing: -0.3 },
  heading: { fontSize: 19, lineHeight: 25, fontWeight: '700' as const },
  subheading: { fontSize: 16, lineHeight: 22, fontWeight: '600' as const },
  body: { fontSize: 15, lineHeight: 21, fontWeight: '400' as const },
  bodyStrong: { fontSize: 15, lineHeight: 21, fontWeight: '600' as const },
  caption: { fontSize: 13, lineHeight: 18, fontWeight: '400' as const },
  label: { fontSize: 13, lineHeight: 17, fontWeight: '600' as const, letterSpacing: 0.2 },
  tiny: { fontSize: 11, lineHeight: 14, fontWeight: '600' as const, letterSpacing: 0.3 },
  amount: { fontSize: 28, lineHeight: 34, fontWeight: '800' as const, letterSpacing: -0.5 },
} as const;

export type TypographyVariant = keyof typeof typography;

/** Minimum touch target (WCAG / platform guidelines). */
export const MIN_TOUCH = 44;

export const categoryColors = [
  '#5458D6',
  '#17A673',
  '#F08C2E',
  '#D6457A',
  '#2E9BD6',
  '#8B5CF6',
  '#C79A00',
  '#14B8A6',
  '#EF4444',
  '#64748B',
] as const;

export const eventColors = ['#5458D6', '#17A673', '#F08C2E', '#D6457A', '#2E9BD6', '#8B5CF6'] as const;
