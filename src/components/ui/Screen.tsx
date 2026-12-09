import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, RefreshControl, ScrollView, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAppTheme } from '@/providers/ThemeProvider';
import { spacing } from '@/theme/tokens';

export interface ScreenProps {
  children: ReactNode;
  scroll?: boolean;
  padded?: boolean;
  /** Add the top safe-area inset (for screens without a native header). */
  safeTop?: boolean;
  refreshing?: boolean;
  onRefresh?: () => void;
  footer?: ReactNode;
  contentStyle?: StyleProp<ViewStyle>;
  keyboard?: boolean;
}

export function Screen({
  children,
  scroll = true,
  padded = true,
  safeTop = false,
  refreshing,
  onRefresh,
  footer,
  contentStyle,
  keyboard = false,
}: ScreenProps) {
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();

  const inner = scroll ? (
    <ScrollView
      style={styles.flex}
      keyboardShouldPersistTaps="handled"
      contentInsetAdjustmentBehavior="automatic"
      refreshControl={
        onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={colors.primary} colors={[colors.primary]} /> : undefined
      }
      contentContainerStyle={[
        padded && styles.padded,
        { paddingTop: (safeTop ? insets.top : 0) + (padded ? spacing.lg : 0), paddingBottom: footer ? spacing.lg : insets.bottom + spacing.xxxl },
        contentStyle,
      ]}>
      {children}
    </ScrollView>
  ) : (
    <View style={[styles.flex, padded && styles.padded, { paddingTop: safeTop ? insets.top : 0 }, contentStyle]}>{children}</View>
  );

  const body = (
    <View style={[styles.flex, { backgroundColor: colors.background }]}>
      {inner}
      {footer ? (
        <View
          style={[
            styles.footer,
            { paddingBottom: Math.max(insets.bottom, spacing.lg), borderTopColor: colors.divider, backgroundColor: colors.background },
          ]}>
          {footer}
        </View>
      ) : null}
    </View>
  );

  if (!keyboard) return body;
  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}>
      {body}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  padded: { paddingHorizontal: spacing.lg },
  footer: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: spacing.sm,
  },
});
