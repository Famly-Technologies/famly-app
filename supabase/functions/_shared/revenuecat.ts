// Shared by revenuecat-sync and revenuecat-webhook.
//
// Subscription STATE always comes from RevenueCat's REST API (the current
// truth), never from a webhook payload: webhook deliveries can be late,
// duplicated or out of order. Webhook payloads only feed the billing ledger.

import { billingPeriodOf, isBlockedSandbox, isBlockedTestStore, UUID_RE } from './plans.ts';

export interface RcEntitlement {
  expires_date?: string | null;
  grace_period_expires_date?: string | null;
  product_identifier?: string;
}

export interface RcSubscription {
  store?: string | null;
  is_sandbox?: boolean;
  unsubscribe_detected_at?: string | null;
  billing_issues_detected_at?: string | null;
}

export interface RcSubscriberResponse {
  subscriber?: {
    entitlements?: Record<string, RcEntitlement>;
    subscriptions?: Record<string, RcSubscription>;
  };
}

export interface ExistingSubscription {
  plan: string;
  provider: string;
}

export type SubscriptionPatch = Record<string, unknown>;

export interface PatchDecision {
  patch: SubscriptionPatch | null;
  /** Why nothing was written, when patch is null. */
  ignored?: 'unknown_product' | 'no_change';
}

const isFuture = (iso: string | null | undefined, now: number) => !!iso && Date.parse(iso) > now;

/**
 * Pure: decide the public.subscriptions row for a family from a RevenueCat
 * subscriber record. Only rows that RevenueCat granted are ever downgraded.
 */
export function computeSubscriptionPatch(
  familyId: string,
  info: RcSubscriberResponse,
  entitlementId: string,
  existing: ExistingSubscription | null,
  now: number,
): PatchDecision {
  const ent = info.subscriber?.entitlements?.[entitlementId];
  const entSub = ent?.product_identifier ? info.subscriber?.subscriptions?.[ent.product_identifier] : undefined;
  const active =
    !!ent &&
    !isBlockedTestStore(entSub?.store) &&
    !isBlockedSandbox(entSub?.is_sandbox, entSub?.store) &&
    (ent.expires_date === null || isFuture(ent.expires_date, now) || isFuture(ent.grace_period_expires_date, now));

  if (active && ent) {
    const period = billingPeriodOf(ent.product_identifier);
    if (!period) return { patch: null, ignored: 'unknown_product' };
    const inGrace = !!entSub?.billing_issues_detected_at || (!isFuture(ent.expires_date, now) && ent.expires_date !== null);
    return {
      patch: {
        family_id: familyId,
        plan: 'PLUS',
        status: inGrace ? 'GRACE' : 'ACTIVE',
        provider: 'REVENUECAT',
        billing_period: period,
        current_period_end: inGrace && ent.grace_period_expires_date ? ent.grace_period_expires_date : (ent.expires_date ?? null),
        will_renew: !entSub?.unsubscribe_detected_at,
        provider_customer_id: familyId,
        provider_product_id: ent.product_identifier ?? null,
      },
    };
  }
  if (existing?.provider === 'REVENUECAT' && existing.plan === 'PLUS') {
    return { patch: { family_id: familyId, plan: 'FREE', status: 'EXPIRED', will_renew: false } };
  }
  return { patch: null, ignored: 'no_change' };
}

export class RevenueCatUnavailable extends Error {
  constructor(public readonly status: number) {
    super(`revenuecat_unavailable_${status}`);
  }
}

export async function fetchSubscriber(familyId: string, secretKey: string): Promise<RcSubscriberResponse> {
  const rc = await fetch(`https://api.revenuecat.com/v1/subscribers/${encodeURIComponent(familyId)}`, {
    headers: { Authorization: `Bearer ${secretKey}`, Accept: 'application/json' },
  });
  if (!rc.ok) throw new RevenueCatUnavailable(rc.status);
  return (await rc.json()) as RcSubscriberResponse;
}

// ---------------------------------------------------------------------------
// Webhook payload -> billing ledger row (company.billing_events)
// ---------------------------------------------------------------------------

export interface RevenueCatEvent {
  id?: string;
  type?: string;
  app_user_id?: string;
  original_app_user_id?: string;
  product_id?: string;
  period_type?: string;
  environment?: string;
  store?: string;
  transaction_id?: string;
  original_transaction_id?: string;
  currency?: string | null;
  price?: number | null;
  price_in_purchased_currency?: number | null;
  tax_percentage?: number | null;
  commission_percentage?: number | null;
  renewal_number?: number | null;
  is_trial_conversion?: boolean | null;
  cancel_reason?: string | null;
  expiration_reason?: string | null;
  country_code?: string | null;
  transferred_from?: string[];
  transferred_to?: string[];
  event_timestamp_ms?: number;
  purchased_at_ms?: number | null;
  expiration_at_ms?: number | null;
}

const CODE_RE = /^[A-Z][A-Z_]{1,47}$/;

function code(value: unknown, max = 47): string | null {
  if (typeof value !== 'string') return null;
  const upper = value.trim().toUpperCase();
  return upper.length <= max + 1 && CODE_RE.test(upper) ? upper : null;
}

function text(value: unknown, max = 128): string | null {
  return typeof value === 'string' && value.length > 0 && value.length <= max ? value : null;
}

function num(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function fraction(value: unknown): number | null {
  const n = num(value);
  return n !== null && n >= 0 && n <= 1 ? n : null;
}

function iso(ms: unknown): string | null {
  const n = num(ms);
  return n !== null && n > 0 ? new Date(n).toISOString() : null;
}

function uuids(values: unknown): string[] {
  return Array.isArray(values) ? values.filter((v): v is string => typeof v === 'string' && UUID_RE.test(v)).slice(0, 20) : [];
}

/** The family the event belongs to (RevenueCat customer id = family id). */
export function familyOfEvent(event: RevenueCatEvent): string | null {
  return [event.app_user_id, event.original_app_user_id].find((v): v is string => typeof v === 'string' && UUID_RE.test(v)) ?? null;
}

/** Every family whose state may have changed: the customer plus both sides of a TRANSFER. */
export function familiesToSync(event: RevenueCatEvent): string[] {
  const all = [familyOfEvent(event), ...uuids(event.transferred_from), ...uuids(event.transferred_to)];
  return [...new Set(all.filter((v): v is string => !!v).map((v) => v.toLowerCase()))].slice(0, 10);
}

/**
 * Minimal ledger row. Deliberately drops subscriber_attributes, aliases and
 * anonymous ids. Returns null when the event has no id (cannot be idempotent).
 */
export function ledgerRowFromEvent(event: RevenueCatEvent, now = Date.now()): Record<string, unknown> | null {
  const eventId = text(event.id);
  const type = code(event.type);
  if (!eventId || !type) return null;
  const environment = code(event.environment) ?? (type === 'TEST' ? 'SANDBOX' : null);
  return {
    event_id: eventId,
    event_type: type,
    family_id: familyOfEvent(event),
    environment,
    store: code(event.store, 31),
    rc_product_id: text(event.product_id),
    billing_period: billingPeriodOf(event.product_id) ?? null,
    period_type: code(event.period_type, 31),
    transaction_id: text(event.transaction_id),
    original_transaction_id: text(event.original_transaction_id),
    currency: typeof event.currency === 'string' && /^[A-Za-z]{3}$/.test(event.currency) ? event.currency.toUpperCase() : null,
    price_usd: num(event.price),
    price_in_purchased_currency: num(event.price_in_purchased_currency),
    tax_percentage: fraction(event.tax_percentage),
    commission_percentage: fraction(event.commission_percentage),
    renewal_number: num(event.renewal_number) !== null && event.renewal_number! >= 0 ? Math.trunc(event.renewal_number!) : null,
    is_trial_conversion: typeof event.is_trial_conversion === 'boolean' ? event.is_trial_conversion : null,
    cancel_reason: code(event.cancel_reason),
    expiration_reason: code(event.expiration_reason),
    country_code: typeof event.country_code === 'string' && /^[A-Za-z]{2}$/.test(event.country_code) ? event.country_code.toUpperCase() : null,
    transferred_from: uuids(event.transferred_from),
    transferred_to: uuids(event.transferred_to),
    event_at: iso(event.event_timestamp_ms) ?? new Date(now).toISOString(),
    purchased_at: iso(event.purchased_at_ms),
    expires_at: iso(event.expiration_at_ms),
  };
}

// ---------------------------------------------------------------------------
// Optional HMAC signature (X-RevenueCat-Webhook-Signature: t=<unix>,v1=<hex>)
// ---------------------------------------------------------------------------

export function timingSafeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const x = enc.encode(a);
  const y = enc.encode(b);
  if (x.length !== y.length) return false;
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

/** Verifies HMAC-SHA256 over "<t>.<raw body>" with the signing secret. */
export async function verifySignature(header: string | null, rawBody: string, secret: string): Promise<boolean> {
  if (!header) return false;
  const parts = Object.fromEntries(
    header.split(',').map((p) => {
      const i = p.indexOf('=');
      return [p.slice(0, i).trim(), p.slice(i + 1).trim()];
    }),
  );
  const t = parts.t;
  const v1 = parts.v1;
  if (!t || !v1 || !/^\d+$/.test(t)) return false;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${t}.${rawBody}`));
  const hex = [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, '0')).join('');
  return timingSafeEqual(hex, v1.toLowerCase());
}
