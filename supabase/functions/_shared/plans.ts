// Shared by the RevenueCat webhook and sync functions.

export const PRODUCTS: Record<string, 'MONTHLY' | 'YEARLY'> = {
  famly_plus_monthly: 'MONTHLY',
  famly_plus_yearly: 'YEARLY',
};

/**
 * Google Play reports subscriptions as "<subscription_id>:<base_plan_id>".
 * Strip the base plan so both stores map to the same Famly product.
 */
export function billingPeriodOf(productId: string | null | undefined): 'MONTHLY' | 'YEARLY' | undefined {
  if (!productId) return undefined;
  return PRODUCTS[productId.split(':')[0]];
}

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function json(status: number, body: Record<string, unknown>): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}
