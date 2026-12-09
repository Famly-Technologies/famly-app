import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { StyleSheet, View } from 'react-native';

import { PlusHint } from '@/components/app/Plus';
import { FormTextField } from '@/components/form/FormFields';
import { Badge, Button, Card, EmptyState, ErrorState, IconButton, Screen, SectionHeader, Sheet, SkeletonList, Text } from '@/components/ui';
import { canAddMore } from '@/features/subscription/entitlements';
import { useInvalidate, useShoppingLists } from '@/hooks/queries';
import { useAction } from '@/hooks/useAction';
import { confirmAction } from '@/lib/confirm';
import { shoppingListSchema, type ShoppingListValues } from '@/lib/validation';
import { useCurrentFamily } from '@/providers/FamilyProvider';
import { useI18n } from '@/providers/I18nProvider';
import { createList, deleteList, updateList } from '@/services/shopping';
import { spacing } from '@/theme/tokens';
import type { ShoppingListRow } from '@/types/database';

type Editor = { mode: 'new' } | { mode: 'rename'; list: ShoppingListRow };

export default function ShoppingListsScreen() {
  const { t, formatRelativeTime } = useI18n();
  const { familyId, entitlements } = useCurrentFamily();
  const lists = useShoppingLists();
  const invalidate = useInvalidate();
  const { run } = useAction();
  const [editor, setEditor] = useState<Editor | null>(null);

  const active = (lists.data ?? []).filter((l) => !l.archived_at);
  const archived = (lists.data ?? []).filter((l) => l.archived_at).sort((a, b) => (b.archived_at ?? '').localeCompare(a.archived_at ?? ''));
  const canCreate = canAddMore(entitlements, 'shoppingLists', active.length);
  const refresh = () => invalidate('shopping', 'activity');

  const archive = async (list: ShoppingListRow) => {
    const ok = await confirmAction({ title: t('shopping.archive'), message: t('shopping.archiveConfirm'), confirmLabel: t('common.confirm'), cancelLabel: t('common.cancel') });
    if (!ok) return;
    await run(async () => {
      await updateList(list.id, { archived_at: new Date().toISOString() });
      await refresh();
    });
  };

  const restore = (list: ShoppingListRow) =>
    run(async () => {
      await updateList(list.id, { archived_at: null });
      await refresh();
    });

  const remove = async (list: ShoppingListRow) => {
    const ok = await confirmAction({
      title: t('common.delete'),
      message: t('shopping.deleteListConfirm'),
      confirmLabel: t('common.delete'),
      cancelLabel: t('common.cancel'),
      destructive: true,
    });
    if (!ok) return;
    await run(async () => {
      await deleteList(list.id);
      await refresh();
    });
  };

  return (
    <View style={styles.flex}>
      <Screen refreshing={lists.isRefetching} onRefresh={() => void lists.refetch()}>
        <Button
          title={t('shopping.newList')}
          icon="add"
          onPress={() => setEditor({ mode: 'new' })}
          disabled={!canCreate}
          fullWidth
        />
        <View style={styles.gate}>
          <PlusHint
            text={
              canCreate
                ? t('subscription.hintLists', { count: active.length, max: entitlements.max_active_shopping_lists })
                : t('shopping.upgradeForMoreLists')
            }
          />
        </View>

        {lists.isPending ? (
          <SkeletonList rows={3} />
        ) : lists.isError ? (
          <ErrorState error={lists.error} onRetry={() => void lists.refetch()} />
        ) : (lists.data ?? []).length === 0 ? (
          <EmptyState icon="list-outline" title={t('shopping.noListsTitle')} message={t('shopping.noListsBody')} compact />
        ) : (
          <>
            <SectionHeader title={t('shopping.lists')} />
            <View style={styles.list}>
              {active.map((l) => (
                <Card key={l.id}>
                  <View style={styles.row}>
                    <Text variant="bodyStrong" style={styles.flex} numberOfLines={1}>
                      {l.name}
                    </Text>
                    <IconButton icon="create-outline" accessibilityLabel={t('shopping.renameList')} onPress={() => setEditor({ mode: 'rename', list: l })} />
                    <IconButton icon="archive-outline" accessibilityLabel={t('shopping.archive')} onPress={() => void archive(l)} />
                    <IconButton icon="trash-outline" tone="danger" accessibilityLabel={t('common.delete')} onPress={() => void remove(l)} />
                  </View>
                </Card>
              ))}
            </View>
            {archived.length > 0 ? (
              <>
                <SectionHeader title={t('shopping.history')} />
                <View style={styles.list}>
                  {archived.map((l) => (
                    <Card key={l.id} tone="outline">
                      <View style={styles.row}>
                        <View style={styles.flex}>
                          <Text variant="bodyStrong" numberOfLines={1}>
                            {l.name}
                          </Text>
                          <Text variant="caption" tone="muted">
                            {t('shopping.archived')} · {formatRelativeTime(l.archived_at ?? l.updated_at)}
                          </Text>
                        </View>
                        {canCreate ? (
                          <Button title={t('shopping.restore')} size="sm" variant="ghost" onPress={() => void restore(l)} />
                        ) : (
                          <Badge label={t('common.plusOnly')} tone="plus" />
                        )}
                        <IconButton icon="trash-outline" tone="danger" accessibilityLabel={t('common.delete')} onPress={() => void remove(l)} />
                      </View>
                    </Card>
                  ))}
                </View>
              </>
            ) : null}
          </>
        )}
      </Screen>
      <Sheet visible={editor !== null} onClose={() => setEditor(null)} title={editor?.mode === 'rename' ? t('shopping.renameList') : t('shopping.newList')}>
        {editor ? (
          <ListForm
            key={editor.mode === 'rename' ? editor.list.id : 'new'}
            initial={editor.mode === 'rename' ? editor.list.name : ''}
            onSubmit={(name) =>
              run(async () => {
                if (editor.mode === 'rename') await updateList(editor.list.id, { name: name.trim() });
                else await createList(familyId, name);
                await refresh();
                setEditor(null);
              })
            }
          />
        ) : null}
      </Sheet>
    </View>
  );
}

function ListForm({ initial, onSubmit }: { initial: string; onSubmit: (name: string) => Promise<unknown> }) {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const { control, handleSubmit } = useForm<ShoppingListValues>({ resolver: zodResolver(shoppingListSchema), defaultValues: { name: initial } });
  const submit = handleSubmit(async (v) => {
    setBusy(true);
    await onSubmit(v.name);
    setBusy(false);
  });
  return (
    <View style={styles.form}>
      <FormTextField control={control} name="name" label={t('shopping.listName')} placeholder={t('shopping.listNamePlaceholder')} maxLength={60} autoFocus />
      <Button title={t('common.save')} onPress={() => void submit()} loading={busy} fullWidth />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  gate: { marginTop: spacing.md, gap: spacing.sm },
  list: { gap: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  form: { gap: spacing.md },
});
