import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Linking, Platform, StyleSheet, View } from 'react-native';

import { LegalLink } from '@/components/app/LegalLink';
import { Badge, Button, Card, Divider, Screen, SectionHeader, SegmentedControl, Text, useToast } from '@/components/ui';
import { subscriptionDisplayState, WEB_PRICES, yearlyComparison, yearlySavingsPercent } from '@/features/subscription/entitlements';
import { getBillingProvider, getStorePrices, manageSubscriptionsUrl, type PurchaseOutcome, usesStorePrices } from '@/features/subscription/provider';
import { useAction } from '@/hooks/useAction';
import { klDateOf } from '@/lib/dates';
import { formatStoreAmount } from '@/lib/money';
import { useCurrentFamily } from '@/providers/FamilyProvider';
import { useI18n } from '@/providers/I18nProvider';
import { spacing } from '@/theme/tokens';
import type { BillingPeriod } from '@/types/database';

const FEATURES = [
  ['featMembers', 'valMembersFree', 'valMembersPlus'],
  ['featLists', 'valListsFree', 'valListsPlus'],
  ['featHistory', 'valHistoryFree', 'valHistoryPlus'],
  ['featBudgets', 'valBudgetsFree', 'valBudgetsPlus'],
  ['featInsights', 'valInsightsFree', 'valInsightsPlus'],
  ['featReminders', 'valRemindersFree', 'valRemindersPlus'],
  ['featGoals', 'valGoalsFree', 'valGoalsPlus'],
] as const;

export default function SubscriptionScreen() {
  const { t, formatDate } = useI18n();
  const { familyId, family, families, subscription, isAdmin, refresh } = useCurrentFamily();
  const { show } = useToast();
  const { busy, run } = useAction();
  const [period, setPeriod] = useState<BillingPeriod>('YEARLY');
  const provider = getBillingProvider();
  const billingOff = provider.id === 'unavailable';
  const state = subscriptionDisplayState(subscription);
  const endDate = subscription?.current_period_end ? formatDate(klDateOf(subscription.current_period_end), 'long') : '';
  const isPlus = state === 'active' || state === 'cancelling';

  // In a store build the App Store / Google Play decides the price, so show exactly what it reports.
  const fromStore = usesStorePrices();
  const store = useQuery({ queryKey: ['storePrices', familyId], queryFn: () => getStorePrices(familyId), enabled: fromStore && !isPlus });
  const sen = fromStore ? (store.data?.sen ?? null) : WEB_PRICES;
  const compare = sen ? yearlyComparison(sen) : null;
  const yearlySaves = !!compare && compare.savingSen > 0;
  const money = (amount: number) => formatStoreAmount(amount, store.data?.currency ?? 'MYR');
  const storePrice = period === 'MONTHLY' ? store.data?.monthly : store.data?.yearly;
  // Ringgit is written the same way as everywhere else in the app; other currencies exactly as the store writes them.
  const price = !sen ? null : store.data && store.data.currency !== 'MYR' ? storePrice : money(period === 'MONTHLY' ? sen.monthlySen : sen.yearlySen);

  // Entitlements are always re-read from the server after any billing action.
  const afterBilling = async (outcome: PurchaseOutcome) => {
    if (outcome === 'cancelled') return;
    await refresh();
    show(t(outcome === 'completed' ? 'subscription.plusActive' : 'subscription.purchasePending'));
  };
  const purchase = (p: BillingPeriod) => run(async () => afterBilling(await provider.purchase(familyId, p)));
  // Web: RevenueCat's customer portal (or the store, if the family subscribed in an app).
  const canManage = isPlus && subscription?.provider !== 'MOCK' && (Platform.OS !== 'web' || provider.canPurchase);
  const openManage = () =>
    run(async () => {
      const url = await manageSubscriptionsUrl(familyId);
      if (url) await Linking.openURL(url);
      else show(t('subscription.manageElsewhere'));
    });

  return (
    <Screen>
      <Card tone="hero">
        <Badge label={t('subscription.title')} tone="plus" icon="sparkles" />
        <Text variant="title" tone="hero" style={styles.mt}>
          {isPlus ? t('subscription.plusActive') : t('subscription.upgradeTitle')}
        </Text>
        <Text tone="heroMuted">{families.length > 1 ? t('subscription.onlyThisFamily', { name: family.name }) : t('subscription.subtitle')}</Text>
        <Text variant="bodyStrong" tone="hero" style={styles.mt}>
          {state === 'active'
            ? t('subscription.statusActive', { date: endDate })
            : state === 'cancelling'
              ? t('subscription.statusCancelling', { date: endDate })
              : state === 'expired'
                ? t('subscription.statusExpired')
                : t('subscription.statusFree')}
        </Text>
      </Card>

      <SectionHeader title={t('subscription.compare')} />
      <Card padded={false}>
        <View style={styles.tableRow}>
          <Text variant="label" tone="muted" style={styles.featureCol}>
            {t('subscription.feature')}
          </Text>
          <Text variant="label" tone="muted" style={styles.valCol} align="center">
            {t('subscription.free')}
          </Text>
          <Text variant="label" tone="primary" style={styles.valCol} align="center">
            {t('subscription.plus')}
          </Text>
        </View>
        {FEATURES.map(([f, free, plus]) => (
          <View key={f}>
            <Divider />
            <View style={styles.tableRow}>
              <Text style={styles.featureCol}>{t(`subscription.${f}`)}</Text>
              <Text variant="caption" tone="muted" style={styles.valCol} align="center">
                {t(`subscription.${free}`)}
              </Text>
              <Text variant="caption" tone="primary" style={styles.valCol} align="center">
                {t(`subscription.${plus}`)}
              </Text>
            </View>
          </View>
        ))}
      </Card>

      {!isPlus ? (
        <>
          <SectionHeader title={t('subscription.subscribe')} />
          <SegmentedControl
            value={period}
            onChange={setPeriod}
            options={[
              { value: 'MONTHLY', label: t('subscription.monthly') },
              { value: 'YEARLY', label: sen && yearlySaves ? `${t('subscription.yearly')} · ${t('subscription.savePercent', { pct: yearlySavingsPercent(sen) })}` : t('subscription.yearly') },
            ]}
          />
          <View style={styles.priceRow}>
            {period === 'YEARLY' && compare && yearlySaves ? (
              // Decorative for screen readers: the sentence below explains the same amount.
              <Text tone="muted" style={styles.oldPrice} aria-hidden>
                {money(compare.twelveMonthsSen)}
              </Text>
            ) : null}
            <Text variant="heading">
              {price ? t(period === 'MONTHLY' ? 'subscription.perMonth' : 'subscription.perYear', { price }) : store.isError ? '—' : '…'}
            </Text>
          </View>
          {sen && compare && yearlySaves ? (
            <Text variant="caption" tone="muted" align="center" style={styles.priceDetail}>
              {period === 'MONTHLY'
                ? t('subscription.monthlyDetail', {
                    full: money(compare.twelveMonthsSen),
                    yearly: money(sen.yearlySen),
                    saving: money(compare.savingSen),
                  })
                : t('subscription.yearlyDetail', {
                    monthly: money(sen.monthlySen),
                    full: money(compare.twelveMonthsSen),
                    saving: money(compare.savingSen),
                    perMonth: money(compare.perMonthSen),
                  })}
            </Text>
          ) : null}
          {store.isError ? (
            <View style={styles.actions}>
              <Text tone="muted" align="center">
                {t('errors.BILLING_UNAVAILABLE')}
              </Text>
              <Button title={t('common.retry')} variant="outline" fullWidth loading={store.isFetching} onPress={() => void store.refetch()} />
            </View>
          ) : null}
        </>
      ) : null}

      {billingOff && !isPlus ? (
        // No billing key in this build (e.g. web before the production Web Billing key exists):
        // say so plainly instead of showing disabled buttons or developer notes.
        <Card tone="soft" style={styles.mt}>
          <Text variant="bodyStrong" align="center">
            {t('subscription.comingSoonTitle')}
          </Text>
          <Text variant="caption" tone="muted" align="center">
            {t('subscription.comingSoonBody')}
          </Text>
        </Card>
      ) : !isAdmin ? (
        <Text tone="muted" align="center" style={styles.mt}>
          {t('subscription.adminOnly')}
        </Text>
      ) : (
        <View style={styles.actions}>
          {!isPlus && provider.id !== 'mock' ? (
            <Button title={t('subscription.subscribe')} icon="sparkles" size="lg" fullWidth loading={busy} disabled={!price} onPress={() => void purchase(period)} />
          ) : null}
          {canManage ? (
            <Button title={t('subscription.manage')} variant="outline" fullWidth loading={busy} onPress={() => void openManage()} />
          ) : null}
          {provider.id !== 'mock' && !billingOff ? (
            <Button
              title={t('subscription.restore')}
              variant="ghost"
              fullWidth
              onPress={() =>
                void run(async () => {
                  const outcome = await provider.restore(familyId);
                  if (outcome === 'completed') {
                    await afterBilling(outcome);
                  } else {
                    await refresh();
                    show(t('subscription.restoreNone'));
                  }
                })
              }
            />
          ) : null}
        </View>
      )}

      {isAdmin && provider.id === 'mock' ? (
        <Card tone="outline" style={styles.mt}>
          <Text variant="bodyStrong">{t('subscription.devMock')}</Text>
          <Text variant="caption" tone="muted">
            {t('subscription.devMockBody')}
          </Text>
          <View style={styles.actions}>
            <Button title={t('subscription.devActivateMonthly')} size="sm" variant="secondary" loading={busy} onPress={() => void purchase('MONTHLY')} />
            <Button title={t('subscription.devActivateYearly')} size="sm" variant="secondary" loading={busy} onPress={() => void purchase('YEARLY')} />
            <Button
              title={t('subscription.devCancel')}
              size="sm"
              variant="dangerGhost"
              loading={busy}
              onPress={() =>
                void run(async () => {
                  await provider.cancel?.(familyId);
                  await refresh();
                })
              }
            />
          </View>
        </Card>
      ) : null}

      {billingOff ? null : (
        <Text variant="caption" tone="subtle" style={styles.mt}>
          {/* Name only this device's store: App Review rejects iOS apps that mention other platforms. */}
          {Platform.OS === 'web' ? t('subscription.billingNoteWeb') : t('subscription.billingNote', { store: Platform.OS === 'ios' ? 'App Store' : 'Google Play' })}
        </Text>
      )}
      {/* App Store guideline 3.1.2: the subscription screen must link to the terms and privacy policy. */}
      <Text variant="caption" tone="muted" align="center" style={styles.mt}>
        <LegalLink page="terms" /> · <LegalLink page="privacy" />
      </Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  mt: { marginTop: spacing.md },
  priceRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'center', gap: spacing.sm, marginTop: spacing.md },
  oldPrice: { textDecorationLine: 'line-through' },
  priceDetail: { marginTop: spacing.xs },
  tableRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.lg, paddingVertical: spacing.md, gap: spacing.sm },
  featureCol: { flex: 1.4 },
  valCol: { flex: 1 },
  actions: { gap: spacing.sm, marginTop: spacing.lg },
});
