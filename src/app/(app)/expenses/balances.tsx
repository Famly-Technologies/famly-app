import Ionicons from '@expo/vector-icons/Ionicons';
import { StyleSheet, View } from 'react-native';

import { Tip } from '@/components/app/Tip';
import { Avatar, Button, Card, EmptyState, ErrorState, Screen, SkeletonList, Text, useToast } from '@/components/ui';
import { netPairBalances, summarizeForUser } from '@/features/expenses/settlement';
import { isAdminRole } from '@/features/family/permissions';
import { useBalances, useInvalidate } from '@/hooks/queries';
import { useAction } from '@/hooks/useAction';
import { confirmAction } from '@/lib/confirm';
import { formatSen } from '@/lib/money';
import { uuidv4 } from '@/lib/uuid';
import { useCurrentFamily } from '@/providers/FamilyProvider';
import { useI18n } from '@/providers/I18nProvider';
import { useAppTheme } from '@/providers/ThemeProvider';
import { settleAllBetween } from '@/services/expenses';
import { spacing } from '@/theme/tokens';

export default function BalancesScreen() {
  const { t } = useI18n();
  const { colors } = useAppTheme();
  const { familyId, userId, role, memberName, member } = useCurrentFamily();
  const balances = useBalances();
  const invalidate = useInvalidate();
  const { show } = useToast();
  const { busy, run } = useAction();

  const rows = (balances.data ?? []).map((b) => ({ debtorId: b.debtor_id, creditorId: b.creditor_id, outstandingSen: b.outstanding_sen }));
  const net = netPairBalances(rows);
  const mine = summarizeForUser(userId, rows);
  const nameOf = (id: string) => (id === userId ? t('common.you') : memberName(id));

  const settle = async (from: string, to: string, amountSen: number) => {
    const ok = await confirmAction({
      title: t('expenses.settleUp'),
      message: t('expenses.settleUpConfirm', { from: nameOf(from), to: nameOf(to), amount: formatSen(amountSen) }),
      confirmLabel: t('common.confirm'),
      cancelLabel: t('common.cancel'),
    });
    if (!ok) return;
    await run(async () => {
      // One idempotency key per confirmed action; the RPC clears both directions.
      await settleAllBetween(familyId, from, to, uuidv4());
      await invalidate('expenses', 'activity');
      show(t('expenses.settleUpDone'));
    });
  };

  return (
    <Screen refreshing={balances.isRefetching} onRefresh={() => void balances.refetch()}>
      <Tip id="expenses.balances" />
      <Card tone="hero">
        <View style={styles.summary}>
          <View style={styles.flex}>
            <Text variant="caption" tone="heroMuted">
              {t('home.youOwe')}
            </Text>
            <Text variant="amount" tone="hero">
              {formatSen(mine.youOweSen)}
            </Text>
          </View>
          <View style={styles.flex}>
            <Text variant="caption" tone="heroMuted">
              {t('home.owedToYou')}
            </Text>
            <Text variant="amount" tone="hero">
              {formatSen(mine.owedToYouSen)}
            </Text>
          </View>
        </View>
      </Card>

      <Text variant="heading" style={styles.heading}>
        {t('expenses.balancesTitle')}
      </Text>
      {balances.isPending ? (
        <SkeletonList rows={3} />
      ) : balances.isError ? (
        <ErrorState error={balances.error} onRetry={() => void balances.refetch()} />
      ) : net.length === 0 ? (
        <EmptyState icon="checkmark-done-circle-outline" title={t('expenses.balancesEmpty')} compact />
      ) : (
        <View style={styles.list}>
          {net.map((b) => {
            const from = member(b.fromUserId);
            const to = member(b.toUserId);
            // Debtor, creditor or an admin may confirm a settle-up.
            const allowed = b.fromUserId === userId || b.toUserId === userId || isAdminRole(role);
            return (
              <Card key={`${b.fromUserId}-${b.toUserId}`}>
                <View style={styles.pair}>
                  <Avatar name={from?.name} path={from?.avatarPath} size={36} seed={b.fromUserId} />
                  <Ionicons name="arrow-forward" size={18} color={colors.textSubtle} />
                  <Avatar name={to?.name} path={to?.avatarPath} size={36} seed={b.toUserId} />
                  <View style={styles.flex}>
                    <Text variant="bodyStrong" numberOfLines={2}>
                      {t('expenses.owes', { from: nameOf(b.fromUserId), to: nameOf(b.toUserId) })}
                    </Text>
                    <Text variant="heading" tone={b.fromUserId === userId ? 'danger' : b.toUserId === userId ? 'success' : 'default'}>
                      {formatSen(b.amountSen)}
                    </Text>
                  </View>
                </View>
                {allowed ? (
                  <Button
                    title={t('expenses.settleUp')}
                    icon="checkmark-circle-outline"
                    variant="secondary"
                    size="sm"
                    loading={busy}
                    onPress={() => void settle(b.fromUserId, b.toUserId, b.amountSen)}
                    style={styles.settleBtn}
                  />
                ) : null}
              </Card>
            );
          })}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  summary: { flexDirection: 'row', gap: spacing.lg },
  heading: { marginTop: spacing.xl, marginBottom: spacing.md },
  list: { gap: spacing.md },
  pair: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  settleBtn: { marginTop: spacing.md, alignSelf: 'flex-start' },
});
