import { AppError, unwrap, unwrapOne } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import type { Database, ShoppingItemRow, ShoppingListRow } from '@/types/database';

type ItemInsert = Database['public']['Tables']['shopping_items']['Insert'];
type ItemUpdate = Database['public']['Tables']['shopping_items']['Update'];

export async function listLists(familyId: string): Promise<ShoppingListRow[]> {
  return unwrap(await supabase.from('shopping_lists').select('*').eq('family_id', familyId).order('created_at', { ascending: true }));
}

export async function createList(familyId: string, name: string): Promise<ShoppingListRow> {
  return unwrapOne(await supabase.from('shopping_lists').insert({ family_id: familyId, name: name.trim() }).select('*').single());
}

export async function updateList(id: string, patch: Database['public']['Tables']['shopping_lists']['Update']): Promise<void> {
  const rows = unwrap(await supabase.from('shopping_lists').update(patch).eq('id', id).select('id'));
  if (rows.length === 0) throw new AppError('FORBIDDEN');
}

export async function deleteList(id: string): Promise<void> {
  const rows = unwrap(await supabase.from('shopping_lists').delete().eq('id', id).select('id'));
  if (rows.length === 0) throw new AppError('FORBIDDEN');
}

export async function listItems(listId: string): Promise<ShoppingItemRow[]> {
  return unwrap(
    await supabase.from('shopping_items').select('*').eq('list_id', listId).order('is_purchased').order('created_at', { ascending: true }),
  );
}

/** Items of all active lists — used for the dashboard summary. */
export async function listActiveItems(familyId: string, listIds: string[]): Promise<ShoppingItemRow[]> {
  if (listIds.length === 0) return [];
  return unwrap(await supabase.from('shopping_items').select('*').eq('family_id', familyId).in('list_id', listIds));
}

export async function createItem(input: ItemInsert): Promise<ShoppingItemRow> {
  return unwrapOne(await supabase.from('shopping_items').insert(input).select('*').single());
}

export async function updateItem(id: string, patch: ItemUpdate): Promise<void> {
  const rows = unwrap(await supabase.from('shopping_items').update(patch).eq('id', id).select('id'));
  if (rows.length === 0) throw new AppError('NOT_FOUND');
}

export async function deleteItem(id: string): Promise<void> {
  unwrap(await supabase.from('shopping_items').delete().eq('id', id));
}

export async function deletePurchased(listId: string): Promise<void> {
  unwrap(await supabase.from('shopping_items').delete().eq('list_id', listId).eq('is_purchased', true));
}
