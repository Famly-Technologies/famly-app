import type { ComponentProps } from 'react';
import type Ionicons from '@expo/vector-icons/Ionicons';

export type IconName = ComponentProps<typeof Ionicons>['name'];

export interface CategoryDef {
  key: string;
  icon: IconName;
  color: string;
}

const c = (key: string, icon: IconName, color: string): CategoryDef => ({ key, icon, color });

/** Shared spending categories (split expenses + wallet expenses). */
export const EXPENSE_CATEGORIES: readonly CategoryDef[] = [
  c('groceries', 'basket', '#17A673'),
  c('food', 'restaurant', '#F08C2E'),
  c('transport', 'car', '#2E9BD6'),
  c('utilities', 'flash', '#C79A00'),
  c('bills', 'receipt', '#5458D6'),
  c('household', 'home', '#8B5CF6'),
  c('education', 'school', '#14B8A6'),
  c('health', 'medkit', '#EF4444'),
  c('entertainment', 'film', '#D6457A'),
  c('shopping', 'bag-handle', '#E0679F'),
  c('travel', 'airplane', '#0EA5E9'),
  c('children', 'happy', '#F59E0B'),
  c('gifts', 'gift', '#DB2777'),
  c('other', 'ellipsis-horizontal-circle', '#64748B'),
];

export const INCOME_CATEGORIES: readonly CategoryDef[] = [
  c('salary', 'briefcase', '#17A673'),
  c('business', 'storefront', '#2E9BD6'),
  c('allowance', 'wallet', '#8B5CF6'),
  c('investment', 'trending-up', '#14B8A6'),
  c('gift_income', 'gift', '#DB2777'),
  c('other_income', 'add-circle', '#64748B'),
];

export const BILL_CATEGORIES: readonly CategoryDef[] = [
  c('electricity', 'flash', '#C79A00'),
  c('water', 'water', '#2E9BD6'),
  c('internet', 'wifi', '#5458D6'),
  c('phone', 'phone-portrait', '#8B5CF6'),
  c('rent', 'home', '#F08C2E'),
  c('subscription', 'play-circle', '#D6457A'),
  c('insurance', 'shield-checkmark', '#14B8A6'),
  c('loan', 'card', '#EF4444'),
  c('education', 'school', '#17A673'),
  c('other', 'ellipsis-horizontal-circle', '#64748B'),
];

export const SHOPPING_CATEGORIES: readonly CategoryDef[] = [
  c('produce', 'nutrition', '#17A673'),
  c('dairy', 'cafe', '#2E9BD6'),
  c('meat', 'fish', '#EF4444'),
  c('bakery', 'pizza', '#F08C2E'),
  c('pantry', 'file-tray-stacked', '#C79A00'),
  c('drinks', 'beer', '#8B5CF6'),
  c('household', 'home', '#5458D6'),
  c('personal', 'sparkles', '#D6457A'),
  c('baby', 'happy', '#F59E0B'),
  c('other', 'ellipsis-horizontal-circle', '#64748B'),
];

/** Malaysian bill presets for quick creation. */
export const BILL_PRESETS: readonly { name: string; provider: string; category: string }[] = [
  { name: 'Electricity', provider: 'TNB', category: 'electricity' },
  { name: 'Water', provider: 'Air Selangor', category: 'water' },
  { name: 'Internet', provider: 'Unifi', category: 'internet' },
  { name: 'Mobile', provider: 'Maxis', category: 'phone' },
  { name: 'Rent', provider: '', category: 'rent' },
  { name: 'Streaming', provider: 'Netflix', category: 'subscription' },
];

const ALL = [...EXPENSE_CATEGORIES, ...INCOME_CATEGORIES, ...BILL_CATEGORIES, ...SHOPPING_CATEGORIES];

export function categoryDef(key: string): CategoryDef {
  return ALL.find((x) => x.key === key) ?? c(key, 'pricetag', '#64748B');
}
