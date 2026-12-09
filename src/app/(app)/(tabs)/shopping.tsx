import Ionicons from '@expo/vector-icons/Ionicons';
import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Tip } from '@/components/app/Tip';
import { TabHeader } from '@/components/app/TabHeader';
import { ItemForm } from '@/components/shopping/ItemForm';
import {
  Card,
  ChipGroup,
  EmptyState,
  ErrorState,
  Fab,
  IconButton,
  Screen,
  SectionHeader,
  Sheet,
  SkeletonList,
  Text,
  TextField,
} from '@/components/ui';
import { useInvalidate, useShoppingLists } from '@/hooks/queries';
import { useAction } from '@/hooks/useAction';
import { confirmAction } from '@/lib/confirm';
import { formatSen, multiplySen } from '@/lib/money';
import { qk } from '@/lib/query';
import { useCurrentFamily } from '@/providers/FamilyProvider';
import { useI18n } from '@/providers/I18nProvider';
import { useAppTheme } from '@/providers/ThemeProvider';
import { createItem, deletePurchased, listItems, updateItem } from '@/services/shopping';
import { radius, spacing } from '@/theme/tokens';
import type { ShoppingItemRow } from '@/types/database';

type Editor = { mode: 'new' } | { mode: 'edit'; item: ShoppingItemRow };

export default function ShoppingTab() {
  const { t } = useI18n();
  const { familyId } = useCurrentFamily();
  const { add } = useLocalSearchParams<{ add?: string }>();
  const lists = useShoppingLists();
  const invalidate = useInvalidate();
  const { busy, run } = useAction();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [quick, setQuick] = useState('');

  const active = (lists.data ?? []).filter((l) => !l.archived_at);
  const current = active.find((l) => l.id === selectedId) ?? active[0] ?? null;
  const items = useQuery({
    queryKey: qk.shoppingItems(familyId, current?.id ?? ''),
    enabled: !!current,
    queryFn: () => listItems(current?.id ?? ''),
  });

  // The Home quick action opens the add sheet via ?add=1.
  const editorState: Editor | null = editor ?? (add === '1' && current ? { mode: 'new' } : null);
  const closeEditor = () => {
    setEditor(null);
    if (add) router.setParams({ add: undefined });
  };

  const all = items.data ?? [];
  const toBuy = all.filter((i) => !i.is_purchased);
  const purchased = all.filter((i) => i.is_purchased);
  const estimate = (list: ShoppingItemRow[]) => list.reduce((acc, i) => acc + (i.estimated_price_sen ? multiplySen(i.estimated_price_sen, i.quantity) : 0), 0);
  const refresh = () => invalidate('shopping', 'activity');

  const toggle = (item: ShoppingItemRow) =>
    run(async () => {
      await updateItem(item.id, { is_purchased: !item.is_purchased });
      await refresh();
    });

  const quickAdd = () => {
    const name = quick.trim();
    if (!name || !current) return;
    void run(async () => {
      await createItem({ family_id: familyId, list_id: current.id, name: name.slice(0, 80), quantity: 1 });
      setQuick('');
      await refresh();
    });
  };

  const clearPurchased = async () => {
    if (!current) return;
    const ok = await confirmAction({
      title: t('shopping.clearPurchased'),
      message: t('shopping.clearPurchasedConfirm'),
      confirmLabel: t('common.remove'),
      cancelLabel: t('common.cancel'),
      destructive: true,
    });
    if (!ok) return;
    await run(async () => {
      await deletePurchased(current.id);
      await refresh();
    });
  };

  return (
    <View style={styles.flex}>
      <Screen safeTop keyboard refreshing={lists.isRefetching || items.isRefetching} onRefresh={() => void Promise.all([lists.refetch(), items.refetch()])}>
        <TabHeader
          title={t('shopping.title')}
          right={<IconButton icon="list-outline" accessibilityLabel={t('shopping.manageLists')} onPress={() => router.push('/shopping/lists')} filled />}
        />
        <Tip id="shopping.items" />
        {lists.isPending ? (
          <SkeletonList />
        ) : lists.isError ? (
          <ErrorState error={lists.error} onRetry={() => void lists.refetch()} />
        ) : !current ? (
          <EmptyState
            icon="cart-outline"
            title={t('shopping.noListsTitle')}
            message={t('shopping.noListsBody')}
            actionLabel={t('shopping.newList')}
            onAction={() => router.push('/shopping/lists')}
          />
        ) : (
          <>
            {active.length > 1 ? (
              <ChipGroup scroll value={current.id} onChange={setSelectedId} options={active.map((l) => ({ value: l.id, label: l.name }))} />
            ) : (
              <Text variant="heading">{current.name}</Text>
            )}

            <Card tone="soft" style={styles.totals}>
              <View style={styles.flex}>
                <Text variant="caption" tone="muted">
                  {t('shopping.remainingTotal')}
                </Text>
                <Text variant="heading">{formatSen(estimate(toBuy))}</Text>
              </View>
              <View style={styles.flex}>
                <Text variant="caption" tone="muted">
                  {t('shopping.estimatedTotal')}
                </Text>
                <Text variant="heading">{formatSen(estimate(all))}</Text>
              </View>
              <Text variant="label" tone="primary">
                {t('shopping.itemsCount', { done: purchased.length, count: all.length })}
              </Text>
            </Card>

            <View style={styles.quick}>
              <View style={styles.flex}>
                <TextField
                  value={quick}
                  onChangeText={setQuick}
                  placeholder={t('shopping.quickAddPlaceholder')}
                  accessibilityLabel={t('shopping.addItem')}
                  returnKeyType="done"
                  onSubmitEditing={quickAdd}
                  maxLength={80}
                />
              </View>
              <IconButton icon="add" tone="primary" filled accessibilityLabel={t('shopping.addItem')} onPress={quickAdd} />
            </View>

            {items.isPending ? (
              <SkeletonList rows={3} />
            ) : items.isError ? (
              <ErrorState error={items.error} onRetry={() => void items.refetch()} />
            ) : all.length === 0 ? (
              <EmptyState icon="basket-outline" title={t('shopping.emptyListTitle')} message={t('shopping.emptyListBody')} compact />
            ) : (
              <>
                <SectionHeader title={`${t('shopping.toBuy')} (${toBuy.length})`} />
                <View style={styles.list}>
                  {toBuy.map((i) => (
                    <ItemRow key={i.id} item={i} disabled={busy} onToggle={() => void toggle(i)} onPress={() => setEditor({ mode: 'edit', item: i })} />
                  ))}
                </View>
                {purchased.length > 0 ? (
                  <>
                    <SectionHeader title={`${t('shopping.purchased')} (${purchased.length})`} actionLabel={t('shopping.clearPurchased')} onAction={() => void clearPurchased()} />
                    <View style={styles.list}>
                      {purchased.map((i) => (
                        <ItemRow key={i.id} item={i} disabled={busy} onToggle={() => void toggle(i)} onPress={() => setEditor({ mode: 'edit', item: i })} />
                      ))}
                    </View>
                  </>
                ) : null}
              </>
            )}
          </>
        )}
        <View style={styles.fabSpace} />
      </Screen>
      {current ? <Fab accessibilityLabel={t('shopping.addItem')} onPress={() => setEditor({ mode: 'new' })} /> : null}
      <Sheet visible={editorState !== null && !!current} onClose={closeEditor} title={editorState?.mode === 'edit' ? t('shopping.editItem') : t('shopping.addItem')}>
        {editorState && current ? (
          <ItemForm
            key={editorState.mode === 'edit' ? editorState.item.id : 'new'}
            listId={current.id}
            item={editorState.mode === 'edit' ? editorState.item : null}
            onDone={() => {
              closeEditor();
              void refresh();
            }}
          />
        ) : null}
      </Sheet>
    </View>
  );
}

function ItemRow({ item, onToggle, onPress, disabled }: { item: ShoppingItemRow; onToggle: () => void; onPress: () => void; disabled: boolean }) {
  const { t } = useI18n();
  const { colors } = useAppTheme();
  const { memberName } = useCurrentFamily();
  const qty = `${item.quantity}${item.unit ? ` ${item.unit}` : ''}`;
  return (
    <View style={[styles.item, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <Pressable
        onPress={onToggle}
        disabled={disabled}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: item.is_purchased, disabled }}
        accessibilityLabel={item.name}
        hitSlop={8}
        style={styles.check}>
        <Ionicons name={item.is_purchased ? 'checkmark-circle' : 'ellipse-outline'} size={26} color={item.is_purchased ? colors.success : colors.textSubtle} />
      </Pressable>
      <Pressable style={styles.itemBody} onPress={onPress} accessibilityRole="button" accessibilityHint={t('shopping.editItem')}>
        <Text variant="bodyStrong" tone={item.is_purchased ? 'subtle' : 'default'} style={item.is_purchased ? styles.strike : undefined} numberOfLines={1}>
          {item.name}
        </Text>
        <Text variant="caption" tone="muted" numberOfLines={1}>
          {[
            qty,
            item.estimated_price_sen ? formatSen(multiplySen(item.estimated_price_sen, item.quantity)) : null,
            item.is_purchased && item.purchased_by
              ? t('shopping.boughtBy', { name: memberName(item.purchased_by) })
              : item.assigned_to
                ? memberName(item.assigned_to)
                : null,
          ]
            .filter(Boolean)
            .join(' · ')}
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  totals: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginTop: spacing.md },
  quick: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.md },
  list: { gap: spacing.sm },
  item: { flexDirection: 'row', alignItems: 'center', borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, minHeight: 56 },
  check: { paddingHorizontal: spacing.md, minHeight: 44, justifyContent: 'center' },
  itemBody: { flex: 1, paddingVertical: spacing.md, paddingRight: spacing.md },
  strike: { textDecorationLine: 'line-through' },
  fabSpace: { height: 80 },
});
