import { useState, type ReactNode } from 'react';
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
  /** Pull to refresh. Return the promise so the spinner knows when to stop. */
  onRefresh?: () => Promise<unknown>;
  footer?: ReactNode;
  contentStyle?: StyleProp<ViewStyle>;
  keyboard?: boolean;
}

/** Offline, a refetch waits for the connection. Do not keep the spinner up all that time. */
const MAX_SPINNER_MS = 10_000;

export function Screen({
  children,
  scroll = true,
  padded = true,
  safeTop = false,
  onRefresh,
  footer,
  contentStyle,
  keyboard = false,
}: ScreenProps) {
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();
  // Only a pull by the user shows the spinner. Tying it to background refetches made iOS
  // open tabs with a spinner that stayed stuck at the top.
  const [pulling, setPulling] = useState(false);
  const pull = () => {
    if (!onRefresh) return;
    setPulling(true);
    const limit = new Promise((resolve) => setTimeout(resolve, MAX_SPINNER_MS));
    void Promise.race([onRefresh(), limit])
      .catch(() => undefined) // each screen shows its own load error
      .finally(() => setPulling(false));
  };

  const inner = scroll ? (
    <ScrollView
      style={styles.flex}
      keyboardShouldPersistTaps="handled"
      // iOS adds the header height itself on screens with a native header. Screens without
      // one get the inset from the wrapper below; "automatic" would add it a second time.
      contentInsetAdjustmentBehavior={safeTop ? 'never' : 'automatic'}
      refreshControl={
        onRefresh ? <RefreshControl refreshing={pulling} onRefresh={pull} tintColor={colors.primary} colors={[colors.primary]} /> : undefined
      }
      contentContainerStyle={[
        padded && styles.padded,
        { paddingTop: padded ? spacing.lg : 0, paddingBottom: footer ? spacing.lg : insets.bottom + spacing.xxxl },
        contentStyle,
      ]}>
      {children}
    </ScrollView>
  ) : (
    <View style={[styles.flex, padded && styles.padded, contentStyle]}>{children}</View>
  );

  const body = (
    // The inset sits outside the scroll view, so content never scrolls behind the clock.
    <View style={[styles.flex, { backgroundColor: colors.background, paddingTop: safeTop ? insets.top : 0 }]}>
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
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={Platform.OS === 'ios' && !safeTop ? 90 : 0}>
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
