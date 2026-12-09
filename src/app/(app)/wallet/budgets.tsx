import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useController, useForm } from 'react-hook-form';
import { StyleSheet, View } from 'react-native';

import { PlusHint } from '@/components/app/Plus';
import { CategoryIcon } from '@/components/app/ItemCards';
import { CategoryPicker } from '@/components/app/Pickers';
import { FormMoneyField } from '@/components/form/FormFields';
import { WalletRestricted } from '@/components/wallet/WalletRestricted';
import { Button, Card, ChipGroup, EmptyState, ErrorState, IconButton, ProgressBar, Screen, Sheet, SkeletonList, Text } from '@/components/ui';
import { EXPENSE_CATEGORIES } from '@/constants/categories';
import { canAddMore } from '@/features/subscription/entitlements';
import { budgetProgress } from '@/features/wallet/budget';
import { useBudgets, useInvalidate, useWalletBreakdown } from '@/hooks/queries';
import { useAction } from '@/hooks/useAction';
import { confirmAction } from '@/lib/confirm';
import { startOfMonth, todayKL } from '@/lib/dates';
import { formatSen, parseMoneyToSen, senToInput } from '@/lib/money';
import { budgetSchema, type BudgetValues } from '@/lib/validation';
import { useCurrentFamily } from '@/providers/FamilyProvider';
import { useI18n } from '@/providers/I18nProvider';
import { deleteBudget, upsertBudget } from '@/services/wallet';
import { spacing } from '@/theme/tokens';
import type { BudgetRow } from '@/types/database';

type Editor = { mode: 'new' } | { mode: 'edit'; budget: BudgetRow };

export default function BudgetsScreen() {
  const { canSeeFinance } = useCurrentFamily();
  if (!canSeeFinance) return <WalletRestricted />;
  return <BudgetsContent />;
}

function BudgetsContent() {
  const { t, tDynamic } = useI18n();
  const { familyId, isAdmin, entitlements } = useCurrentFamily();
  const budgets = useBudgets();
  const breakdown = useWalletBreakdown(startOfMonth(todayKL()));
  const invalidate = useInvalidate();
  const { run } = useAction();
  const [editor, setEditor] = useState<Editor | null>(null);

  const list = budgets.data ?? [];
  const spentBy = new Map((breakdown.data ?? []).filter((b) => b.type === 'EXPENSE').map((b) => [b.category, b.total_sen]));
  const canCreate = isAdmin && canAddMore(entitlements, 'budgets', list.length);
  const used = new Set(list.map((b) => b.category));

  const remove = async (b: BudgetRow) => {
    const ok = await confirmAction({
      title: t('common.delete'),
      message: t('wallet.deleteBudgetConfirm'),
      confirmLabel: t('common.delete'),
      cancelLabel: t('common.cancel'),
      destructive: true,
    });
    if (!ok) return;
    await run(async () => {
      await deleteBudget(b.id);
      await invalidate('budgets');
    });
  };

  return (
    <View style={styles.flex}>
      <Screen refreshing={budgets.isRefetching} onRefresh={() => void Promise.all([budgets.refetch(), breakdown.refetch()])}>
        {isAdmin ? (
          <>
            <Button title={t('wallet.addBudget')} icon="add" onPress={() => setEditor({ mode: 'new' })} disabled={!canCreate} fullWidth />
            {entitlements.plan === 'FREE' ? (
              <View style={styles.hint}>
                <PlusHint text={t('subscription.hintBudgets', { count: list.length, max: entitlements.max_budgets })} />
              </View>
            ) : (
              <Text variant="caption" tone="muted" style={styles.hint}>
                {t('wallet.budgetLimitHint', { max: entitlements.max_budgets })}
              </Text>
            )}
          </>
        ) : (
          <Text tone="muted">{t('wallet.adminsManageBudgets')}</Text>
        )}

        {budgets.isPending ? (
          <SkeletonList rows={3} />
        ) : budgets.isError ? (
          <ErrorState error={budgets.error} onRetry={() => void budgets.refetch()} />
        ) : list.length === 0 ? (
          <EmptyState icon="speedometer-outline" title={t('wallet.budgets')} message={t('wallet.noBudgets')} compact />
        ) : (
          <View style={styles.list}>
            {list.map((b) => {
              const p = budgetProgress(b.monthly_limit_sen, spentBy.get(b.category) ?? 0, b.alert_threshold_pct);
              const tone = p.state === 'over' ? 'danger' : p.state === 'warning' ? 'warning' : 'primary';
              return (
                <Card key={b.id}>
                  <View style={styles.row}>
                    <CategoryIcon category={b.category} size={40} />
                    <View style={styles.flex}>
                      <Text variant="bodyStrong">{tDynamic(`categories.${b.category}`, b.category)}</Text>
                      <Text variant="caption" tone="muted">
                        {t('wallet.spentOf', { spent: formatSen(p.spentSen), limit: formatSen(p.limitSen) })}
                      </Text>
                    </View>
                    {isAdmin ? (
                      <>
                        <IconButton icon="create-outline" accessibilityLabel={t('wallet.editBudget')} onPress={() => setEditor({ mode: 'edit', budget: b })} />
                        <IconButton icon="trash-outline" tone="danger" accessibilityLabel={t('common.delete')} onPress={() => void remove(b)} />
                      </>
                    ) : null}
                  </View>
                  <View style={styles.progress}>
                    <ProgressBar value={p.fill} tone={tone} />
                    <Text variant="caption" tone={p.state === 'over' ? 'danger' : p.state === 'warning' ? 'warning' : 'muted'}>
                      {p.state === 'over'
                        ? t('wallet.over', { amount: formatSen(-p.remainingSen) })
                        : `${t('wallet.left', { amount: formatSen(p.remainingSen) })}${p.state === 'warning' ? ` · ${t('wallet.nearLimit')}` : ''}`}
                    </Text>
                  </View>
                </Card>
              );
            })}
          </View>
        )}
      </Screen>
      <Sheet visible={editor !== null} onClose={() => setEditor(null)} title={editor?.mode === 'edit' ? t('wallet.editBudget') : t('wallet.addBudget')}>
        {editor ? (
          <BudgetForm
            key={editor.mode === 'edit' ? editor.budget.id : 'new'}
            budget={editor.mode === 'edit' ? editor.budget : null}
            available={EXPENSE_CATEGORIES.filter((c) => !used.has(c.key) || (editor.mode === 'edit' && editor.budget.category === c.key))}
            onSubmit={(v) =>
              run(async () => {
                const limitSen = parseMoneyToSen(v.limit);
                if (limitSen === null) return;
                await upsertBudget({
                  familyId,
                  id: editor.mode === 'edit' ? editor.budget.id : null,
                  category: v.category,
                  limitSen,
                  alertThresholdPct: v.alertThresholdPct,
                });
                await invalidate('budgets');
                setEditor(null);
              })
            }
          />
        ) : null}
      </Sheet>
    </View>
  );
}

const THRESHOLDS = [50, 70, 80, 90, 100] as const;

function BudgetForm({
  budget,
  available,
  onSubmit,
}: {
  budget: BudgetRow | null;
  available: typeof EXPENSE_CATEGORIES;
  onSubmit: (v: BudgetValues) => Promise<unknown>;
}) {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const { control, handleSubmit } = useForm<BudgetValues>({
    resolver: zodResolver(budgetSchema),
    defaultValues: {
      category: budget?.category ?? available[0]?.key ?? 'other',
      limit: budget ? senToInput(budget.monthly_limit_sen) : '',
      alertThresholdPct: budget?.alert_threshold_pct ?? 80,
    },
  });
  const category = useController({ control, name: 'category' });
  const threshold = useController({ control, name: 'alertThresholdPct' });
  const submit = handleSubmit(async (v) => {
    setBusy(true);
    await onSubmit(v);
    setBusy(false);
  });
  return (
    <View style={styles.form}>
      {budget ? null : <CategoryPicker label={t('common.category')} categories={available} value={category.field.value} onChange={category.field.onChange} />}
      <FormMoneyField control={control} name="limit" label={t('wallet.monthlyLimit')} />
      <ChipGroup
        value={String(threshold.field.value)}
        onChange={(v) => threshold.field.onChange(Number(v))}
        options={THRESHOLDS.map((p) => ({ value: String(p), label: t('wallet.alertAt', { pct: p }) }))}
      />
      <Button title={t('common.save')} onPress={() => void submit()} loading={busy} fullWidth />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  hint: { marginTop: spacing.sm, marginBottom: spacing.md },
  list: { gap: spacing.md, marginTop: spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  progress: { gap: spacing.xs, marginTop: spacing.md },
  form: { gap: spacing.md },
});
