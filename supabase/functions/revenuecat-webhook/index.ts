// Supabase Edge Function (Deno): RevenueCat webhook -> public.subscriptions.
//
// This is the ONLY path that grants Famly Plus in production. The mobile app
// never writes subscription state; it re-reads entitlements from Postgres.
//
// Required secrets (supabase secrets set ...):
//   REVENUECAT_WEBHOOK_AUTH   value configured as the webhook "Authorization" header in RevenueCat
//   SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY   provided automatically by Supabase
//
// Convention: the app identifies RevenueCat customers by FAMILY id
// (Purchases.logIn(familyId)), because Plus is a per-family subscription.

import { createClient } from 'jsr:@supabase/supabase-js@2';

import { billingPeriodOf, isBlockedSandbox, isBlockedTestStore, json, UUID_RE } from '../_shared/plans.ts';


interface RevenueCatEvent {
  type?: string;
  app_user_id?: string;
  original_app_user_id?: string;
  product_id?: string;
  expiration_at_ms?: number | null;
  event_timestamp_ms?: number;
  store?: string;
  environment?: string;
}

function timingSafeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const x = enc.encode(a);
  const y = enc.encode(b);
  if (x.length !== y.length) return false;
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' });

  const expected = Deno.env.get('REVENUECAT_WEBHOOK_AUTH') ?? '';
  const provided = req.headers.get('Authorization') ?? '';
  if (!expected || !timingSafeEqual(provided, expected)) return json(401, { error: 'unauthorized' });

  let event: RevenueCatEvent;
  try {
    const body = (await req.json()) as { event?: RevenueCatEvent };
    event = body.event ?? {};
  } catch {
    return json(400, { error: 'invalid_json' });
  }

  if (isBlockedTestStore(event.store)) return json(200, { ignored: 'test_store' });
  if (isBlockedSandbox(event.environment)) return json(200, { ignored: 'sandbox' });

  const familyId = [event.app_user_id, event.original_app_user_id].find((v) => typeof v === 'string' && UUID_RE.test(v));
  if (!familyId) return json(200, { ignored: 'no_family_id' }); // anonymous ids etc.

  const supabase = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', {
    auth: { persistSession: false },
  });

  const { data: family, error: familyError } = await supabase.from('families').select('id').eq('id', familyId).maybeSingle();
  if (familyError) {
    // 500 so RevenueCat retries the event instead of dropping it.
    console.error('family lookup failed', familyError.code);
    return json(500, { error: 'db_error', code: familyError.code });
  }
  if (!family) return json(200, { ignored: 'unknown_family' });

  const period = billingPeriodOf(event.product_id);
  const periodEnd = event.expiration_at_ms ? new Date(event.expiration_at_ms).toISOString() : null;
  const base = {
    family_id: familyId,
    provider: 'REVENUECAT',
    provider_customer_id: familyId,
    provider_product_id: event.product_id ?? null,
  };

  let patch: Record<string, unknown> | null = null;
  switch (event.type) {
    case 'INITIAL_PURCHASE':
    case 'RENEWAL':
    case 'PRODUCT_CHANGE':
    case 'UNCANCELLATION':
    case 'SUBSCRIPTION_EXTENDED':
      if (!period) return json(200, { ignored: 'unknown_product' });
      patch = { ...base, plan: 'PLUS', status: 'ACTIVE', billing_period: period, current_period_end: periodEnd, will_renew: true };
      break;
    case 'CANCELLATION':
      // Still entitled until the period ends; it just will not renew.
      patch = { ...base, will_renew: false, current_period_end: periodEnd };
      break;
    case 'BILLING_ISSUE':
      patch = { ...base, status: 'GRACE', current_period_end: periodEnd };
      break;
    case 'EXPIRATION':
      patch = { ...base, plan: 'FREE', status: 'EXPIRED', will_renew: false, current_period_end: periodEnd };
      break;
    default:
      return json(200, { ignored: event.type ?? 'unknown' });
  }

  const { error } = await supabase.from('subscriptions').upsert(patch, { onConflict: 'family_id' });
  if (error) {
    // Do not log payloads: they can contain purchase details.
    console.error('subscription upsert failed', error.code);
    return json(500, { error: 'db_error' });
  }
  return json(200, { ok: true });
});
