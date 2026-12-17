import { ErrorCode, Purchases, PurchasesError } from '@revenuecat/purchases-js';

import { env } from '@/lib/env';
import { AppError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';

import type { WebBilling } from './webBillingTypes';

/**
 * RevenueCat customer = family, as on iOS/Android, so one subscription covers the
 * whole family whichever platform paid for it. Configure once, then switch.
 */
async function sdkFor(familyId: string): Promise<Purchases> {
  if (!Purchases.isConfigured()) {
    return Purchases.configure({ apiKey: env.revenueCatWebKey, appUserId: familyId });
  }
  const purchases = Purchases.getSharedInstance();
  if (purchases.getAppUserId() !== familyId) await purchases.changeUser(familyId);
  return purchases;
}

/** Prefills the checkout with the signed-in user's email (the address Stripe sends receipts to). */
async function signedInEmail(): Promise<string | undefined> {
  const { data } = await supabase.auth.getUser();
  return data.user?.email ?? undefined;
}

const implementation: WebBilling = {
  async purchase(familyId, productId) {
    const purchases = await sdkFor(familyId);
    const offerings = await purchases.getOfferings();
    const pkg = offerings.current?.availablePackages.find((p) => p.webBillingProduct.identifier === productId);
    if (!pkg) throw new AppError('BILLING_UNAVAILABLE');
    try {
      await purchases.purchase({ rcPackage: pkg, customerEmail: await signedInEmail() });
      return 'purchased';
    } catch (error) {
      if (error instanceof PurchasesError && error.errorCode === ErrorCode.UserCancelledError) return 'cancelled';
      // Already subscribed (e.g. another admin paid): let the server sync report it.
      if (error instanceof PurchasesError && error.errorCode === ErrorCode.ProductAlreadyPurchasedError) return 'purchased';
      throw error;
    }
  },

  async managementUrl(familyId) {
    const purchases = await sdkFor(familyId);
    const info = await purchases.getCustomerInfo();
    return info.managementURL;
  },
};

export const webBilling: WebBilling | null = env.revenueCatWebKey ? implementation : null;
