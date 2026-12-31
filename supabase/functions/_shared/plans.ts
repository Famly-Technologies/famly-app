// Shared by the RevenueCat webhook and sync functions.

export const PRODUCTS: Record<string, 'MONTHLY' | 'YEARLY'> = {
  famly_plus_monthly: 'MONTHLY',
  famly_plus_yearly: 'YEARLY',
};

/**
 * Google Play reports subscriptions as "<subscription_id>:<base_plan_id>".
 * Strip the base plan so both stores map to the same Hubna product.
 */
export function billingPeriodOf(productId: string | null | undefined): 'MONTHLY' | 'YEARLY' | undefined {
  if (!productId) return undefined;
  return PRODUCTS[productId.split(':')[0]];
}

/**
 * RevenueCat Test Store purchases are simulated (no money changes hands). They
 * must never unlock Plus on a production server, so they are ignored unless the
 * REVENUECAT_ALLOW_TEST_STORE secret is "true" (set it only while testing).
 * Matches "TEST_STORE" (webhooks) and "test_store" (REST API).
 */
export function isBlockedTestStore(store: string | null | undefined): boolean {
  if (!store || store.toLowerCase().replace(/[^a-z]/g, '') !== 'teststore') return false;
  return Deno.env.get('REVENUECAT_ALLOW_TEST_STORE') !== 'true';
}

/**
 * Sandbox purchases (Stripe test cards via the Web Billing sandbox key, App
 * Store / Play sandbox testers) move no real money either. The
 * REVENUECAT_ALLOW_SANDBOX secret decides which ones may unlock Plus:
 *   unset        none
 *   "app_store"  Apple only. Needed in production: App Review and TestFlight buy in
 *                Apple's sandbox. App Store downloads cannot make sandbox purchases.
 *   "true"       every store (set it only while testing)
 */
export function isBlockedSandbox(sandbox: boolean | null | undefined, store: string | null | undefined): boolean {
  if (sandbox !== true) return false;
  const allowed = Deno.env.get('REVENUECAT_ALLOW_SANDBOX');
  return allowed !== 'true' && !(allowed === 'app_store' && store === 'app_store');
}

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function json(status: number, body: Record<string, unknown>): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}
