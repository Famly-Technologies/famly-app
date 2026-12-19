-- =============================================================================
-- Famly Business Console :: Phase 4 billing ledger
--
-- company.billing_events is an append-only record of every RevenueCat webhook
-- event, keyed by RevenueCat's event id (deliveries are at-least-once, may be
-- duplicated and are not ordered). It is the future source of truth for cash
-- collected, refunds, fees and churn. Subscription STATE still lives in
-- public.subscriptions and is no longer derived from the event payload: the
-- webhook re-reads RevenueCat's REST API, so late or out-of-order events cannot
-- regress it.
--
-- Data minimisation: no subscriber_attributes, aliases or anonymous ids are
-- stored. family_id has no foreign key on purpose: revenue stays recorded
-- after a family deletes its account (accounting records).
--
-- Amounts are stored exactly as RevenueCat reports them (numeric, major units):
--   price_usd                      USD, negative for refunds, 0 for trials
--   price_in_purchased_currency    in `currency`, same sign rules
--   tax_percentage / commission_percentage   fractions (0.3 = 30%), estimates
-- Conversion to sen and MRR / net revenue happen in the analytics layer.
-- =============================================================================

create table company.billing_events (
  id bigint generated always as identity primary key,
  event_id text not null unique check (char_length(event_id) between 1 and 128),
  event_type text not null check (event_type ~ '^[A-Z][A-Z_]{1,47}$'),
  product_id text not null default 'famly' references company.products (id),
  family_id uuid,
  environment text not null check (environment in ('PRODUCTION', 'SANDBOX')),
  store text check (store is null or store ~ '^[A-Z][A-Z_]{1,31}$'),
  rc_product_id text check (rc_product_id is null or char_length(rc_product_id) <= 128),
  billing_period text check (billing_period is null or billing_period in ('MONTHLY', 'YEARLY')),
  period_type text check (period_type is null or period_type ~ '^[A-Z][A-Z_]{1,31}$'),
  transaction_id text check (transaction_id is null or char_length(transaction_id) <= 128),
  original_transaction_id text check (original_transaction_id is null or char_length(original_transaction_id) <= 128),
  currency char(3) check (currency is null or currency ~ '^[A-Z]{3}$'),
  price_usd numeric(14, 4),
  price_in_purchased_currency numeric(14, 4),
  tax_percentage numeric(7, 6) check (tax_percentage is null or tax_percentage between 0 and 1),
  commission_percentage numeric(7, 6) check (commission_percentage is null or commission_percentage between 0 and 1),
  renewal_number int check (renewal_number is null or renewal_number >= 0),
  is_trial_conversion boolean,
  cancel_reason text check (cancel_reason is null or cancel_reason ~ '^[A-Z][A-Z_]{1,47}$'),
  expiration_reason text check (expiration_reason is null or expiration_reason ~ '^[A-Z][A-Z_]{1,47}$'),
  country_code char(2) check (country_code is null or country_code ~ '^[A-Z]{2}$'),
  transferred_from uuid[] check (transferred_from is null or cardinality(transferred_from) <= 20),
  transferred_to uuid[] check (transferred_to is null or cardinality(transferred_to) <= 20),
  event_at timestamptz not null,
  purchased_at timestamptz,
  expires_at timestamptz,
  received_at timestamptz not null default now(),
  -- Processing result, the only mutable columns (see trigger below).
  outcome text check (outcome is null or outcome ~ '^[a-z][a-z_]{1,47}$'),
  processed_at timestamptz,
  attempts int not null default 1 check (attempts >= 1)
);

create index billing_events_family_idx on company.billing_events (family_id, event_at desc);
create index billing_events_type_idx on company.billing_events (event_type, event_at desc);
create index billing_events_production_idx on company.billing_events (event_at desc) where environment = 'PRODUCTION';

alter table company.billing_events enable row level security;
revoke all on company.billing_events from public, anon, authenticated, service_role;

-- Ledger rows are immutable except for the processing columns.
create function company.billing_events_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op <> 'UPDATE' then
    perform company.raise_error('BILLING_LEDGER_IMMUTABLE');
  end if;
  if (to_jsonb(new) - 'outcome' - 'processed_at' - 'attempts')
     is distinct from (to_jsonb(old) - 'outcome' - 'processed_at' - 'attempts') then
    perform company.raise_error('BILLING_LEDGER_IMMUTABLE');
  end if;
  return new;
end;
$$;
create trigger billing_events_no_rewrite
  before update or delete on company.billing_events
  for each row execute function company.billing_events_guard();
create trigger billing_events_no_truncate
  before truncate on company.billing_events
  for each statement execute function company.billing_events_guard();

-- ---------------------------------------------------------------------------
-- Writer API for the revenuecat-webhook Edge Function (service_role only).
-- Lives in public because only exposed schemas are reachable over the Data
-- API; EXECUTE is granted to service_role alone.
-- ---------------------------------------------------------------------------

-- Insert one event. Returns true when new, false for a duplicate delivery
-- (the duplicate only bumps `attempts`).
create function public.record_billing_event(p_event jsonb)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_inserted boolean;
  v_uuid_re constant text := '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$';
begin
  if p_event is null or jsonb_typeof(p_event) <> 'object'
     or coalesce(p_event ->> 'event_id', '') = ''
     or coalesce(p_event ->> 'event_type', '') = ''
     or coalesce(p_event ->> 'event_at', '') = '' then
    perform company.raise_error('INVALID_INPUT');
  end if;

  insert into company.billing_events (
    event_id, event_type, family_id, environment, store, rc_product_id, billing_period, period_type,
    transaction_id, original_transaction_id, currency, price_usd, price_in_purchased_currency,
    tax_percentage, commission_percentage, renewal_number, is_trial_conversion, cancel_reason,
    expiration_reason, country_code, transferred_from, transferred_to, event_at, purchased_at, expires_at
  )
  values (
    p_event ->> 'event_id',
    p_event ->> 'event_type',
    case when (p_event ->> 'family_id') ~ v_uuid_re then (p_event ->> 'family_id')::uuid end,
    -- Never default to PRODUCTION: an unknown environment fails the insert, so
    -- test money can never be counted as revenue.
    case upper(p_event ->> 'environment') when 'SANDBOX' then 'SANDBOX' when 'PRODUCTION' then 'PRODUCTION' end,
    nullif(p_event ->> 'store', ''),
    nullif(p_event ->> 'rc_product_id', ''),
    nullif(p_event ->> 'billing_period', ''),
    nullif(p_event ->> 'period_type', ''),
    nullif(p_event ->> 'transaction_id', ''),
    nullif(p_event ->> 'original_transaction_id', ''),
    nullif(upper(p_event ->> 'currency'), ''),
    (p_event ->> 'price_usd')::numeric,
    (p_event ->> 'price_in_purchased_currency')::numeric,
    (p_event ->> 'tax_percentage')::numeric,
    (p_event ->> 'commission_percentage')::numeric,
    (p_event ->> 'renewal_number')::int,
    (p_event ->> 'is_trial_conversion')::boolean,
    nullif(p_event ->> 'cancel_reason', ''),
    nullif(p_event ->> 'expiration_reason', ''),
    nullif(upper(p_event ->> 'country_code'), ''),
    (select array_agg(v::uuid) from jsonb_array_elements_text(coalesce(p_event -> 'transferred_from', '[]')) v where v ~ v_uuid_re),
    (select array_agg(v::uuid) from jsonb_array_elements_text(coalesce(p_event -> 'transferred_to', '[]')) v where v ~ v_uuid_re),
    (p_event ->> 'event_at')::timestamptz,
    (p_event ->> 'purchased_at')::timestamptz,
    (p_event ->> 'expires_at')::timestamptz
  )
  on conflict (event_id) do nothing
  returning true into v_inserted;

  if v_inserted is null then
    update company.billing_events set attempts = attempts + 1 where event_id = p_event ->> 'event_id';
    return false;
  end if;
  return true;
end;
$$;

create function public.mark_billing_event(p_event_id text, p_outcome text)
returns void
language sql
security definer
set search_path = ''
as $$
  update company.billing_events
    set outcome = p_outcome, processed_at = now()
    where event_id = p_event_id;
$$;

revoke execute on function public.record_billing_event(jsonb), public.mark_billing_event(text, text)
  from public, anon, authenticated;
grant execute on function public.record_billing_event(jsonb), public.mark_billing_event(text, text)
  to service_role;
revoke execute on function company.billing_events_guard() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Console: ledger health (counts only, no money). Lets the owner confirm that
-- webhooks arrive before any revenue figure is shown.
-- ---------------------------------------------------------------------------
create function console_api.billing_ledger_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform company.require_role(array['OWNER', 'ADMIN', 'FINANCE', 'VIEWER']::company.admin_role[]);
  return jsonb_build_object(
    'production_events', (select count(*) from company.billing_events where environment = 'PRODUCTION'),
    'sandbox_events', (select count(*) from company.billing_events where environment = 'SANDBOX'),
    'last_event_at', (select max(event_at) from company.billing_events),
    'last_production_event_at', (select max(event_at) from company.billing_events where environment = 'PRODUCTION'),
    'last_received_at', (select max(received_at) from company.billing_events),
    'unprocessed_events', (select count(*) from company.billing_events where processed_at is null),
    'production_by_type', coalesce((
      select jsonb_object_agg(event_type, n)
      from (select event_type, count(*) as n from company.billing_events
            where environment = 'PRODUCTION' group by event_type) t
    ), '{}'::jsonb)
  );
end;
$$;

revoke execute on function console_api.billing_ledger_status() from public, anon, authenticated;
grant execute on function console_api.billing_ledger_status() to authenticated;
