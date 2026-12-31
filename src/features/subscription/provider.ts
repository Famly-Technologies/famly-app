import { isRunningInExpoGo } from 'expo';
import { Platform } from 'react-native';

import { env } from '@/lib/env';
import { AppError, toAppError, unwrap } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import type { BillingPeriod } from '@/types/database';

import { PLUS_PRICING, type PlanPricesSen } from './entitlements';
import { Purchases, PURCHASES_ERROR_CODE, type PurchasesError, type PurchasesPackage } from './rcNative';
import { webBilling } from './webBilling';

/**
 * Billing provider abstraction.
 *
 * IMPORTANT: no provider ever grants Plus on the client. A purchase only
 * starts the store flow; entitlements change when the server records the
 * subscription (RevenueCat webhook -> supabase/functions/revenuecat-webhook)
 * and the app re-reads `get_family_entitlements`.
 *
 * - `revenuecat`: iOS/Android builds with a RevenueCat key (a Test Store key in
 *   development builds, or the platform key). After the store flow it asks the
 *   server (supabase/functions/revenuecat-sync) to re-read RevenueCat.
 * - `revenuecat` on web: RevenueCat Web Billing (Stripe checkout) when
 *   EXPO_PUBLIC_REVENUECAT_WEB_KEY is set. Same customer (the family) and the
 *   same server sync as the stores. See webBilling.web.ts.
 * - `unavailable` (default): no RevenueCat key for this platform, or Expo Go.
 * - `mock`: development only. Requires a __DEV__ build, the
 *   EXPO_PUBLIC_ENABLE_MOCK_BILLING flag AND app_config.allow_mock_billing on
 *   the server, which refuses otherwise. Never enable it in production.
 *
 * Outcome — completed: the server now records Plus. pending: the store took the payment but
 * the server has not confirmed it yet. cancelled: the user closed the store sheet.
 */
export type PurchaseOutcome = 'completed' | 'pending' | 'cancelled';

export interface BillingProvider {
  readonly id: 'unavailable' | 'mock' | 'revenuecat';
  readonly canPurchase: boolean;
  purchase(familyId: string, period: BillingPeriod): Promise<PurchaseOutcome>;
  restore(familyId: string): Promise<PurchaseOutcome>;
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
    return 'completed';
  },
  async restore() {
    // Nothing to restore for test subscriptions: state lives on the server.
    return 'completed';
  },
  async cancel(familyId) {
    unwrap(await supabase.rpc('dev_set_mock_subscription', { p_family_id: familyId, p_period: null }));
  },
};

function revenueCatApiKey(): string {
  if (Platform.OS !== 'ios' && Platform.OS !== 'android') return '';
  // Expo Go only runs RevenueCat in a mock "preview" mode: real test purchases need a development build.
  if (isRunningInExpoGo()) return '';
  if (env.revenueCatTestStoreKey) return env.revenueCatTestStoreKey;
  return Platform.OS === 'ios' ? env.revenueCatIosKey : env.revenueCatAndroidKey;
}

/** RevenueCat customer = family (Plus is per family; the webhook maps app_user_id to family_id). */
let currentCustomer: string | null = null;

async function identifyFamily(familyId: string): Promise<void> {
  if (currentCustomer === familyId) return;
  if (await Purchases.isConfigured()) {
    await Purchases.logIn(familyId);
  } else {
    Purchases.configure({ apiKey: revenueCatApiKey(), appUserID: familyId });
  }
  currentCustomer = familyId;
}

/** Dev-only diagnostics: HTTP status and the function's error code (no purchase data). */
async function logSyncFailure(error: unknown): Promise<void> {
  // FunctionsHttpError.context is the fetch Response (React Native's fetch, so no instanceof check).
  const context = (error as { context?: { status?: unknown; text?: () => Promise<string> } }).context;
  const status = typeof context?.status === 'number' ? context.status : 'no-status';
  let code = '';
  try {
    const text = context?.text ? await context.text() : '';
    const parsed = JSON.parse(text) as { error?: unknown; code?: unknown };
    code = [parsed.error, parsed.code].filter((v) => v !== undefined && v !== null).join(' ');
  } catch {
    code = error instanceof Error ? error.message : '';
  }
  console.warn('[billing] revenuecat-sync failed', status, code);
}

/** Ask the server to re-read RevenueCat. The client never decides the plan. */
async function syncWithServer(familyId: string): Promise<PurchaseOutcome> {
  const { data, error } = await supabase.functions.invoke<{ plan?: string }>('revenuecat-sync', { body: { familyId } });
  if (error) {
    if (__DEV__) await logSyncFailure(error);
    throw new AppError('BILLING_SYNC_FAILED', error);
  }
  return data?.plan === 'PLUS' ? 'completed' : 'pending';
}

/**
 * Right after a purchase RevenueCat can take a few seconds before its REST API
 * (and the webhook) report the new subscription, so a single sync often still
 * sees Free. Re-ask the server a few times (about 18 s in total) so Plus shows
 * up without a manual refresh. Still only the server decides the plan.
 */
const SYNC_RETRY_DELAYS_MS = [1500, 2500, 4000, 4000, 6000];

async function syncAfterPurchase(familyId: string): Promise<PurchaseOutcome> {
  let outcome = await syncWithServer(familyId);
  for (const delay of SYNC_RETRY_DELAYS_MS) {
    if (outcome === 'completed') break;
    await new Promise((resolve) => setTimeout(resolve, delay));
    outcome = await syncWithServer(familyId);
  }
  return outcome;
}

/** The store package for a period, or a BILLING_UNAVAILABLE error when it is not on sale. */
async function findPackage(period: BillingPeriod): Promise<PurchasesPackage> {
  const offerings = await Purchases.getOfferings();
  // Google Play ids look like "<product>:<base plan>".
  const pkg = offerings.current?.availablePackages.find((p) => p.product.identifier.split(':')[0] === PLUS_PRICING[period].productId);
  if (!pkg) throw new AppError('BILLING_UNAVAILABLE');
  return pkg;
}

function isCancelled(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as Partial<PurchasesError>).code === PURCHASES_ERROR_CODE.PURCHASE_CANCELLED_ERROR;
}

const revenueCatProvider: BillingProvider = {
  id: 'revenuecat',
  canPurchase: true,
  async purchase(familyId, period) {
    try {
      await identifyFamily(familyId);
      await Purchases.purchasePackage(await findPackage(period));
    } catch (error) {
      if (isCancelled(error)) return 'cancelled';
      if (error instanceof AppError) throw error;
      throw new AppError('PURCHASE_FAILED', error);
    }
    return syncAfterPurchase(familyId);
  },
  async restore(familyId) {
    try {
      await identifyFamily(familyId);
      await Purchases.restorePurchases();
    } catch (error) {
      throw toAppError(error).code === 'NETWORK' ? toAppError(error) : new AppError('PURCHASE_FAILED', error);
    }
    return syncWithServer(familyId);
  },
};

/** RevenueCat Web Billing on the web / PWA build. Checkout is Stripe, hosted by RevenueCat. */
const webBillingProvider: BillingProvider = {
  id: 'revenuecat',
  canPurchase: true,
  async purchase(familyId, period) {
    if (!webBilling) throw new AppError('BILLING_UNAVAILABLE');
    let result: 'purchased' | 'cancelled';
    try {
      result = await webBilling.purchase(familyId, PLUS_PRICING[period].productId);
    } catch (error) {
      if (error instanceof AppError) throw error;
      throw toAppError(error).code === 'NETWORK' ? toAppError(error) : new AppError('PURCHASE_FAILED', error);
    }
    if (result === 'cancelled') return 'cancelled';
    return syncAfterPurchase(familyId);
  },
  async restore(familyId) {
    // Web subscriptions live on the RevenueCat customer (the family): nothing to
    // restore on the device, so just ask the server to re-read it.
    return syncWithServer(familyId);
  },
};

/** True when this build uses RevenueCat (iOS/Android with a store key, or web with a Web Billing key). */
export function canSyncSubscription(): boolean {
  return !!revenueCatApiKey() || !!webBilling;
}

/**
 * Re-read the family's subscription from RevenueCat on the server. Used when the
 * app opens or returns to the foreground so renewals, cancellations and expiry
 * show up without webhooks. Needs no store UI and no purchase.
 */
export async function syncSubscription(familyId: string): Promise<void> {
  await syncWithServer(familyId);
}

export interface StorePrices {
  /** Prices exactly as the store shows them, e.g. "RM 12.90". */
  monthly: string;
  yearly: string;
  /** The currency of the customer's store account, e.g. "MYR" or "USD". */
  currency: string;
  /** Amounts in hundredths of that currency, for the yearly comparison. */
  sen: PlanPricesSen;
}

/** True when the App Store / Google Play sets the price, so the app must show the store's own amount. */
export function usesStorePrices(): boolean {
  return !!revenueCatApiKey();
}

/** What the store will charge for each period. Never show a hard-coded price in a store build. */
export async function getStorePrices(familyId: string): Promise<StorePrices> {
  await identifyFamily(familyId);
  const monthly = (await findPackage('MONTHLY')).product;
  const yearly = (await findPackage('YEARLY')).product;
  return {
    monthly: monthly.priceString,
    yearly: yearly.priceString,
    currency: monthly.currencyCode,
    sen: { monthlySen: Math.round(monthly.price * 100), yearlySen: Math.round(yearly.price * 100) },
  };
}

export function getBillingProvider(): BillingProvider {
  if (revenueCatApiKey()) return revenueCatProvider;
  if (webBilling) return webBillingProvider;
  return env.enableMockBilling ? mockProvider : unavailableProvider;
}

/**
 * Page where the user manages or cancels the family's auto-renewing subscription:
 * wherever the family subscribed (RevenueCat reports it), else this platform's store page.
 */
export async function manageSubscriptionsUrl(familyId: string): Promise<string | null> {
  if (Platform.OS === 'ios' || Platform.OS === 'android') {
    const storePage =
      Platform.OS === 'ios' ? 'https://apps.apple.com/account/subscriptions' : 'https://play.google.com/store/account/subscriptions';
    if (!revenueCatApiKey()) return storePage;
    try {
      await identifyFamily(familyId);
      return (await Purchases.getCustomerInfo()).managementURL ?? storePage;
    } catch {
      return storePage; // offline or RevenueCat unavailable
    }
  }
  if (!webBilling) return null;
  try {
    return await webBilling.managementUrl(familyId);
  } catch (error) {
    throw toAppError(error).code === 'NETWORK' ? toAppError(error) : new AppError('BILLING_UNAVAILABLE', error);
  }
}
