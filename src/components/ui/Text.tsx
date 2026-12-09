import { Text as RNText, type TextProps as RNTextProps, type TextStyle } from 'react-native';

import { useAppTheme } from '@/providers/ThemeProvider';
import { typography, type TypographyVariant } from '@/theme/tokens';

export type TextTone = 'default' | 'muted' | 'subtle' | 'primary' | 'danger' | 'success' | 'warning' | 'inverse' | 'hero' | 'heroMuted';

export interface TextProps extends RNTextProps {
  variant?: TypographyVariant;
  tone?: TextTone;
  align?: TextStyle['textAlign'];
}

export function Text({ variant = 'body', tone = 'default', align, style, ...rest }: TextProps) {
  const { colors } = useAppTheme();
  const color: Record<TextTone, string> = {
    default: colors.text,
    muted: colors.textMuted,
    subtle: colors.textSubtle,
    primary: colors.primary,
    danger: colors.danger,
    success: colors.success,
    warning: colors.warning,
    inverse: colors.onPrimary,
    hero: colors.heroText,
    heroMuted: colors.heroMuted,
  };
  return (
    <RNText
      maxFontSizeMultiplier={1.6}
      style={[typography[variant], { color: color[tone] }, align ? { textAlign: align } : null, style]}
      {...rest}
    />
  );
}
