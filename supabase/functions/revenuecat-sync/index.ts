// Supabase Edge Function (Deno): re-read a family's subscription from RevenueCat.
//
// Called by the app right after a purchase or restore, so Plus does not depend
// on webhook delivery (webhooks need a paid RevenueCat plan and can be delayed).
// The app sends ONLY the family id; the subscription state comes from the
// RevenueCat REST API using a server-side secret key, never from the client.
//
// Required secrets (supabase secrets set ...):
//   REVENUECAT_SECRET_KEY        RevenueCat secret API key (v1), Project settings > API keys
//   REVENUECAT_ENTITLEMENT_ID    optional, defaults to "plus"
//   SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY   provided automatically by Supabase
//
// Deploy WITH JWT verification (the default): only signed-in users can call it,
// and the caller must belong to the family.

import { createClient } from 'jsr:@supabase/supabase-js@2';

import { billingPeriodOf, isBlockedSandbox, isBlockedTestStore, json, UUID_RE } from '../_shared/plans.ts';

interface RcEntitlement {
  expires_date?: string | null;
  grace_period_expires_date?: string | null;
  product_identifier?: string;
}

interface RcSubscription {
  store?: string | null;
  is_sandbox?: boolean;
  unsubscribe_detected_at?: string | null;
  billing_issues_detected_at?: string | null;
}

interface RcSubscriberResponse {
  subscriber?: {
    entitlements?: Record<string, RcEntitlement>;
    subscriptions?: Record<string, RcSubscription>;
  };
}

const isFuture = (iso: string | null | undefined, now: number) => !!iso && Date.parse(iso) > now;

// The web / PWA build calls this from the browser, so it must answer the CORS
// preflight. Auth is the Bearer JWT (no cookies), so any origin is safe: a page
// without the user's session token gets 401 like any other caller.
const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Max-Age': '86400',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS_HEADERS });
  const res = await handle(req);
  for (const [key, value] of Object.entries(CORS_HEADERS)) res.headers.set(key, value);
  return res;
});

async function handle(req: Request): Promise<Response> {
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' });

  const secretKey = Deno.env.get('REVENUECAT_SECRET_KEY') ?? '';
  if (!secretKey) return json(503, { error: 'not_configured' });
  const entitlementId = Deno.env.get('REVENUECAT_ENTITLEMENT_ID') || 'plus';

  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  let familyId = '';
  try {
    const body = (await req.json()) as { familyId?: unknown };
    familyId = typeof body.familyId === 'string' ? body.familyId : '';
  } catch {
    return json(400, { error: 'invalid_json' });
  }
  if (!UUID_RE.test(familyId)) return json(400, { error: 'invalid_family' });

  const admin = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', {
    auth: { persistSession: false },
  });

  const { data: userData } = await admin.auth.getUser(token);
  const userId = userData.user?.id;
  if (!userId) return json(401, { error: 'unauthorized' });

  // Membership is checked with the CALLER's own permissions (RLS), not the service role.
  const asUser = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_ANON_KEY') ?? '', {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false },
  });
  const { data: member, error: memberError } = await asUser
    .from('family_members')
    .select('role')
    .eq('family_id', familyId)
    .eq('user_id', userId)
    .maybeSingle();
  if (memberError) {
    console.error('member lookup failed', memberError.code);
    return json(500, { error: 'member_lookup_failed', code: memberError.code });
  }
  if (!member) return json(403, { error: 'forbidden' });

  // Plus is per family: the app identifies RevenueCat customers by family id.
  const rc = await fetch(`https://api.revenuecat.com/v1/subscribers/${encodeURIComponent(familyId)}`, {
    headers: { Authorization: `Bearer ${secretKey}`, Accept: 'application/json' },
  });
  if (!rc.ok) {
    console.error('revenuecat lookup failed', rc.status); // status only: no payloads in logs
    return json(502, { error: 'revenuecat_unavailable' });
  }
  const info = (await rc.json()) as RcSubscriberResponse;
  const ent = info.subscriber?.entitlements?.[entitlementId];
  const entSub = ent?.product_identifier ? info.subscriber?.subscriptions?.[ent.product_identifier] : undefined;
  const now = Date.now();
  const active =
    !!ent &&
    !isBlockedTestStore(entSub?.store) &&
    !isBlockedSandbox(entSub?.is_sandbox) &&
    (ent.expires_date === null || isFuture(ent.expires_date, now) || isFuture(ent.grace_period_expires_date, now));

  const { data: existing, error: existingError } = await admin.from('subscriptions').select('plan, provider').eq('family_id', familyId).maybeSingle();
  if (existingError) {
    console.error('subscription lookup failed', existingError.code);
    return json(500, { error: 'db_error', code: existingError.code });
  }

  let patch: Record<string, unknown> | null = null;
  if (active && ent) {
    const period = billingPeriodOf(ent.product_identifier);
    if (!period) return json(200, { plan: existing?.plan ?? 'FREE', ignored: 'unknown_product' });
    const sub = entSub;
    const inGrace = !!sub?.billing_issues_detected_at || (!isFuture(ent.expires_date, now) && ent.expires_date !== null);
    patch = {
      family_id: familyId,
      plan: 'PLUS',
      status: inGrace ? 'GRACE' : 'ACTIVE',
      provider: 'REVENUECAT',
      billing_period: period,
      current_period_end: inGrace && ent.grace_period_expires_date ? ent.grace_period_expires_date : (ent.expires_date ?? null),
      will_renew: !sub?.unsubscribe_detected_at,
      provider_customer_id: familyId,
      provider_product_id: ent.product_identifier ?? null,
    };
  } else if (existing?.provider === 'REVENUECAT' && existing.plan === 'PLUS') {
    // Only downgrade plans that RevenueCat granted; never touch other providers' rows.
    patch = { family_id: familyId, plan: 'FREE', status: 'EXPIRED', will_renew: false };
  }

  if (patch) {
    const { error } = await admin.from('subscriptions').upsert(patch, { onConflict: 'family_id' });
    if (error) {
      console.error('subscription upsert failed', error.code);
      return json(500, { error: 'db_error', code: error.code });
    }
  }
  return json(200, { plan: patch ? patch.plan : (existing?.plan ?? 'FREE') });
}
