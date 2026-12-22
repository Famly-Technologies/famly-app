-- Behavioural smoke tests for console analytics, finance, targets and reports
-- (migrations 20261219000200 and 20261219000300). Runs after billing_smoke.sql
-- on the app data left by smoke.sql. OWNER is 00000000-…-a1.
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

-- Extra admins for role checks.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000b1', 'finance2@test.local'),
  ('00000000-0000-0000-0000-0000000000b2', 'viewer2@test.local');
insert into company.admin_users (user_id, role) values
  ('00000000-0000-0000-0000-0000000000b1', 'FINANCE'),
  ('00000000-0000-0000-0000-0000000000b2', 'VIEWER');

-- A production purchase and refund in the current month (MYR), plus a USD
-- purchase that must be excluded and a cancellation repeating the price.
set role service_role;
select public.record_billing_event(jsonb_build_object('event_id', 'an_buy', 'event_type', 'INITIAL_PURCHASE',
  'environment', 'PRODUCTION', 'store', 'RC_BILLING', 'currency', 'MYR', 'price_in_purchased_currency', 12.9,
  'commission_percentage', 0.1, 'tax_percentage', 0.08, 'event_at', now() - interval '1 minute'));
select public.record_billing_event(jsonb_build_object('event_id', 'an_cancel', 'event_type', 'CANCELLATION',
  'environment', 'PRODUCTION', 'currency', 'MYR', 'price_in_purchased_currency', 12.9, 'event_at', now() - interval '1 minute'));
select public.record_billing_event(jsonb_build_object('event_id', 'an_usd', 'event_type', 'RENEWAL',
  'environment', 'PRODUCTION', 'currency', 'USD', 'price_in_purchased_currency', 5, 'event_at', now() - interval '1 minute'));
select public.record_billing_event(jsonb_build_object('event_id', 'an_sbx', 'event_type', 'RENEWAL',
  'environment', 'SANDBOX', 'currency', 'MYR', 'price_in_purchased_currency', 500, 'event_at', now() - interval '1 minute'));
reset role;

select count(*) as n_profiles from public.profiles \gset
select count(*) as n_families from public.families \gset

-- ---------- access ----------
set role anon;
select pg_temp.expect_error('select console_api.kpi_overview()', 'permission denied');
reset role;
set role authenticated;
select pg_temp.as_admin('00000000-0000-0000-0000-0000000000a4');
select pg_temp.expect_error('select console_api.kpi_overview()', 'FORBIDDEN');
select pg_temp.expect_error($$select console_api.growth_series('month', 3)$$, 'FORBIDDEN');
select pg_temp.as_admin('00000000-0000-0000-0000-0000000000a1', 'aal1');
select pg_temp.expect_error('select console_api.kpi_overview()', 'MFA_REQUIRED');
reset role;

-- ---------- analytics as OWNER ----------
set role authenticated;
select pg_temp.as_admin('00000000-0000-0000-0000-0000000000a1');
select pg_temp.check((select (k ->> 'users_total')::int = :n_profiles
                        and (k ->> 'families_total')::int = :n_families
                        and (k ->> 'cash_collected_30d_sen')::bigint = 1290
                        and k ? 'mrr_sen' and k ? 'active_users_30d'
                      from (select console_api.kpi_overview() k) x), 'kpi overview counts, MYR purchases only');
reset role;
select pg_temp.check((select count(*) = 1 from company.metric_snapshots), 'dashboard view records one snapshot per day');

set role authenticated;
select pg_temp.as_admin('00000000-0000-0000-0000-0000000000a1');
select pg_temp.check((select jsonb_array_length(g) = 6
                         and (g -> 5 ->> 'users_total')::int = :n_profiles
                         and (g -> 5 ->> 'active_families')::int >= 1
                      from (select console_api.growth_series('month', 6) g) x), 'monthly growth series');
select pg_temp.check((select jsonb_array_length(console_api.growth_series('day', 30)) = 30), 'daily growth series');
select pg_temp.expect_error($$select console_api.growth_series('year', 3)$$, 'INVALID_INPUT');
select pg_temp.expect_error($$select console_api.growth_series('day', 1000)$$, 'INVALID_INPUT');

select pg_temp.check((select (r -> -1 ->> 'gross_sen')::bigint = 1290 and (r -> -1 ->> 'store_fees_sen')::bigint = 129
                         and (r -> -1 ->> 'tax_sen')::bigint = 103 and (r -> -1 ->> 'excluded_events')::int = 1
                         and (r -> -1 ->> 'purchases')::int = 1
                      from (select console_api.revenue_series('month', 3) r) x), 'revenue: cancellation not double counted, USD and sandbox excluded');

select pg_temp.check((select (s ->> 'families_total')::int = :n_families
                         and jsonb_typeof(s -> 'by_state') = 'array' and jsonb_array_length(s -> 'price_list') = 2
                      from (select console_api.subscription_breakdown() s) x), 'subscription breakdown');
select pg_temp.check((select (a -> 'funnel' ->> 'signed_up')::int = :n_profiles
                      from (select console_api.audience_breakdown() a) x), 'audience funnel');
select pg_temp.check((select jsonb_typeof(u -> 'features') = 'array' and (u ->> 'days')::int = 30
                         and not (u::text ilike '%message%')
                      from (select console_api.product_usage(30) u) x), 'product usage aggregates, no feedback text');
select pg_temp.check((select jsonb_array_length(console_api.metric_history(30)) = 1), 'metric history');

-- ---------- finance as FINANCE ----------
select pg_temp.as_admin('00000000-0000-0000-0000-0000000000b1');
select (console_api.profit_loss(1) -> 0) as pl0 \gset
select console_api.create_finance_entry('EXPENSE', 'HOSTING', ' Supabase Pro ', 'Supabase', 10000, current_date, 'INV-1', null,
                                        '203.0.113.9', 'test') as exp_id \gset
select console_api.create_finance_entry('INCOME', 'GRANT', 'Startup grant', null, 50000, current_date) as inc_id \gset
select console_api.save_operational_cost(null, 'Apple developer', 'SOFTWARE', 'Apple', 46000, 'YEARLY',
                                         (date_trunc('month', current_date) - interval '2 months')::date, null) as cost_id \gset
select pg_temp.expect_error($$select console_api.create_finance_entry('EXPENSE', 'GRANT', 'x', null, 100, current_date)$$, 'INVALID_INPUT');
select pg_temp.expect_error($$select console_api.create_finance_entry('EXPENSE', 'HOSTING', '  ', null, 100, current_date)$$, 'INVALID_INPUT');
select pg_temp.expect_error($$select console_api.create_finance_entry('EXPENSE', 'HOSTING', 'x', null, 0, current_date)$$, 'INVALID_INPUT');
select pg_temp.expect_error($$select console_api.save_operational_cost(null, 'x', 'SOFTWARE', null, 100, 'WEEKLY', current_date, null)$$, 'INVALID_INPUT');

select pg_temp.check((select (pl ->> 'expenses_sen')::bigint - (:'pl0'::jsonb ->> 'expenses_sen')::bigint = 10000
                         and (pl ->> 'other_income_sen')::bigint - (:'pl0'::jsonb ->> 'other_income_sen')::bigint = 50000
                         and (pl ->> 'operational_costs_sen')::bigint - (:'pl0'::jsonb ->> 'operational_costs_sen')::bigint = 3833
                         and (pl ->> 'subscription_net_sen')::bigint = 1290 - 129 - 103
                         and (pl ->> 'net_profit_sen')::bigint = (pl ->> 'total_income_sen')::bigint - (pl ->> 'total_costs_sen')::bigint
                         and (pl -> 'costs_by_category' ->> 'HOSTING')::bigint >= 10000
                      from (select console_api.profit_loss(1) -> 0 as pl) x), 'P&L adds entries, yearly cost / 12, net subscription revenue');

select console_api.update_finance_entry(:exp_id, 'HOSTING', 'Supabase Pro', 'Supabase', 12000, current_date);
select console_api.void_finance_entry(:inc_id, 'Entered twice');
select pg_temp.expect_error(format('select console_api.void_finance_entry(%s, %L)', :inc_id, 'again'), 'ENTRY_VOIDED');
select pg_temp.expect_error(format('select console_api.update_finance_entry(%s, %L, %L, null, 1, current_date)', :inc_id, 'GRANT', 'x'), 'ENTRY_VOIDED');
select pg_temp.expect_error(format('select console_api.void_finance_entry(%s, %L)', :exp_id, 'x'), 'INVALID_INPUT');
select pg_temp.check((select count(*) = 1 from console_api.list_finance_entries('INCOME', current_date - 1, current_date + 1, true)
                      where voided_at is not null and void_reason = 'Entered twice'), 'voided entry kept with reason');
select pg_temp.check((select count(*) = 0 from console_api.list_finance_entries('INCOME', current_date - 1, current_date + 1, false)),
                     'voided entries hidden by default');
select pg_temp.check((select description = 'Supabase Pro' and amount_sen = 12000 and created_by_email = 'finance2@test.local'
                      from console_api.list_finance_entries('EXPENSE', current_date - 1, current_date + 1)), 'entry updated and trimmed');
select pg_temp.check((select monthly_sen = 3833 and active from console_api.list_operational_costs() where id = :cost_id), 'cost monthly equivalent');
select console_api.save_operational_cost(:cost_id, 'Apple developer', 'SOFTWARE', 'Apple', 46000, 'YEARLY',
                                         (date_trunc('month', current_date) - interval '2 months')::date, current_date - 1);
select pg_temp.check((select not active from console_api.list_operational_costs() where id = :cost_id), 'cost ended');
select pg_temp.expect_error($$select console_api.set_target('NEW_USERS', '2026-12', 10)$$, 'FORBIDDEN');
reset role;

select pg_temp.check((select count(*) = 5 from company.admin_audit_logs
                      where action in ('finance.entry_created', 'finance.entry_updated', 'finance.entry_voided', 'finance.cost_created')
                        and actor_id = '00000000-0000-0000-0000-0000000000b1'), 'finance actions audited');
select pg_temp.check((select ip = '203.0.113.9' from company.admin_audit_logs where action = 'finance.entry_created'
                      and entity_id = :'exp_id'), 'audit keeps request IP');
select pg_temp.expect_error('delete from company.finance_entries', 'RECORD_NOT_DELETABLE');
select pg_temp.expect_error('truncate company.operational_costs', 'RECORD_NOT_DELETABLE');

-- ---------- VIEWER: analytics yes, finance no ----------
set role authenticated;
select pg_temp.as_admin('00000000-0000-0000-0000-0000000000b2');
select pg_temp.check((select (console_api.kpi_overview() ->> 'users_total') is not null), 'viewer sees analytics');
select pg_temp.expect_error('select console_api.profit_loss(3)', 'FORBIDDEN');
select pg_temp.expect_error($$select * from console_api.list_finance_entries('EXPENSE', current_date - 1, current_date)$$, 'FORBIDDEN');
select pg_temp.expect_error($$select console_api.create_finance_entry('EXPENSE', 'HOSTING', 'x', null, 1, current_date)$$, 'FORBIDDEN');
select pg_temp.expect_error('select * from console_api.list_operational_costs()', 'FORBIDDEN');
select pg_temp.check((select not (r -> 'actuals' ? 'NET_PROFIT_SEN') and r -> 'pl' = 'null'::jsonb
                      from (select console_api.monthly_report(to_char(current_date, 'YYYY-MM')) r) x), 'viewer report has no finance');

-- ---------- targets as OWNER ----------
select pg_temp.as_admin('00000000-0000-0000-0000-0000000000a1');
select console_api.set_target('NEW_USERS', to_char(current_date, 'YYYY-MM'), 50, 'Launch month');
select console_api.set_target('NEW_USERS', to_char(current_date, 'YYYY-MM'), 60);
select console_api.set_target('NET_PROFIT_SEN', to_char(current_date, 'YYYY-MM'), -100000);
select pg_temp.expect_error($$select console_api.set_target('NEW_USERS', '2026-13', 1)$$, 'INVALID_INPUT');
select pg_temp.expect_error($$select console_api.set_target('BOGUS', '2026-12', 1)$$, 'INVALID_INPUT');
select pg_temp.expect_error($$select console_api.set_target('NEW_USERS', '2026-12', -1)$$, 'INVALID_INPUT');
select pg_temp.check((select jsonb_array_length(t -> 'targets') = 2 and (t -> 'targets' -> 0 ->> 'target_value')::bigint = -100000
                         and (t -> 'actuals' ->> 'NEW_USERS') is not null and (t -> 'actuals' ->> 'PAID_PLUS') is not null
                      from (select console_api.list_targets(to_char(current_date, 'YYYY-MM')) t) x), 'targets with live actuals');
select pg_temp.check((select (t -> 'actuals' ->> 'PAID_PLUS') is null
                      from (select console_api.list_targets('2025-01') t) x), 'no snapshot -> no invented history');
select pg_temp.as_admin('00000000-0000-0000-0000-0000000000b2');
select pg_temp.check((select jsonb_array_length(t -> 'targets') = 1
                      from (select console_api.list_targets(to_char(current_date, 'YYYY-MM')) t) x), 'viewer cannot see financial targets');
select pg_temp.as_admin('00000000-0000-0000-0000-0000000000a1');
select console_api.remove_target('NET_PROFIT_SEN', to_char(current_date, 'YYYY-MM'));
select pg_temp.expect_error($$select console_api.remove_target('NET_PROFIT_SEN', to_char(current_date, 'YYYY-MM'))$$, 'NOT_FOUND');

-- ---------- monthly report as OWNER ----------
select pg_temp.check((select r -> 'pl' ->> 'month' = to_char(date_trunc('month', current_date), 'YYYY-MM-DD')
                         and (r ->> 'is_partial')::boolean and jsonb_array_length(r -> 'targets') = 1
                         and r -> 'actuals' ? 'NET_PROFIT_SEN'
                      from (select console_api.monthly_report(to_char(current_date, 'YYYY-MM')) r) x), 'owner monthly report');
select pg_temp.expect_error($$select console_api.monthly_report('2999-01')$$, 'INVALID_INPUT');
reset role;

select pg_temp.check((select count(*) = 4 from company.admin_audit_logs where action in ('target.set', 'target.removed')), 'targets audited');
select pg_temp.check((select bool_and(not has_table_privilege('authenticated', c.oid, 'select')
                               and not has_table_privilege('service_role', c.oid, 'select'))
                      from pg_class c join pg_namespace n on n.oid = c.relnamespace
                      where n.nspname = 'company' and c.relkind = 'r'), 'no table grants on company tables');
select pg_temp.check((select bool_and(not has_function_privilege('authenticated', p.oid, 'execute'))
                      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                      where n.nspname = 'company'), 'company functions not executable by authenticated');
select pg_temp.check((select bool_and(not has_function_privilege('anon', p.oid, 'execute'))
                      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                      where n.nspname = 'console_api'), 'console_api not executable by anon');

\echo 'ALL ANALYTICS SMOKE TESTS PASSED'
