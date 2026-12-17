import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Animated, Platform, StyleSheet, View, type DimensionValue } from 'react-native';

import type { IconName } from '@/constants/categories';
import { toAppError } from '@/lib/errors';
import { useI18n } from '@/providers/I18nProvider';
import { useAppTheme } from '@/providers/ThemeProvider';
import { radius, spacing } from '@/theme/tokens';

import { Button } from './Button';
import { Text } from './Text';

export function EmptyState({
  icon,
  title,
  message,
  actionLabel,
  onAction,
  compact = false,
}: {
  icon: IconName;
  title: string;
  message?: string;
  actionLabel?: string;
  onAction?: () => void;
  compact?: boolean;
}) {
  const { colors } = useAppTheme();
  return (
    <View style={[styles.empty, compact && styles.compact]}>
      <View style={[styles.iconCircle, { backgroundColor: colors.primarySoft }, compact && styles.iconSmall]}>
        <Ionicons name={icon} size={compact ? 24 : 34} color={colors.primary} />
      </View>
      <Text variant={compact ? 'subheading' : 'heading'} align="center">
        {title}
      </Text>
      {message ? (
        <Text tone="muted" align="center" style={styles.message}>
          {message}
        </Text>
      ) : null}
      {actionLabel && onAction ? <Button title={actionLabel} onPress={onAction} icon="add" style={styles.action} /> : null}
    </View>
  );
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const { t } = useI18n();
  const { colors } = useAppTheme();
  const code = toAppError(error).code;
  return (
    <View style={styles.empty} accessibilityLiveRegion="polite">
      <View style={[styles.iconCircle, { backgroundColor: colors.dangerSoft }]}>
        <Ionicons name={code === 'NETWORK' ? 'cloud-offline' : 'alert-circle'} size={32} color={colors.danger} />
      </View>
      <Text variant="heading" align="center">
        {t('errors.title')}
      </Text>
      <Text tone="muted" align="center" style={styles.message}>
        {t(`errors.${code}`)}
      </Text>
      {onRetry ? <Button title={t('common.retry')} variant="secondary" icon="refresh" onPress={onRetry} style={styles.action} /> : null}
    </View>
  );
}

export function LoadingState({ label }: { label?: string }) {
  const { colors } = useAppTheme();
  return (
    <View style={styles.loading} accessibilityLabel={label} accessibilityRole="progressbar">
      <ActivityIndicator size="large" color={colors.primary} />
      {label ? <Text tone="muted">{label}</Text> : null}
    </View>
  );
}

export function Skeleton({ height = 16, width = '100%', style }: { height?: number; width?: DimensionValue; style?: object }) {
  const { colors } = useAppTheme();
  // useState keeps one Animated.Value per mount without reading a ref during render.
  const [opacity] = useState(() => new Animated.Value(0.5));
  useEffect(() => {
    const anim = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 1, duration: 700, useNativeDriver: Platform.OS !== 'web' }),
        Animated.timing(opacity, { toValue: 0.5, duration: 700, useNativeDriver: Platform.OS !== 'web' }),
      ]),
    );
    anim.start();
    return () => anim.stop();
  }, [opacity]);
  return <Animated.View style={[{ height, width, borderRadius: radius.sm, backgroundColor: colors.surfaceAlt, opacity }, style]} />;
}

export function SkeletonList({ rows = 4 }: { rows?: number }) {
  return (
    <View style={styles.skeletonList}>
      {Array.from({ length: rows }, (_, i) => (
        <View key={i} style={styles.skeletonRow}>
          <Skeleton height={44} width={44} style={{ borderRadius: radius.pill }} />
          <View style={styles.skeletonText}>
            <Skeleton height={14} width="70%" />
            <Skeleton height={12} width="40%" />
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  empty: { alignItems: 'center', justifyContent: 'center', padding: spacing.xxl, gap: spacing.sm },
  compact: { padding: spacing.lg },
  iconCircle: { width: 72, height: 72, borderRadius: 36, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.sm },
  iconSmall: { width: 52, height: 52, borderRadius: 26, marginBottom: 0 },
  message: { maxWidth: 320 },
  action: { marginTop: spacing.md },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md, padding: spacing.xxl },
  skeletonList: { gap: spacing.lg, padding: spacing.lg },
  skeletonRow: { flexDirection: 'row', gap: spacing.md, alignItems: 'center' },
  skeletonText: { flex: 1, gap: spacing.sm },
});
