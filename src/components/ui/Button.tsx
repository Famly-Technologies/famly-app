import Ionicons from '@expo/vector-icons/Ionicons';
import { ActivityIndicator, Pressable, StyleSheet, View, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';

import type { IconName } from '@/constants/categories';
import { useAppTheme } from '@/providers/ThemeProvider';
import { MIN_TOUCH, radius, spacing } from '@/theme/tokens';

import { Text } from './Text';

export type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger' | 'dangerGhost';

export interface ButtonProps extends Omit<PressableProps, 'style' | 'children'> {
  title: string;
  variant?: ButtonVariant;
  size?: 'sm' | 'md' | 'lg';
  icon?: IconName;
  loading?: boolean;
  fullWidth?: boolean;
  style?: StyleProp<ViewStyle>;
}

export function Button({
  title,
  variant = 'primary',
  size = 'md',
  icon,
  loading = false,
  fullWidth = false,
  disabled,
  style,
  ...rest
}: ButtonProps) {
  const { colors } = useAppTheme();
  const isDisabled = disabled || loading;

  const bg: Record<ButtonVariant, string> = {
    primary: colors.primary,
    secondary: colors.primarySoft,
    outline: 'transparent',
    ghost: 'transparent',
    danger: colors.danger,
    dangerGhost: 'transparent',
  };
  const fg: Record<ButtonVariant, string> = {
    primary: colors.onPrimary,
    secondary: colors.primary,
    outline: colors.text,
    ghost: colors.primary,
    danger: '#FFFFFF',
    dangerGhost: colors.danger,
  };
  const height = size === 'sm' ? 36 : size === 'lg' ? 56 : 50;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!isDisabled, busy: loading }}
      accessibilityLabel={title}
      disabled={isDisabled}
      hitSlop={size === 'sm' ? 6 : 0}
      style={({ pressed }) => [
        styles.base,
        {
          minHeight: Math.max(height, size === 'sm' ? 36 : MIN_TOUCH),
          paddingHorizontal: size === 'sm' ? spacing.md : spacing.xl,
          backgroundColor: bg[variant],
          borderColor: variant === 'outline' ? colors.border : 'transparent',
          opacity: isDisabled ? 0.5 : pressed ? 0.85 : 1,
          transform: [{ scale: pressed ? 0.98 : 1 }],
        },
        fullWidth && styles.fullWidth,
        style,
      ]}
      {...rest}>
      {loading ? (
        <ActivityIndicator color={fg[variant]} />
      ) : (
        <View style={styles.row}>
          {icon ? <Ionicons name={icon} size={size === 'sm' ? 16 : 20} color={fg[variant]} /> : null}
          <Text variant={size === 'sm' ? 'label' : 'bodyStrong'} style={{ color: fg[variant] }} numberOfLines={1}>
            {title}
          </Text>
        </View>
      )}
    </Pressable>
  );
}

export interface IconButtonProps extends Omit<PressableProps, 'style' | 'children'> {
  icon: IconName;
  accessibilityLabel: string;
  tone?: 'default' | 'primary' | 'danger' | 'hero';
  filled?: boolean;
  size?: number;
  style?: StyleProp<ViewStyle>;
}

export function IconButton({ icon, tone = 'default', filled = false, size = 22, style, ...rest }: IconButtonProps) {
  const { colors } = useAppTheme();
  const color = {
    default: colors.text,
    primary: colors.primary,
    danger: colors.danger,
    hero: colors.heroText,
  }[tone];
  return (
    <Pressable
      accessibilityRole="button"
      hitSlop={8}
      style={({ pressed }) => [
        styles.icon,
        filled && { backgroundColor: tone === 'hero' ? 'rgba(255,255,255,0.18)' : colors.surfaceAlt },
        { opacity: pressed ? 0.6 : 1 },
        style,
      ]}
      {...rest}>
      <Ionicons name={icon} size={size} color={color} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    borderRadius: radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  fullWidth: { alignSelf: 'stretch' },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  icon: {
    width: MIN_TOUCH,
    height: MIN_TOUCH,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
