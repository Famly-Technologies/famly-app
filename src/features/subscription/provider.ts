import { Platform } from 'react-native';

import { env } from '@/lib/env';
import { AppError, unwrap } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import type { BillingPeriod } from '@/types/database';

/**
 * Billing provider abstraction.
 *
 * IMPORTANT: no provider ever grants Plus on the client. A purchase only
 * starts the store flow; entitlements change when the server records the
 * subscription (RevenueCat webhook -> supabase/functions/revenuecat-webhook)
 * and the app re-reads `get_family_entitlements`.
 *
 * - `unavailable` (default): store billing is not wired into this build yet.
 *   See docs/SUBSCRIPTIONS.md for adding react-native-purchases (RevenueCat).
 * - `mock`: development only. Requires a __DEV__ build, the
 *   EXPO_PUBLIC_ENABLE_MOCK_BILLING flag AND app_config.allow_mock_billing on
 *   the server, which refuses otherwise. Never enable it in production.
 */
export interface BillingProvider {
  readonly id: 'unavailable' | 'mock';
  readonly canPurchase: boolean;
  purchase(familyId: string, period: BillingPeriod): Promise<void>;
  restore(familyId: string): Promise<void>;
  /** Cancel is only meaningful for the mock; real stores manage cancellation. */
  cancel?(familyId: string): Promise<void>;
}

const unavailableProvider: BillingProvider = {
  id: 'unavailable',
  canPurchase: false,
  async purchase() {
    throw new AppError('BILLING_UNAVAILABLE');
  },
  async restore() {
    throw new AppError('BILLING_UNAVAILABLE');
  },
};

const mockProvider: BillingProvider = {
  id: 'mock',
  canPurchase: true,
  async purchase(familyId, period) {
    unwrap(await supabase.rpc('dev_set_mock_subscription', { p_family_id: familyId, p_period: period }));
  },
  async restore() {
    // Nothing to restore for test subscriptions: state lives on the server.
  },
  async cancel(familyId) {
    unwrap(await supabase.rpc('dev_set_mock_subscription', { p_family_id: familyId, p_period: null }));
  },
};

export function getBillingProvider(): BillingProvider {
  return env.enableMockBilling ? mockProvider : unavailableProvider;
}

/** Store page where users manage or cancel auto-renewing subscriptions. */
export function manageSubscriptionsUrl(): string | null {
  if (Platform.OS === 'ios') return 'https://apps.apple.com/account/subscriptions';
  if (Platform.OS === 'android') return 'https://play.google.com/store/account/subscriptions';
  return null;
}
