// Supabase Edge Function (Deno): RevenueCat webhook.
//
// 1. Records every event in the billing ledger (company.billing_events, via
//    public.record_billing_event), idempotently by RevenueCat's event id.
//    Sandbox and Test Store events are recorded too, flagged as SANDBOX, so
//    revenue reports can exclude them.
// 2. Re-reads the affected families from RevenueCat's REST API and writes
//    public.subscriptions, exactly like revenuecat-sync. State never comes from
//    the payload, so late, duplicated or out-of-order deliveries (RevenueCat
//    guarantees none of these) cannot regress it. TRANSFER events re-sync both
//    the old and the new family.
//
// The mobile app never writes subscription state; it re-reads entitlements.
//
// Secrets (supabase secrets set ...):
//   REVENUECAT_WEBHOOK_AUTH            value of the webhook "Authorization" header in RevenueCat
//   REVENUECAT_SECRET_KEY              RevenueCat secret API key (v1), shared with revenuecat-sync
//   REVENUECAT_ENTITLEMENT_ID          optional, defaults to "plus" (the project uses "famly_plus")
//   REVENUECAT_WEBHOOK_SIGNING_SECRET  optional; when set, the HMAC signature header is required
//   SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY   provided automatically by Supabase
//
// Deploy with --no-verify-jwt (RevenueCat does not send a Supabase JWT).
// RevenueCat treats any status other than 200 as a failure and retries ~5 times.

import { createClient } from 'jsr:@supabase/supabase-js@2';

import { json } from '../_shared/plans.ts';
import {
  computeSubscriptionPatch,
  familiesToSync,
  fetchSubscriber,
  ledgerRowFromEvent,
  RevenueCatUnavailable,
  timingSafeEqual,
  verifySignature,
  type RevenueCatEvent,
} from '../_shared/revenuecat.ts';

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' });

  const expected = Deno.env.get('REVENUECAT_WEBHOOK_AUTH') ?? '';
  const provided = req.headers.get('Authorization') ?? '';
  if (!expected || !timingSafeEqual(provided, expected)) return json(401, { error: 'unauthorized' });

  const rawBody = await req.text();
  const signingSecret = Deno.env.get('REVENUECAT_WEBHOOK_SIGNING_SECRET') ?? '';
  if (signingSecret && !(await verifySignature(req.headers.get('X-RevenueCat-Webhook-Signature'), rawBody, signingSecret))) {
    return json(401, { error: 'bad_signature' });
  }

  let event: RevenueCatEvent;
  try {
    const body = JSON.parse(rawBody) as { event?: RevenueCatEvent };
    event = body.event ?? {};
  } catch {
    return json(400, { error: 'invalid_json' });
  }

  const row = ledgerRowFromEvent(event);
  if (!row) return json(400, { error: 'missing_event_id' });

  const admin = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', {
    auth: { persistSession: false },
  });

  // 1. Ledger (idempotent). Failure -> 500 so RevenueCat retries.
  const { error: recordError } = await admin.rpc('record_billing_event', { p_event: row });
  if (recordError) {
    console.error('ledger insert failed', recordError.code); // no payloads in logs
    return json(500, { error: 'db_error' });
  }
  const eventId = row.event_id as string;
  const mark = (outcome: string) => admin.rpc('mark_billing_event', { p_event_id: eventId, p_outcome: outcome });

  if (row.event_type === 'TEST') {
    await mark('test');
    return json(200, { ok: true, outcome: 'test' });
  }

  // 2. Re-sync state from RevenueCat for every affected family.
  const families = familiesToSync(event);
  if (families.length === 0) {
    await mark('no_family');
    return json(200, { ok: true, outcome: 'no_family' });
  }

  const secretKey = Deno.env.get('REVENUECAT_SECRET_KEY') ?? '';
  if (!secretKey) {
    console.error('REVENUECAT_SECRET_KEY not set: event recorded but state not synced');
    await mark('sync_not_configured');
    return json(200, { ok: true, outcome: 'sync_not_configured' });
  }
  const entitlementId = Deno.env.get('REVENUECAT_ENTITLEMENT_ID') || 'plus';

  const outcomes: string[] = [];
  for (const familyId of families) {
    const { data: family, error: familyError } = await admin.from('families').select('id').eq('id', familyId).maybeSingle();
    if (familyError) {
      console.error('family lookup failed', familyError.code);
      await mark('sync_failed');
      return json(500, { error: 'db_error' });
    }
    if (!family) {
      outcomes.push('unknown_family'); // deleted family: the ledger row keeps the revenue record
      continue;
    }

    let info;
    try {
      info = await fetchSubscriber(familyId, secretKey);
    } catch (error) {
      console.error('revenuecat lookup failed', error instanceof RevenueCatUnavailable ? error.status : 'network');
      await mark('sync_failed');
      return json(500, { error: 'revenuecat_unavailable' }); // retried by RevenueCat
    }

    const { data: existing, error: existingError } = await admin.from('subscriptions').select('plan, provider').eq('family_id', familyId).maybeSingle();
    if (existingError) {
      console.error('subscription lookup failed', existingError.code);
      await mark('sync_failed');
      return json(500, { error: 'db_error' });
    }

    const { patch, ignored } = computeSubscriptionPatch(familyId, info, entitlementId, existing, Date.now());
    if (!patch) {
      outcomes.push(ignored ?? 'no_change');
      continue;
    }
    const { error: upsertError } = await admin.from('subscriptions').upsert(patch, { onConflict: 'family_id' });
    if (upsertError) {
      console.error('subscription upsert failed', upsertError.code);
      await mark('sync_failed');
      return json(500, { error: 'db_error' });
    }
    outcomes.push('synced');
  }

  const outcome = outcomes.includes('synced') ? 'synced' : (outcomes[0] ?? 'no_change');
  await mark(outcome);
  return json(200, { ok: true, outcome });
});
