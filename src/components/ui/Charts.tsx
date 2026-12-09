import { StyleSheet, View } from 'react-native';

import { formatSen, formatSenCompact } from '@/lib/money';
import { useAppTheme } from '@/providers/ThemeProvider';
import { radius, spacing } from '@/theme/tokens';

import { Text } from './Text';

export interface BarGroup {
  label: string;
  a: number; // e.g. income (sen)
  b: number; // e.g. expense (sen)
}

/** Grouped vertical bars (income vs spending) without native chart deps. */
export function GroupedBarChart({ data, height = 150, aLabel, bLabel }: { data: BarGroup[]; height?: number; aLabel: string; bLabel: string }) {
  const { colors } = useAppTheme();
  const max = Math.max(1, ...data.flatMap((d) => [d.a, d.b]));
  return (
    <View>
      <View style={styles.legend}>
        <LegendDot color={colors.success} label={aLabel} />
        <LegendDot color={colors.primary} label={bLabel} />
      </View>
      <View style={[styles.chart, { height }]} accessibilityRole="image" accessibilityLabel={`${aLabel} / ${bLabel}`}>
        {data.map((d) => (
          <View
            key={d.label}
            style={styles.group}
            accessible
            accessibilityLabel={`${d.label}: ${aLabel} ${formatSen(d.a)}, ${bLabel} ${formatSen(d.b)}`}>
            <View style={styles.bars}>
              <View style={[styles.bar, { height: Math.max(2, (d.a / max) * (height - 24)), backgroundColor: colors.success }]} />
              <View style={[styles.bar, { height: Math.max(2, (d.b / max) * (height - 24)), backgroundColor: colors.primary }]} />
            </View>
            <Text variant="tiny" tone="muted" numberOfLines={1}>
              {d.label}
            </Text>
          </View>
        ))}
      </View>
      <Text variant="tiny" tone="subtle" align="right">
        max {formatSenCompact(max)}
      </Text>
    </View>
  );
}

function LegendDot({ color, label }: { color: string; label: string }) {
  return (
    <View style={styles.legendItem}>
      <View style={[styles.dot, { backgroundColor: color }]} />
      <Text variant="caption" tone="muted">
        {label}
      </Text>
    </View>
  );
}

/** Horizontal share bars for a category breakdown. */
export function ShareBars({ items }: { items: { key: string; label: string; valueSen: number; percent: number; color: string }[] }) {
  const { colors } = useAppTheme();
  return (
    <View style={styles.shareList}>
      <View style={[styles.stacked, { backgroundColor: colors.surfaceAlt }]}>
        {items.map((i) => (
          <View key={i.key} style={{ flex: Math.max(i.percent, 0.5), backgroundColor: i.color }} />
        ))}
      </View>
      {items.map((i) => (
        <View key={i.key} style={styles.shareRow} accessible accessibilityLabel={`${i.label} ${formatSen(i.valueSen)} ${i.percent}%`}>
          <View style={[styles.dot, { backgroundColor: i.color }]} />
          <Text style={styles.flex} numberOfLines={1}>
            {i.label}
          </Text>
          <Text variant="caption" tone="muted">
            {i.percent}%
          </Text>
          <Text variant="bodyStrong">{formatSen(i.valueSen)}</Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  legend: { flexDirection: 'row', gap: spacing.lg, marginBottom: spacing.sm },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  chart: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm },
  group: { flex: 1, alignItems: 'center', gap: 4 },
  bars: { flexDirection: 'row', alignItems: 'flex-end', gap: 3 },
  bar: { width: 10, borderTopLeftRadius: 4, borderTopRightRadius: 4 },
  shareList: { gap: spacing.md },
  stacked: { flexDirection: 'row', height: 14, borderRadius: radius.pill, overflow: 'hidden' },
  shareRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  flex: { flex: 1 },
});
