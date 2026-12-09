import { Pressable, StyleSheet, View, type StyleProp, type ViewProps, type ViewStyle } from 'react-native';

import { useAppTheme } from '@/providers/ThemeProvider';
import { radius, spacing } from '@/theme/tokens';

export interface CardProps extends ViewProps {
  onPress?: () => void;
  padded?: boolean;
  tone?: 'surface' | 'soft' | 'hero' | 'outline';
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}

export function Card({ onPress, padded = true, tone = 'surface', style, children, accessibilityLabel, ...rest }: CardProps) {
  const { colors, scheme } = useAppTheme();
  const bg = { surface: colors.surface, soft: colors.primarySoft, hero: colors.hero, outline: 'transparent' }[tone];
  const base: StyleProp<ViewStyle> = [
    styles.card,
    {
      backgroundColor: bg,
      borderColor: tone === 'outline' || scheme === 'dark' ? colors.border : 'transparent',
      shadowColor: colors.shadow,
      shadowOpacity: tone === 'surface' && scheme === 'light' ? 0.06 : 0,
    },
    padded && styles.padded,
  ];

  if (onPress) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        onPress={onPress}
        style={({ pressed }) => [base, { opacity: pressed ? 0.9 : 1, transform: [{ scale: pressed ? 0.99 : 1 }] }, style]}
        {...rest}>
        {children}
      </Pressable>
    );
  }
  return (
    <View style={[base, style]} accessibilityLabel={accessibilityLabel} {...rest}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: radius.xl,
    borderWidth: StyleSheet.hairlineWidth,
    shadowOffset: { width: 0, height: 4 },
    shadowRadius: 14,
    elevation: 1,
  },
  padded: { padding: spacing.lg },
});
