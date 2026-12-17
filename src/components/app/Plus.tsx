import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { Badge, Card, Text } from '@/components/ui';
import type { IconName } from '@/constants/categories';
import { useFamily } from '@/providers/FamilyProvider';
import { useI18n } from '@/providers/I18nProvider';
import { useAppTheme } from '@/providers/ThemeProvider';
import { radius, spacing } from '@/theme/tokens';

/**
 * Discoverability for Famly Plus. These components only advertise and link to
 * the subscription screen; they never grant anything. Limits stay enforced by
 * the database regardless of what is shown here.
 */

const openSubscription = () => router.push('/settings/subscription');

const BENEFITS: { icon: IconName; key: 'subscription.benefitMembers' | 'subscription.benefitLists' | 'subscription.benefitHistory' | 'subscription.benefitBudgets' | 'subscription.benefitInsights' | 'subscription.benefitReminders' | 'subscription.benefitGoals' }[] = [
  { icon: 'flag', key: 'subscription.benefitGoals' },
  { icon: 'people', key: 'subscription.benefitMembers' },
  { icon: 'cart', key: 'subscription.benefitLists' },
  { icon: 'time', key: 'subscription.benefitHistory' },
  { icon: 'pie-chart', key: 'subscription.benefitBudgets' },
  { icon: 'stats-chart', key: 'subscription.benefitInsights' },
  { icon: 'notifications', key: 'subscription.benefitReminders' },
];

/** Card listing Plus benefits. Renders nothing when the family is already on Plus. */
export function PlusBanner({ compact = false, style }: { compact?: boolean; style?: StyleProp<ViewStyle> }) {
  const { t } = useI18n();
  const { colors } = useAppTheme();
  const { entitlements } = useFamily();
  if (entitlements.plan !== 'FREE') return null;

  const items = compact ? BENEFITS.slice(0, 3) : BENEFITS;
  return (
    <Card tone="soft" onPress={openSubscription} accessibilityLabel={t('subscription.bannerTitle')} style={[styles.banner, style]}>
      <View style={styles.bannerHead}>
        <View style={[styles.bannerIcon, { backgroundColor: '#F5B94A' }]}>
          <Ionicons name="sparkles" size={20} color="#3A2600" />
        </View>
        <View style={styles.flex}>
          <Text variant="subheading">{t('subscription.bannerTitle')}</Text>
          <Text variant="caption" tone="muted">
            {t('subscription.bannerBody')}
          </Text>
        </View>
      </View>
      <View style={styles.benefits}>
        {items.map((b) => (
          <View key={b.key} style={styles.benefit}>
            <Ionicons name={b.icon} size={16} color={colors.primary} />
            <Text variant="caption" style={styles.flex}>
              {t(b.key)}
            </Text>
          </View>
        ))}
      </View>
      {/* Looks like a button but is part of the pressable card: a real Button here
          would nest <button> inside <button> on web (invalid HTML, hydration error). */}
      <View style={[styles.cta, { backgroundColor: colors.primary }]}>
        <Ionicons name="sparkles" size={16} color={colors.onPrimary} />
        <Text variant="label" style={{ color: colors.onPrimary }}>
          {t('subscription.seePlus')}
        </Text>
      </View>
    </Card>
  );
}

/**
 * Inline "Plus" hint next to a limited feature. Shown on the Free plan only.
 * Pressable for everyone: members land on the subscription screen, which
 * explains that owners/admins manage the plan.
 */
export function PlusHint({ text }: { text: string }) {
  const { t } = useI18n();
  const { colors } = useAppTheme();
  const { entitlements } = useFamily();
  if (entitlements.plan !== 'FREE') return null;
  return (
    <Pressable
      onPress={openSubscription}
      accessibilityRole="button"
      accessibilityLabel={`${t('subscription.plusOnly')}. ${text}`}
      style={({ pressed }) => [styles.hint, { backgroundColor: colors.surfaceAlt, opacity: pressed ? 0.7 : 1 }]}
    >
      <Badge label={t('subscription.plusOnly')} tone="plus" icon="sparkles" />
      <Text variant="caption" tone="muted" style={styles.flex}>
        {text}
      </Text>
      <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  banner: { gap: spacing.md },
  bannerHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  bannerIcon: { width: 40, height: 40, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  benefits: { gap: spacing.sm },
  cta: { minHeight: 36, borderRadius: radius.lg, paddingHorizontal: spacing.md, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.xs },
  benefit: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  hint: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
  },
});
