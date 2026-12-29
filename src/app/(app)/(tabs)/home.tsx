import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { InstallAppButton } from '@/components/app/InstallApp';
import { Tip } from '@/components/app/Tip';
import { PlusBanner } from '@/components/app/Plus';
import { FamilySwitcher } from '@/components/family/FamilySwitcher';
import { HomeGoals } from '@/components/goals/HomeGoals';
import { ActivityItem, BillCard, EventRow } from '@/components/app/ItemCards';
import { Avatar, AvatarStack, Badge, Card, EmptyState, IconButton, Screen, SectionHeader, Skeleton, Text } from '@/components/ui';
import type { IconName } from '@/constants/categories';
import { expandEvents } from '@/features/calendar/recurrence';
import { summarizeForUser } from '@/features/expenses/settlement';
import { useActivity, useBalances, useBills, useEvents, useInvalidate, useShoppingLists, useShoppingSummary, useWalletMonthly, useWalletTotals } from '@/hooks/queries';
import { addDays, klToISO, todayKL } from '@/lib/dates';
import { formatSen } from '@/lib/money';
import { useCurrentFamily } from '@/providers/FamilyProvider';
import { useI18n } from '@/providers/I18nProvider';
import { useAppTheme } from '@/providers/ThemeProvider';
import { radius, spacing } from '@/theme/tokens';

function greetingKey(): 'home.goodMorning' | 'home.goodAfternoon' | 'home.goodEvening' {
  const hourKL = (new Date().getUTCHours() + 8) % 24;
  if (hourKL < 12) return 'home.goodMorning';
  if (hourKL < 19) return 'home.goodAfternoon';
  return 'home.goodEvening';
}

function QuickAction({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  const { colors } = useAppTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => [styles.quick, { opacity: pressed ? 0.7 : 1 }]}>
      <View style={[styles.quickIcon, { backgroundColor: colors.primarySoft }]}>
        <Ionicons name={icon} size={22} color={colors.primary} />
      </View>
      <Text variant="label" numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone: 'hero' | 'heroMuted' }) {
  return (
    <View style={styles.stat}>
      <Text variant="caption" tone="heroMuted">
        {label}
      </Text>
      <Text variant="bodyStrong" tone={tone} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
    </View>
  );
}

export default function Home() {
  const { t } = useI18n();
  const { colors } = useAppTheme();
  const { family, profile, members, userId, canSeeFinance, entitlements } = useCurrentFamily();
  const invalidate = useInvalidate();
  const [refreshing, setRefreshing] = useState(false);
  const [switcherOpen, setSwitcherOpen] = useState(false);

  const totals = useWalletTotals(canSeeFinance);
  const month = useWalletMonthly(1, canSeeFinance);
  const balances = useBalances();
  const bills = useBills();
  const lists = useShoppingLists();
  const items = useShoppingSummary();
  const events = useEvents();
  const activity = useActivity(6);

  const today = todayKL();
  const thisMonth = month.data?.[month.data.length - 1];
  const mySummary = summarizeForUser(
    userId,
    (balances.data ?? []).map((b) => ({ debtorId: b.debtor_id, creditorId: b.creditor_id, outstandingSen: b.outstanding_sen })),
  );
  const upcomingBills = (bills.data ?? []).filter((b) => b.is_active).slice(0, 3);
  const activeLists = (lists.data ?? []).filter((l) => !l.archived_at);
  const toBuy = (items.data ?? []).filter((i) => !i.is_purchased);
  const estRemaining = toBuy.reduce((acc, i) => acc + (i.estimated_price_sen ?? 0) * i.quantity, 0);
  const upcomingEvents = useMemo(
    () => expandEvents(events.data ?? [], new Date().toISOString(), klToISO(addDays(today, 14), '23:59')).slice(0, 3),
    [events.data, today],
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await invalidate('wallet', 'goals', 'expenses', 'bills', 'shopping', 'events', 'activity', 'members').finally(() => setRefreshing(false));
  };

  const firstName = (profile?.full_name ?? '').split(' ')[0];

  return (
    <Screen safeTop refreshing={refreshing} onRefresh={onRefresh}>
      {/* Header */}
      <View style={styles.header}>
        <Pressable onPress={() => setSwitcherOpen(true)} accessibilityRole="button" accessibilityLabel={`${family.name}, ${t('family.switchOrAdd')}`} style={styles.headerLeft}>
          <Avatar name={family.name} path={family.avatar_path} bucket="family-images" size={44} seed={family.id} />
          <View style={styles.flex}>
            <Text variant="caption" tone="muted">
              {t(greetingKey())}
              {firstName ? `, ${firstName}` : ''} 👋
            </Text>
            <View style={styles.familyRow}>
              <Text variant="heading" numberOfLines={1} style={styles.shrink}>
                {family.name}
              </Text>
              <Ionicons name="chevron-down" size={18} color={colors.textSubtle} />
              {/* Server entitlements, not the raw row: an expired subscription row still says PLUS. */}
              {entitlements.plan === 'PLUS' ? <Badge label="PLUS" tone="plus" icon="star" /> : null}
            </View>
          </View>
        </Pressable>
        <InstallAppButton />
        <IconButton icon="settings-outline" accessibilityLabel={t('settings.title')} onPress={() => router.push('/settings')} filled />
      </View>
      <FamilySwitcher visible={switcherOpen} onClose={() => setSwitcherOpen(false)} />

      <Tip id="home.wallet" />
      {/* Wallet overview */}
      <Card tone="hero" onPress={() => router.push('/wallet')} accessibilityLabel={t('home.openWallet')} style={styles.hero}>
        <View style={styles.heroTop}>
          <Text variant="label" tone="heroMuted">
            {t('home.thisMonth')}
          </Text>
          <AvatarStack people={members} size={28} />
        </View>
        {canSeeFinance ? (
          <>
            <Text variant="caption" tone="heroMuted" style={styles.heroLabel}>
              {t('wallet.balance')}
            </Text>
            {totals.isPending ? (
              <Skeleton height={34} width={180} />
            ) : (
              <Text variant="display" tone="hero" numberOfLines={1} adjustsFontSizeToFit>
                {formatSen(totals.data?.balance_sen ?? 0)}
              </Text>
            )}
            <View style={styles.stats}>
              <Stat label={t('home.income')} value={formatSen(thisMonth?.income_sen ?? 0)} tone="hero" />
              <View style={styles.statDivider} />
              <Stat label={t('home.expenses')} value={formatSen(thisMonth?.expense_sen ?? 0)} tone="hero" />
              <View style={styles.statDivider} />
              <Stat label={t('home.balance')} value={formatSen((thisMonth?.income_sen ?? 0) - (thisMonth?.expense_sen ?? 0))} tone="hero" />
            </View>
            <Text variant="tiny" tone="heroMuted" style={styles.heroFoot}>
              {t('home.walletLedger')}
            </Text>
          </>
        ) : (
          <View style={styles.hidden}>
            <Ionicons name="lock-closed" size={20} color={colors.heroMuted} />
            <Text tone="heroMuted" style={styles.flex}>
              {t('home.financeHidden')}
            </Text>
          </View>
        )}
      </Card>

      {/* Quick actions */}
      <View style={styles.quickRow}>
        <QuickAction icon="pie-chart" label={t('home.addExpense')} onPress={() => router.push('/expenses/new')} />
        <QuickAction icon="receipt" label={t('home.addBill')} onPress={() => router.push('/bills/new')} />
        <QuickAction icon="cart" label={t('home.addItem')} onPress={() => router.push({ pathname: '/shopping', params: { add: '1' } })} />
        <QuickAction icon="calendar" label={t('home.addEvent')} onPress={() => router.push('/calendar/new')} />
      </View>

      <PlusBanner compact style={styles.plus} />

      {/* Split bills */}
      <SectionHeader title={t('home.pendingSettlements')} actionLabel={t('expenses.balances')} onAction={() => router.push('/expenses/balances')} />
      <Card onPress={() => router.push('/expenses/balances')} accessibilityLabel={t('expenses.balances')}>
        {mySummary.youOweSen === 0 && mySummary.owedToYouSen === 0 ? (
          <View style={styles.settled}>
            <Ionicons name="checkmark-circle" size={22} color={colors.success} />
            <Text>{t('home.allSettled')}</Text>
          </View>
        ) : (
          <View style={styles.split}>
            <View style={styles.flex}>
              <Text variant="caption" tone="muted">
                {t('home.youOwe')}
              </Text>
              <Text variant="heading" tone={mySummary.youOweSen > 0 ? 'danger' : 'default'}>
                {formatSen(mySummary.youOweSen)}
              </Text>
            </View>
            <View style={[styles.splitDivider, { backgroundColor: colors.divider }]} />
            <View style={styles.flex}>
              <Text variant="caption" tone="muted">
                {t('home.owedToYou')}
              </Text>
              <Text variant="heading" tone={mySummary.owedToYouSen > 0 ? 'success' : 'default'}>
                {formatSen(mySummary.owedToYouSen)}
              </Text>
            </View>
          </View>
        )}
      </Card>

      <HomeGoals />

      {/* Bills */}
      <SectionHeader title={t('home.upcomingBills')} actionLabel={t('common.seeAll')} onAction={() => router.push('/bills')} />
      {bills.isPending ? (
        <Skeleton height={72} />
      ) : upcomingBills.length === 0 ? (
        <Card>
          <EmptyState compact icon="receipt-outline" title={t('home.noBills')} actionLabel={t('bills.add')} onAction={() => router.push('/bills/new')} />
        </Card>
      ) : (
        <View style={styles.list}>
          {upcomingBills.map((b) => (
            <BillCard key={b.id} bill={b} onPress={() => router.push({ pathname: '/bills/[id]', params: { id: b.id } })} />
          ))}
        </View>
      )}

      {/* Shopping */}
      <SectionHeader title={t('home.shopping')} actionLabel={t('common.seeAll')} onAction={() => router.push('/shopping')} />
      <Card onPress={() => router.push('/shopping')} accessibilityLabel={t('home.shopping')}>
        <View style={styles.shopping}>
          <View style={[styles.quickIcon, { backgroundColor: colors.successSoft }]}>
            <Ionicons name="cart" size={22} color={colors.success} />
          </View>
          <View style={styles.flex}>
            <Text variant="bodyStrong">{activeLists.length === 0 ? t('home.noShoppingList') : t('home.itemsLeft', { count: toBuy.length })}</Text>
            {activeLists.length > 0 ? (
              <Text variant="caption" tone="muted">
                {activeLists.map((l) => l.name).join(', ')}
                {estRemaining > 0 ? ` · ${t('home.estimated', { amount: formatSen(estRemaining) })}` : ''}
              </Text>
            ) : null}
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.textSubtle} />
        </View>
      </Card>

      {/* Events */}
      <SectionHeader title={t('home.upcomingEvents')} actionLabel={t('common.seeAll')} onAction={() => router.push('/calendar')} />
      {events.isPending ? (
        <Skeleton height={64} />
      ) : upcomingEvents.length === 0 ? (
        <Card>
          <EmptyState compact icon="calendar-outline" title={t('home.noEvents')} actionLabel={t('calendar.newEvent')} onAction={() => router.push('/calendar/new')} />
        </Card>
      ) : (
        <View style={styles.list}>
          {upcomingEvents.map((o) => (
            <EventRow key={o.key} occurrence={o} onPress={() => router.push({ pathname: '/calendar/[id]', params: { id: o.event.id } })} />
          ))}
        </View>
      )}

      {/* Activity */}
      <SectionHeader title={t('home.recentActivity')} actionLabel={t('common.seeAll')} onAction={() => router.push('/activity')} />
      <Card>
        {activity.isPending ? (
          <Skeleton height={40} />
        ) : (activity.data ?? []).length === 0 ? (
          <Text tone="muted">{t('home.noActivity')}</Text>
        ) : (
          (activity.data ?? []).map((a) => <ActivityItem key={a.id} item={a} />)
        )}
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginBottom: spacing.lg },
  headerLeft: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  familyRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  shrink: { flexShrink: 1 },
  flex: { flex: 1 },
  hero: { padding: spacing.xl, gap: spacing.xs },
  heroTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  heroLabel: { marginTop: spacing.sm },
  heroFoot: { marginTop: spacing.sm },
  stats: { flexDirection: 'row', marginTop: spacing.lg, alignItems: 'center' },
  stat: { flex: 1, gap: 2 },
  statDivider: { width: 1, height: 28, backgroundColor: 'rgba(255,255,255,0.25)', marginHorizontal: spacing.sm },
  plus: { marginTop: spacing.xl },
  hidden: { flexDirection: 'row', gap: spacing.sm, alignItems: 'center', marginTop: spacing.md },
  quickRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: spacing.xl },
  quick: { alignItems: 'center', gap: spacing.xs, flex: 1 },
  quickIcon: { width: 52, height: 52, borderRadius: radius.lg, alignItems: 'center', justifyContent: 'center' },
  settled: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  split: { flexDirection: 'row', alignItems: 'center' },
  splitDivider: { width: 1, height: 36, marginHorizontal: spacing.lg },
  list: { gap: spacing.sm },
  shopping: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
});
