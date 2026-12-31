// deno test --allow-env supabase/functions/_shared/revenuecat_test.ts
import { assert, assertEquals } from 'jsr:@std/assert@1';

import { computeSubscriptionPatch, familiesToSync, ledgerRowFromEvent, verifySignature, type RcSubscriberResponse } from './revenuecat.ts';

const FAMILY = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const NOW = Date.parse('2026-12-19T00:00:00Z');

function subscriber(opts: { expires: string | null; store?: string; sandbox?: boolean; product?: string; unsubscribed?: boolean }): RcSubscriberResponse {
  const product = opts.product ?? 'famly_plus_monthly';
  return {
    subscriber: {
      entitlements: { famly_plus: { expires_date: opts.expires, product_identifier: product } },
      subscriptions: {
        [product]: { store: opts.store ?? 'rc_billing', is_sandbox: opts.sandbox ?? false, unsubscribe_detected_at: opts.unsubscribed ? '2026-12-18T00:00:00Z' : null },
      },
    },
  };
}

Deno.test('active production subscription grants Plus', () => {
  const { patch } = computeSubscriptionPatch(FAMILY, subscriber({ expires: '2027-01-19T00:00:00Z' }), 'famly_plus', null, NOW);
  assertEquals(patch?.plan, 'PLUS');
  assertEquals(patch?.status, 'ACTIVE');
  assertEquals(patch?.billing_period, 'MONTHLY');
  assertEquals(patch?.will_renew, true);
});

Deno.test('cancelled but unexpired subscription keeps Plus, will not renew', () => {
  const { patch } = computeSubscriptionPatch(FAMILY, subscriber({ expires: '2027-01-19T00:00:00Z', unsubscribed: true }), 'famly_plus', null, NOW);
  assertEquals(patch?.plan, 'PLUS');
  assertEquals(patch?.will_renew, false);
});

Deno.test('sandbox purchase never grants Plus (secret unset)', () => {
  Deno.env.delete('REVENUECAT_ALLOW_SANDBOX');
  const { patch } = computeSubscriptionPatch(FAMILY, subscriber({ expires: '2027-01-19T00:00:00Z', sandbox: true }), 'famly_plus', null, NOW);
  assertEquals(patch, null);
});

Deno.test('"app_store" allows Apple sandbox purchases (App Review, TestFlight) and no others', () => {
  Deno.env.set('REVENUECAT_ALLOW_SANDBOX', 'app_store');
  const plan = (store: string) =>
    computeSubscriptionPatch(FAMILY, subscriber({ expires: '2027-01-19T00:00:00Z', sandbox: true, store }), 'famly_plus', null, NOW).patch?.plan;
  assertEquals(plan('app_store'), 'PLUS');
  assertEquals(plan('rc_billing'), undefined);
  assertEquals(plan('play_store'), undefined);
  Deno.env.delete('REVENUECAT_ALLOW_SANDBOX');
});

Deno.test('expired RevenueCat Plus is downgraded; other providers are untouched', () => {
  const expired = subscriber({ expires: '2026-12-01T00:00:00Z' });
  assertEquals(computeSubscriptionPatch(FAMILY, expired, 'famly_plus', { plan: 'PLUS', provider: 'REVENUECAT' }, NOW).patch?.plan, 'FREE');
  assertEquals(computeSubscriptionPatch(FAMILY, expired, 'famly_plus', { plan: 'PLUS', provider: 'MOCK' }, NOW).patch, null);
});

Deno.test('unknown product is ignored', () => {
  const res = computeSubscriptionPatch(FAMILY, subscriber({ expires: '2027-01-19T00:00:00Z', product: 'something_else' }), 'famly_plus', null, NOW);
  assertEquals(res, { patch: null, ignored: 'unknown_product' });
});

Deno.test('ledger row keeps money fields and drops personal data', () => {
  const row = ledgerRowFromEvent({
    id: 'evt_1',
    type: 'RENEWAL',
    app_user_id: FAMILY,
    product_id: 'famly_plus_yearly',
    environment: 'PRODUCTION',
    store: 'RC_BILLING',
    currency: 'myr',
    price: 21.5,
    price_in_purchased_currency: 99.9,
    tax_percentage: 0.08,
    commission_percentage: 5, // invalid (not a fraction) -> dropped
    country_code: 'my',
    event_timestamp_ms: NOW,
    // @ts-expect-error extra fields RevenueCat sends must not leak into the row
    subscriber_attributes: { $email: { value: 'someone@example.com' } },
    aliases: ['$RCAnonymousID:abc'],
  })!;
  assertEquals(row.family_id, FAMILY);
  assertEquals(row.billing_period, 'YEARLY');
  assertEquals(row.currency, 'MYR');
  assertEquals(row.price_in_purchased_currency, 99.9);
  assertEquals(row.commission_percentage, null);
  assertEquals(row.country_code, 'MY');
  assertEquals(row.event_at, '2026-12-19T00:00:00.000Z');
  assert(!JSON.stringify(row).includes('example.com'));
  assert(!JSON.stringify(row).includes('RCAnonymousID'));
});

Deno.test('ledger row requires an event id; TEST events default to SANDBOX', () => {
  assertEquals(ledgerRowFromEvent({ type: 'RENEWAL' }), null);
  assertEquals(ledgerRowFromEvent({ id: 'evt_t', type: 'TEST' })?.environment, 'SANDBOX');
  assertEquals(ledgerRowFromEvent({ id: 'evt_u', type: 'RENEWAL' })?.environment, null); // rejected by the database
});

Deno.test('TRANSFER re-syncs both families; anonymous ids are ignored', () => {
  const families = familiesToSync({ type: 'TRANSFER', app_user_id: OTHER, transferred_from: [FAMILY, '$RCAnonymousID:x'], transferred_to: [OTHER] });
  assertEquals(families.sort(), [FAMILY, OTHER].sort());
});

Deno.test('HMAC signature verification', async () => {
  const secret = 'test-signing-secret';
  const body = '{"event":{"id":"evt_1"}}';
  const t = '1766102400';
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${t}.${body}`));
  const hex = [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, '0')).join('');
  assert(await verifySignature(`t=${t},v1=${hex}`, body, secret));
  assert(!(await verifySignature(`t=${t},v1=${hex}`, body + ' ', secret)));
  assert(!(await verifySignature(null, body, secret)));
  assert(!(await verifySignature('garbage', body, secret)));
});
