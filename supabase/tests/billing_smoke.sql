-- Behavioural smoke tests for the billing ledger (migration 20261219000100).
-- Runs after console_smoke.sql (reuses its OWNER 00000000-…-a1).
\set ON_ERROR_STOP on
set client_min_messages = warning;

create function pg_temp.as_admin(p uuid, p_aal text default 'aal2') returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(p::text, ''), false);
  perform set_config('request.jwt.claims',
    case when p is null then '' else jsonb_build_object('sub', p, 'aal', p_aal, 'role', 'authenticated')::text end, false);
end $$;

create function pg_temp.expect_error(p_sql text, p_code text) returns void language plpgsql as $$
declare
  v_failed boolean := false;
begin
  begin
    execute p_sql;
  exception when others then
    v_failed := true;
    if sqlerrm not like '%' || p_code || '%' then
      raise exception 'expected error % but got: % (%)', p_code, sqlerrm, p_sql;
    end if;
  end;
  -- Outside the handler, so an unexpected success can never be swallowed.
  if not v_failed then
    raise exception 'expected error % but statement succeeded: %', p_code, p_sql;
  end if;
end $$;

create function pg_temp.check(p_ok boolean, p_msg text) returns void language plpgsql as $$
begin
  if not coalesce(p_ok, false) then raise exception 'CHECK FAILED: %', p_msg; end if;
end $$;

grant execute on all functions in schema pg_temp to authenticated, anon, service_role;

-- ---------- writer API is service_role only ----------
set role anon;
select pg_temp.expect_error($$select public.record_billing_event('{}')$$, 'permission denied');
reset role;
set role authenticated;
select pg_temp.as_admin('00000000-0000-0000-0000-0000000000a1');
select pg_temp.expect_error($$select public.record_billing_event('{}')$$, 'permission denied');
select pg_temp.expect_error($$select public.mark_billing_event('x', 'applied')$$, 'permission denied');
reset role;

set role service_role;
select pg_temp.expect_error('select * from company.billing_events', 'permission denied');

select pg_temp.check(public.record_billing_event($j${
  "event_id": "evt_1", "event_type": "INITIAL_PURCHASE", "family_id": "11111111-1111-1111-1111-111111111111",
  "environment": "PRODUCTION", "store": "RC_BILLING", "rc_product_id": "famly_plus_yearly", "billing_period": "YEARLY",
  "period_type": "NORMAL", "transaction_id": "tx_1", "original_transaction_id": "tx_1", "currency": "myr",
  "price_usd": 21.5, "price_in_purchased_currency": 99.9, "tax_percentage": 0.08, "commission_percentage": 0.05,
  "renewal_number": 1, "country_code": "my", "event_at": "2025-06-19T01:00:00Z", "purchased_at": "2025-06-19T00:59:00Z",
  "expires_at": "2026-06-19T00:59:00Z"
}$j$::jsonb), 'new event inserted');
select pg_temp.check(not public.record_billing_event($j${
  "event_id": "evt_1", "event_type": "INITIAL_PURCHASE", "environment": "PRODUCTION", "event_at": "2025-06-19T01:00:00Z"
}$j$::jsonb), 'duplicate delivery is ignored');

select public.record_billing_event($j${
  "event_id": "evt_refund", "event_type": "CANCELLATION", "family_id": "11111111-1111-1111-1111-111111111111",
  "environment": "PRODUCTION", "cancel_reason": "CUSTOMER_SUPPORT", "currency": "MYR",
  "price_in_purchased_currency": -99.9, "price_usd": -21.5, "event_at": "2025-06-20T01:00:00Z"
}$j$::jsonb);
select public.record_billing_event($j${
  "event_id": "evt_sbx", "event_type": "RENEWAL", "family_id": "not-a-uuid", "environment": "sandbox",
  "transferred_to": ["22222222-2222-2222-2222-222222222222", "$RCAnonymousID:abc"], "event_at": "2025-06-19T02:00:00Z"
}$j$::jsonb);
select pg_temp.expect_error($$select public.record_billing_event('{"event_id":"evt_x","event_type":"RENEWAL","event_at":"2025-06-19T02:00:00Z"}')$$, 'environment');
select pg_temp.expect_error($$select public.record_billing_event('{"event_id":"evt_y","event_type":"RENEWAL","environment":"STAGING","event_at":"2025-06-19T02:00:00Z"}')$$, 'environment');
select pg_temp.expect_error($$select public.record_billing_event('{"event_type":"RENEWAL","environment":"PRODUCTION","event_at":"2025-06-19T02:00:00Z"}')$$, 'INVALID_INPUT');
select public.mark_billing_event('evt_1', 'applied');
reset role;

-- ---------- stored values ----------
select pg_temp.check((select attempts = 2 and outcome = 'applied' and processed_at is not null and currency = 'MYR'
                         and country_code = 'MY' and price_in_purchased_currency = 99.9 and environment = 'PRODUCTION'
                      from company.billing_events where event_id = 'evt_1'), 'event fields and processing stored');
select pg_temp.check((select price_in_purchased_currency < 0 and cancel_reason = 'CUSTOMER_SUPPORT'
                      from company.billing_events where event_id = 'evt_refund'), 'refund stored as negative amount');
select pg_temp.check((select family_id is null and environment = 'SANDBOX'
                         and transferred_to = array['22222222-2222-2222-2222-222222222222']::uuid[]
                      from company.billing_events where event_id = 'evt_sbx'), 'non-UUID ids dropped, sandbox kept apart');

-- ---------- ledger is append-only ----------
select pg_temp.expect_error($$update company.billing_events set price_usd = 0 where event_id = 'evt_1'$$, 'BILLING_LEDGER_IMMUTABLE');
select pg_temp.expect_error($$update company.billing_events set environment = 'SANDBOX' where event_id = 'evt_1'$$, 'BILLING_LEDGER_IMMUTABLE');
select pg_temp.expect_error($$delete from company.billing_events$$, 'BILLING_LEDGER_IMMUTABLE');
select pg_temp.expect_error($$truncate company.billing_events$$, 'BILLING_LEDGER_IMMUTABLE');

-- ---------- console status ----------
set role authenticated;
select pg_temp.as_admin('00000000-0000-0000-0000-0000000000a1');
select pg_temp.check((select (s ->> 'production_events')::int = 2 and (s ->> 'sandbox_events')::int = 1
                         and (s ->> 'unprocessed_events')::int = 2
                         and (s -> 'production_by_type' ->> 'CANCELLATION')::int = 1
                      from (select console_api.billing_ledger_status() as s) x), 'ledger status for owner');
select pg_temp.as_admin('00000000-0000-0000-0000-0000000000a1', 'aal1');
select pg_temp.expect_error('select console_api.billing_ledger_status()', 'MFA_REQUIRED');
select pg_temp.as_admin('00000000-0000-0000-0000-0000000000a4');
select pg_temp.expect_error('select console_api.billing_ledger_status()', 'FORBIDDEN');
reset role;

\echo 'ALL BILLING SMOKE TESTS PASSED'
