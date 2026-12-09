import { Pressable, StyleSheet, View } from 'react-native';

import { IconButton, Text } from '@/components/ui';
import { addMonths, parseDate, startOfMonth, todayKL, type DateString } from '@/lib/dates';
import { useI18n } from '@/providers/I18nProvider';
import { useAppTheme } from '@/providers/ThemeProvider';
import { radius, spacing } from '@/theme/tokens';

/** Month navigator. `value` null means "all months" when allowAll is set. */
export function MonthSwitcher({
  value,
  onChange,
  allowAll = false,
}: {
  value: DateString | null;
  onChange: (v: DateString | null) => void;
  allowAll?: boolean;
}) {
  const { t, monthName } = useI18n();
  const { colors } = useAppTheme();
  const current = value ?? startOfMonth(todayKL());
  const { year, month } = parseDate(current);
  const isFuture = startOfMonth(current) >= startOfMonth(todayKL());

  return (
    <View style={[styles.wrap, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <IconButton icon="chevron-back" accessibilityLabel={t('common.previous')} onPress={() => onChange(addMonths(startOfMonth(current), -1))} size={20} />
      <Pressable
        style={styles.center}
        accessibilityRole="button"
        onPress={() => (allowAll ? onChange(value ? null : startOfMonth(todayKL())) : onChange(startOfMonth(todayKL())))}>
        <Text variant="subheading" align="center">
          {value === null ? t('common.all') : `${monthName(month)} ${year}`}
        </Text>
      </Pressable>
      <IconButton
        icon="chevron-forward"
        accessibilityLabel={t('common.next')}
        onPress={() => onChange(addMonths(startOfMonth(current), 1))}
        disabled={isFuture && value !== null}
        style={isFuture && value !== null ? styles.disabled : undefined}
        size={20}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', alignItems: 'center', borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: spacing.xs },
  center: { flex: 1, minHeight: 44, justifyContent: 'center' },
  disabled: { opacity: 0.3 },
});
