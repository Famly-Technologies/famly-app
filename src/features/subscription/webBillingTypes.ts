/**
 * RevenueCat Web Billing (Stripe) as used by the web / PWA build.
 *
 * The implementation lives in `webBilling.web.ts` and is bundled only for web;
 * `webBilling.ts` is the native stand-in. Neither one grants Plus: after the
 * checkout the server re-reads RevenueCat (supabase/functions/revenuecat-sync).
 */
export interface WebBilling {
  /** Opens RevenueCat's Stripe checkout for `productId`, for the family's RevenueCat customer. */
  purchase(familyId: string, productId: string): Promise<'purchased' | 'cancelled'>;
  /** RevenueCat's customer portal for the family's active web subscription, if any. */
  managementUrl(familyId: string): Promise<string | null>;
}
