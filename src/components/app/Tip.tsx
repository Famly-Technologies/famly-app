import Ionicons from '@expo/vector-icons/Ionicons';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { Button, Card, Text } from '@/components/ui';
import type { TipId } from '@/features/tips/tips';
import { useTips } from '@/features/tips/useTips';
import { useI18n } from '@/providers/I18nProvider';
import { useAppTheme } from '@/providers/ThemeProvider';
import { radius, spacing } from '@/theme/tokens';

const TIP_TEXT = {
  'home.wallet': { title: 'tips.homeWalletTitle', body: 'tips.homeWalletBody' },
  'expenses.split': { title: 'tips.expensesSplitTitle', body: 'tips.expensesSplitBody' },
  'expenses.balances': { title: 'tips.expensesBalancesTitle', body: 'tips.expensesBalancesBody' },
  'bills.markPaid': { title: 'tips.billsMarkPaidTitle', body: 'tips.billsMarkPaidBody' },
  'shopping.items': { title: 'tips.shoppingItemsTitle', body: 'tips.shoppingItemsBody' },
  'family.invite': { title: 'tips.familyInviteTitle', body: 'tips.familyInviteBody' },
  'goals.entries': { title: 'tips.goalsEntriesTitle', body: 'tips.goalsEntriesBody' },
} as const satisfies Record<TipId, { title: string; body: string }>;

/**
 * One-time tip shown above a screen's content. "Got it" hides this tip,
 * "Skip all tips" turns tips off; both can be undone from Settings.
 */
export function Tip({ id, style }: { id: TipId; style?: StyleProp<ViewStyle> }) {
  const { t } = useI18n();
  const { colors } = useAppTheme();
  const tips = useTips();
  if (!tips.isVisible(id)) return null;
  const text = TIP_TEXT[id];
  return (
    <Card tone="outline" style={[styles.card, { borderColor: colors.primary }, style]} accessibilityRole="summary">
      <View style={styles.row}>
        <View style={[styles.icon, { backgroundColor: colors.primarySoft }]}>
          <Ionicons name="bulb" size={18} color={colors.primary} />
        </View>
        <View style={styles.flex}>
          <Text variant="bodyStrong">{t(text.title)}</Text>
          <Text variant="caption" tone="muted">
            {t(text.body)}
          </Text>
        </View>
      </View>
      <View style={styles.actions}>
        <Button title={t('tips.skipAll')} variant="ghost" size="sm" onPress={() => void tips.disableAll()} />
        <Button title={t('tips.gotIt')} variant="secondary" size="sm" onPress={() => void tips.dismiss(id)} />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, gap: 2 },
  card: { gap: spacing.sm, marginBottom: spacing.md },
  row: { flexDirection: 'row', gap: spacing.md, alignItems: 'flex-start' },
  icon: { width: 32, height: 32, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: spacing.sm },
});
