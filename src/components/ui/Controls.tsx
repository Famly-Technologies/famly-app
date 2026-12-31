import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';

import type { IconName } from '@/constants/categories';
import { useAppTheme } from '@/providers/ThemeProvider';
import { MIN_TOUCH, radius, spacing } from '@/theme/tokens';

import { Text } from './Text';

export interface Option<T extends string> {
  value: T;
  label: string;
  icon?: IconName;
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
}: {
  options: readonly Option<T>[];
  value: T;
  onChange: (v: T) => void;
}) {
  const { colors } = useAppTheme();
  return (
    <View style={[styles.segment, { backgroundColor: colors.surfaceAlt }]} accessibilityRole="tablist">
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            onPress={() => onChange(o.value)}
            style={[styles.segmentItem, active && [styles.segmentActive, { backgroundColor: colors.surface, shadowColor: colors.shadow }]]}>
            {o.icon ? <Ionicons name={o.icon} size={16} color={active ? colors.primary : colors.textMuted} /> : null}
            <Text variant="label" style={{ color: active ? colors.primary : colors.textMuted }} numberOfLines={1}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Chip({
  label,
  selected,
  onPress,
  icon,
  color,
  left,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  icon?: IconName;
  color?: string;
  left?: React.ReactNode;
}) {
  const { colors } = useAppTheme();
  const tint = color ?? colors.primary;
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [
        styles.chip,
        {
          backgroundColor: selected ? `${tint}1F` : colors.surface,
          borderColor: selected ? tint : colors.border,
          opacity: pressed ? 0.8 : 1,
        },
      ]}>
      {left}
      {icon ? <Ionicons name={icon} size={16} color={selected ? tint : colors.textMuted} /> : null}
      <Text variant="label" style={{ color: selected ? tint : colors.text }} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

export function ChipGroup<T extends string>({
  options,
  value,
  onChange,
  scroll = false,
}: {
  options: readonly (Option<T> & { color?: string })[];
  value: T | null;
  onChange: (v: T) => void;
  scroll?: boolean;
}) {
  const chips = options.map((o) => (
    <Chip key={o.value} label={o.label} icon={o.icon} color={o.color} selected={o.value === value} onPress={() => onChange(o.value)} />
  ));
  if (scroll) {
    return (
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipScroll} contentContainerStyle={styles.chipRow}>
        {chips}
      </ScrollView>
    );
  }
  return <View style={[styles.chipRow, styles.wrap]}>{chips}</View>;
}

export function SwitchRow({
  label,
  description,
  value,
  onValueChange,
  disabled,
  icon,
}: {
  label: string;
  description?: string;
  value: boolean;
  onValueChange: (v: boolean) => void;
  disabled?: boolean;
  icon?: IconName;
}) {
  const { colors } = useAppTheme();
  // Strong enough to see an "off" switch on a white card.
  const offTrack = `${colors.textSubtle}66`;
  return (
    <View style={styles.switchRow}>
      {icon ? <Ionicons name={icon} size={20} color={colors.primary} /> : null}
      <View style={styles.switchText}>
        <Text variant="bodyStrong">{label}</Text>
        {description ? (
          <Text variant="caption" tone="muted">
            {description}
          </Text>
        ) : null}
      </View>
      <Switch
        accessibilityLabel={label}
        value={value}
        onValueChange={onValueChange}
        disabled={disabled}
        trackColor={{ true: colors.primary, false: offTrack }}
        ios_backgroundColor={offTrack}
        style={styles.switch}
        thumbColor="#FFFFFF"
      />
    </View>
  );
}

export function ProgressBar({ value, tone = 'primary', height = 8 }: { value: number; tone?: 'primary' | 'success' | 'warning' | 'danger'; height?: number }) {
  const { colors } = useAppTheme();
  const fill = { primary: colors.primary, success: colors.success, warning: colors.warning, danger: colors.danger }[tone];
  const pct = Math.max(0, Math.min(1, value));
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(pct * 100) }}
      style={[styles.track, { height, backgroundColor: colors.surfaceAlt }]}>
      <View style={{ width: `${pct * 100}%`, height, backgroundColor: fill, borderRadius: height }} />
    </View>
  );
}

const styles = StyleSheet.create({
  segment: { flexDirection: 'row', borderRadius: radius.md, padding: 4, gap: 4 },
  segmentItem: {
    flex: 1,
    minHeight: 38,
    borderRadius: radius.sm + 2,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 6,
    paddingHorizontal: spacing.sm,
  },
  segmentActive: { shadowOpacity: 0.08, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 1 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: spacing.md,
    minHeight: 38,
    borderRadius: radius.pill,
    borderWidth: 1.5,
  },
  chipRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: 2 },
  // react-native-web gives ScrollView flex-grow: 1; in a vertical form Safari stretches
  // it (and the chips) to fill spare height. Size it to its content instead.
  chipScroll: { flexGrow: 0 },
  wrap: { flexWrap: 'wrap' },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: MIN_TOUCH + 8, paddingVertical: spacing.xs },
  // React Native aligns Switch to the top of its row by default.
  switch: { alignSelf: 'center' },
  switchText: { flex: 1, gap: 2 },
  track: { borderRadius: radius.pill, overflow: 'hidden', width: '100%' },
});
