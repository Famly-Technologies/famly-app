import { zodResolver } from '@hookform/resolvers/zod';
import { useController, useForm } from 'react-hook-form';
import { StyleSheet, View } from 'react-native';

import { CategoryPicker, MemberPicker } from '@/components/app/Pickers';
import { FormMoneyField, FormTextField } from '@/components/form/FormFields';
import { Button } from '@/components/ui';
import { SHOPPING_CATEGORIES } from '@/constants/categories';
import { useAction } from '@/hooks/useAction';
import { parseMoneyToSen, senToInput } from '@/lib/money';
import { shoppingItemSchema, type ShoppingItemValues } from '@/lib/validation';
import { useCurrentFamily } from '@/providers/FamilyProvider';
import { useI18n } from '@/providers/I18nProvider';
import { createItem, deleteItem, updateItem } from '@/services/shopping';
import { spacing } from '@/theme/tokens';
import type { ShoppingItemRow } from '@/types/database';

export function ItemForm({ listId, item, onDone }: { listId: string; item: ShoppingItemRow | null; onDone: () => void }) {
  const { t } = useI18n();
  const { familyId, members, userId } = useCurrentFamily();
  const { busy, run } = useAction();
  const { control, handleSubmit } = useForm<ShoppingItemValues>({
    resolver: zodResolver(shoppingItemSchema),
    defaultValues: {
      name: item?.name ?? '',
      quantity: String(item?.quantity ?? 1),
      unit: item?.unit ?? '',
      estimatedPrice: item?.estimated_price_sen != null ? senToInput(item.estimated_price_sen) : '',
      category: item?.category ?? 'other',
      assignedTo: item?.assigned_to ?? null,
      notes: item?.notes ?? '',
    },
  });
  const category = useController({ control, name: 'category' });
  const assigned = useController({ control, name: 'assignedTo' });

  const submit = handleSubmit((v) =>
    run(async () => {
      const payload = {
        name: v.name.trim(),
        quantity: Number(v.quantity),
        unit: v.unit.trim() || null,
        estimated_price_sen: v.estimatedPrice.trim() ? parseMoneyToSen(v.estimatedPrice) : null,
        category: v.category,
        assigned_to: v.assignedTo,
        notes: v.notes.trim() || null,
      };
      if (item) await updateItem(item.id, payload);
      else await createItem({ family_id: familyId, list_id: listId, ...payload });
      onDone();
    }),
  );

  const remove = () =>
    run(async () => {
      if (!item) return;
      await deleteItem(item.id);
      onDone();
    });

  return (
    <View style={styles.form}>
      <FormTextField control={control} name="name" label={t('shopping.itemName')} placeholder={t('shopping.itemNamePlaceholder')} maxLength={80} />
      <View style={styles.row}>
        <View style={styles.flex}>
          <FormTextField control={control} name="quantity" label={t('shopping.quantity')} keyboardType="number-pad" maxLength={4} />
        </View>
        <View style={styles.flex}>
          <FormTextField control={control} name="unit" label={t('shopping.unit')} placeholder={t('shopping.unitPlaceholder')} optional maxLength={16} />
        </View>
      </View>
      <FormMoneyField control={control} name="estimatedPrice" label={t('shopping.estPrice')} optional />
      <CategoryPicker label={t('common.category')} categories={SHOPPING_CATEGORIES} value={category.field.value} onChange={category.field.onChange} />
      <MemberPicker label={t('shopping.assignedBuyer')} members={members} value={assigned.field.value} onChange={assigned.field.onChange} allowNone currentUserId={userId} />
      <FormTextField control={control} name="notes" label={t('common.notes')} placeholder={t('common.notesPlaceholder')} optional maxLength={500} />
      <Button title={item ? t('common.saveChanges') : t('shopping.addItem')} onPress={() => void submit()} loading={busy} fullWidth />
      {item ? <Button title={t('common.delete')} variant="dangerGhost" icon="trash-outline" onPress={() => void remove()} fullWidth /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: spacing.md },
  row: { flexDirection: 'row', gap: spacing.md },
  flex: { flex: 1 },
});
