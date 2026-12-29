import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { WalletRestricted } from '@/components/wallet/WalletRestricted';
import { WalletTxForm } from '@/components/wallet/WalletTxForm';
import { Button, Card, ErrorState, LoadingState, Screen, Text, useToast } from '@/components/ui';
import { canEditOwnedRecord } from '@/features/family/permissions';
import { useInvalidate } from '@/hooks/queries';
import { useAction } from '@/hooks/useAction';
import { confirmAction } from '@/lib/confirm';
import { formatSen } from '@/lib/money';
import { qk } from '@/lib/query';
import { useCurrentFamily } from '@/providers/FamilyProvider';
import { useI18n } from '@/providers/I18nProvider';
import { deleteTransaction, getTransaction } from '@/services/wallet';
import { spacing } from '@/theme/tokens';

export default function WalletEntryScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, tDynamic, formatDate } = useI18n();
  const { familyId, canSeeFinance, role, userId } = useCurrentFamily();
  const invalidate = useInvalidate();
  const { show } = useToast();
  const { busy, run } = useAction();
  const q = useQuery({ queryKey: [...qk.wallet(familyId), 'detail', id], queryFn: () => getTransaction(familyId, id), enabled: canSeeFinance });

  if (!canSeeFinance) return <WalletRestricted />;
  if (q.isPending) return <LoadingState />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;

  const tx = q.data;
  const linked = tx.expense_id !== null || tx.bill_payment_id !== null;
  const canEdit = !linked && canEditOwnedRecord(role, userId, tx.created_by);
  const done = () => {
    void invalidate('wallet', 'budgets');
    router.back();
  };

  const onDelete = async () => {
    const ok = await confirmAction({
      title: t('common.delete'),
      message: t('wallet.deleteConfirm'),
      confirmLabel: t('common.delete'),
      cancelLabel: t('common.cancel'),
      destructive: true,
    });
    if (!ok) return;
    const deleted = await run(async () => {
      await deleteTransaction(tx.id);
      return true;
    });
    if (deleted) {
      show(t('common.deleted'));
      done();
    }
  };

  if (!canEdit) {
    return (
      <Screen>
        <Card>
          <Text variant="caption" tone="muted">
            {tx.type === 'INCOME' ? t('wallet.income') : t('wallet.expense')} · {tDynamic(`categories.${tx.category}`, tx.category)}
          </Text>
          <Text variant="title">{tx.description}</Text>
          <Text variant="display" tone={tx.type === 'INCOME' ? 'success' : 'default'} style={styles.amount}>
            {tx.type === 'INCOME' ? '+' : '−'}
            {formatSen(tx.amount_sen)}
          </Text>
          <Text tone="muted">{formatDate(tx.occurred_on, 'long')}</Text>
          {tx.notes ? <Text style={styles.amount}>{tx.notes}</Text> : null}
        </Card>
        {linked ? (
          <Card tone="soft" style={styles.section}>
            <Text variant="bodyStrong">{tx.expense_id ? t('wallet.linkedExpense') : t('wallet.linkedBill')}</Text>
            <Text tone="muted">{t('wallet.linkedHint')}</Text>
            {tx.expense_id ? (
              <Button
                title={t('common.details')}
                variant="secondary"
                size="sm"
                style={styles.section}
                onPress={() => router.push({ pathname: '/expenses/[id]', params: { id: tx.expense_id ?? '' } })}
              />
            ) : null}
          </Card>
        ) : null}
      </Screen>
    );
  }

  return (
    <Screen keyboard>
      <WalletTxForm tx={tx} onSaved={done} />
      <View style={styles.section}>
        <Button title={t('common.delete')} icon="trash-outline" variant="dangerGhost" onPress={() => void onDelete()} loading={busy} fullWidth />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  amount: { marginTop: spacing.md },
  section: { marginTop: spacing.lg },
});
