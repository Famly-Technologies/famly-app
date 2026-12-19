-- =============================================================================
-- Famly Business Console :: Phase 5 analytics
--
-- Read-only, aggregate-only analytics over the Famly app tables. Every function
-- returns counts or sums; none returns a user's name, email, message text or a
-- family's own money. Families' wallets, bills and expenses are counted as
-- product usage only, never summed: that money belongs to the families, not to
-- Famly.
--
-- Definitions (shown in the console next to each figure):
--   active user / family  did something in the app in the window: created a
--                         transaction, expense, bill, payment, budget, shopping
--                         item, calendar event or savings entry, or produced a
--                         family activity log entry
--   paid Plus             public.subscriptions plan PLUS, status ACTIVE or GRACE,
--                         provider REVENUECAT (MOCK grants are excluded)
--   MRR (estimate)        paid Plus families x list price, yearly / 12
--   cash collected        billing ledger, PRODUCTION, MYR, purchases + renewals,
--                         minus refunds; store fees and tax are RevenueCat
--                         estimates
-- =============================================================================

-- ---------- list prices (MRR estimate) ----------
create table company.plan_prices (
  rc_product_id text primary key check (rc_product_id ~ '^[a-z0-9_.]{1,64}$'),
  product_id text not null default 'famly' references company.products (id),
  billing_period text not null check (billing_period in ('MONTHLY', 'YEARLY')),
  price_sen bigint not null check (price_sen > 0),
  currency char(3) not null default 'MYR' check (currency = 'MYR'),
  unique (product_id, billing_period)
);
insert into company.plan_prices (rc_product_id, billing_period, price_sen) values
  ('famly_plus_monthly', 'MONTHLY', 1290),
  ('famly_plus_yearly', 'YEARLY', 9990);

-- ---------- daily snapshots of point-in-time metrics ----------
-- Subscriber counts and MRR are states, not events, so history only exists
-- from the day it is recorded. A row is written (or refreshed) the first time
-- the console dashboard is opened each day.
create table company.metric_snapshots (
  day date primary key,
  users_total int not null,
  families_total int not null,
  paid_plus int not null,
  plus_grace int not null,
  mrr_sen bigint not null,
  active_families_30d int not null,
  recorded_at timestamptz not null default now()
);

alter table company.plan_prices enable row level security;
alter table company.metric_snapshots enable row level security;
revoke all on company.plan_prices, company.metric_snapshots from public, anon, authenticated, service_role;

-- ---------- helpers ----------
create function company.tz()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select timezone from company.company_profile limit 1), 'Asia/Kuala_Lumpur');
$$;

-- The last p_count calendar periods (day / week / month) in the company
-- timezone, oldest first. period_end is exclusive.
create function company.periods(p_grain text, p_count int)
returns table (period date, period_start timestamptz, period_end timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_tz text := company.tz();
  v_step interval;
  v_current timestamp;
begin
  if p_grain not in ('day', 'week', 'month') then
    perform company.raise_error('INVALID_INPUT');
  end if;
  if p_count is null or p_count < 1
     or p_count > (case p_grain when 'day' then 366 when 'week' then 104 else 60 end) then
    perform company.raise_error('INVALID_INPUT');
  end if;
  v_step := ('1 ' || p_grain)::interval;
  v_current := date_trunc(p_grain, now() at time zone v_tz);
  return query
    select (v_current - g * v_step)::date,
           (v_current - g * v_step) at time zone v_tz,
           (v_current - (g - 1) * v_step) at time zone v_tz
    from generate_series(p_count - 1, 0, -1) as g;
end;
$$;

-- Every product action in a time window, from the app's own tables.
create function company.usage_events(p_from timestamptz, p_to timestamptz)
returns table (feature text, family_id uuid, user_id uuid, created_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select 'wallet', t.family_id, t.created_by, t.created_at from public.wallet_transactions t where t.created_at >= p_from and t.created_at < p_to
  union all
  select 'split_expenses', t.family_id, t.created_by, t.created_at from public.expenses t where t.created_at >= p_from and t.created_at < p_to
  union all
  select 'bills', t.family_id, t.created_by, t.created_at from public.bills t where t.created_at >= p_from and t.created_at < p_to
  union all
  select 'bill_payments', t.family_id, null::uuid, t.created_at from public.bill_payments t where t.created_at >= p_from and t.created_at < p_to
  union all
  select 'budgets', t.family_id, t.created_by, t.created_at from public.budgets t where t.created_at >= p_from and t.created_at < p_to
  union all
  select 'shopping', t.family_id, t.created_by, t.created_at from public.shopping_items t where t.created_at >= p_from and t.created_at < p_to
  union all
  select 'calendar', t.family_id, t.created_by, t.created_at from public.calendar_events t where t.created_at >= p_from and t.created_at < p_to
  union all
  select 'savings_goals', t.family_id, t.created_by, t.created_at from public.savings_goal_entries t where t.created_at >= p_from and t.created_at < p_to
  union all
  select 'invitations', t.family_id, t.created_by, t.created_at from public.family_invitations t where t.created_at >= p_from and t.created_at < p_to
  union all
  select 'activity', t.family_id, t.actor_id, t.created_at from public.family_activity_logs t where t.created_at >= p_from and t.created_at < p_to;
$$;

-- Subscription revenue lines from the billing ledger (PRODUCTION, MYR only).
-- Positive amounts count only for purchase and renewal events, so a
-- cancellation that repeats the original price is never counted twice;
-- negative amounts (refunds) count from any event.
create function company.revenue_lines(p_from timestamptz, p_to timestamptz)
returns table (event_type text, amount_sen bigint, fee_sen bigint, tax_sen bigint, event_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select e.event_type,
         round(e.price_in_purchased_currency * 100)::bigint,
         case when e.price_in_purchased_currency > 0
              then round(e.price_in_purchased_currency * coalesce(e.commission_percentage, 0) * 100)::bigint else 0 end,
         case when e.price_in_purchased_currency > 0
              then round(e.price_in_purchased_currency * coalesce(e.tax_percentage, 0) * 100)::bigint else 0 end,
         e.event_at
  from company.billing_events e
  where e.environment = 'PRODUCTION'
    and e.currency = 'MYR'
    and coalesce(e.store, '') not in ('TEST_STORE', 'PROMOTIONAL')
    and e.event_at >= p_from and e.event_at < p_to
    and e.price_in_purchased_currency is not null
    and (e.price_in_purchased_currency < 0
         or (e.price_in_purchased_currency > 0 and e.event_type in ('INITIAL_PURCHASE', 'RENEWAL', 'NON_RENEWING_PURCHASE')));
$$;

-- Current paid Plus state and MRR estimate.
create function company.plus_state()
returns table (paid_plus int, plus_grace int, plus_monthly int, plus_yearly int, cancelling int, mrr_sen bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::int,
         count(*) filter (where s.status = 'GRACE')::int,
         count(*) filter (where s.billing_period = 'MONTHLY')::int,
         count(*) filter (where s.billing_period = 'YEARLY')::int,
         count(*) filter (where not s.will_renew)::int,
         coalesce(round(sum(case p.billing_period when 'YEARLY' then p.price_sen / 12.0 else p.price_sen end)), 0)::bigint
  from public.subscriptions s
  left join company.plan_prices p on p.billing_period = s.billing_period::text
  where s.plan = 'PLUS' and s.status in ('ACTIVE', 'GRACE') and s.provider = 'REVENUECAT';
$$;

-- ---------------------------------------------------------------------------
-- console_api (all admin roles, MFA required)
-- ---------------------------------------------------------------------------

create function console_api.kpi_overview()
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := now();
  v_plus record;
  v_users int;
  v_families int;
  v_active30 int;
  v_result jsonb;
begin
  perform company.require_role(array['OWNER', 'ADMIN', 'FINANCE', 'VIEWER']::company.admin_role[]);

  select * into v_plus from company.plus_state();
  select count(*) into v_users from public.profiles;
  select count(*) into v_families from public.families;
  select count(distinct family_id) into v_active30 from company.usage_events(v_now - interval '30 days', v_now);

  v_result := jsonb_build_object(
    'as_of', v_now,
    'users_total', v_users,
    'users_new_30d', (select count(*) from public.profiles where created_at >= v_now - interval '30 days'),
    'users_new_prev_30d', (select count(*) from public.profiles
                           where created_at >= v_now - interval '60 days' and created_at < v_now - interval '30 days'),
    'users_onboarded', (select count(*) from public.profiles where onboarded_at is not null),
    'active_users_7d', (select count(*) from auth.users where last_sign_in_at >= v_now - interval '7 days'),
    'active_users_30d', (select count(*) from auth.users where last_sign_in_at >= v_now - interval '30 days'),
    'families_total', v_families,
    'families_new_30d', (select count(*) from public.families where created_at >= v_now - interval '30 days'),
    'families_new_prev_30d', (select count(*) from public.families
                              where created_at >= v_now - interval '60 days' and created_at < v_now - interval '30 days'),
    'active_families_30d', v_active30,
    'active_families_prev_30d', (select count(distinct family_id)
                                 from company.usage_events(v_now - interval '60 days', v_now - interval '30 days')),
    'paid_plus', v_plus.paid_plus,
    'plus_grace', v_plus.plus_grace,
    'plus_cancelling', v_plus.cancelling,
    'mrr_sen', v_plus.mrr_sen,
    'arr_sen', v_plus.mrr_sen * 12,
    'mock_plus', (select count(*) from public.subscriptions where plan = 'PLUS' and provider = 'MOCK'),
    'cash_collected_30d_sen', (select coalesce(sum(amount_sen), 0) from company.revenue_lines(v_now - interval '30 days', v_now)),
    'cash_collected_prev_30d_sen', (select coalesce(sum(amount_sen), 0)
                                    from company.revenue_lines(v_now - interval '60 days', v_now - interval '30 days')),
    'ledger_production_events', (select count(*) from company.billing_events where environment = 'PRODUCTION'),
    'snapshot_days', (select count(*) from company.metric_snapshots)
  );

  insert into company.metric_snapshots as m (day, users_total, families_total, paid_plus, plus_grace, mrr_sen, active_families_30d)
  values ((v_now at time zone company.tz())::date, v_users, v_families, v_plus.paid_plus, v_plus.plus_grace, v_plus.mrr_sen, v_active30)
  on conflict (day) do update
    set users_total = excluded.users_total, families_total = excluded.families_total, paid_plus = excluded.paid_plus,
        plus_grace = excluded.plus_grace, mrr_sen = excluded.mrr_sen,
        active_families_30d = excluded.active_families_30d, recorded_at = now();

  return v_result;
end;
$$;

-- Users, families and activity per period.
create function console_api.growth_series(p_grain text default 'month', p_count int default 12)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform company.require_role(array['OWNER', 'ADMIN', 'FINANCE', 'VIEWER']::company.admin_role[]);
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'period', p.period,
      'new_users', (select count(*) from public.profiles u where u.created_at >= p.period_start and u.created_at < p.period_end),
      'new_families', (select count(*) from public.families f where f.created_at >= p.period_start and f.created_at < p.period_end),
      'users_total', (select count(*) from public.profiles u where u.created_at < p.period_end),
      'families_total', (select count(*) from public.families f where f.created_at < p.period_end),
      'active_users', (select count(distinct e.user_id) from company.usage_events(p.period_start, p.period_end) e),
      'active_families', (select count(distinct e.family_id) from company.usage_events(p.period_start, p.period_end) e),
      'new_plus', (select count(*) from company.billing_events b
                   where b.environment = 'PRODUCTION' and b.event_type = 'INITIAL_PURCHASE'
                     and b.event_at >= p.period_start and b.event_at < p.period_end),
      'expirations', (select count(*) from company.billing_events b
                      where b.environment = 'PRODUCTION' and b.event_type = 'EXPIRATION'
                        and b.event_at >= p.period_start and b.event_at < p.period_end)
    ) order by p.period)
    from company.periods(p_grain, p_count) p
  ), '[]'::jsonb);
end;
$$;

-- Who the users and families are, in aggregate.
create function console_api.audience_breakdown()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := now();
begin
  perform company.require_role(array['OWNER', 'ADMIN', 'FINANCE', 'VIEWER']::company.admin_role[]);
  return jsonb_build_object(
    'languages', coalesce((select jsonb_object_agg(preferred_language, n)
                           from (select preferred_language, count(*) n from public.profiles group by 1) t), '{}'::jsonb),
    'funnel', jsonb_build_object(
      'signed_up', (select count(*) from public.profiles),
      'onboarded', (select count(*) from public.profiles where onboarded_at is not null),
      'in_family', (select count(distinct user_id) from public.family_members),
      'active_30d', (select count(distinct user_id) from company.usage_events(v_now - interval '30 days', v_now) where user_id is not null),
      'in_plus_family', (select count(distinct m.user_id) from public.family_members m
                         join public.subscriptions s on s.family_id = m.family_id
                         where s.plan = 'PLUS' and s.status in ('ACTIVE', 'GRACE') and s.provider = 'REVENUECAT')
    ),
    'family_sizes', coalesce((select jsonb_object_agg(size_bucket, n order by size_bucket)
                              from (select case when c >= 6 then '6+' else c::text end as size_bucket, count(*) n
                                    from (select f.id, count(m.user_id) c from public.families f
                                          left join public.family_members m on m.family_id = f.id group by f.id) x
                                    group by 1) t), '{}'::jsonb),
    'members_total', (select count(*) from public.family_members),
    'families_admins_only_finance', (select count(*) from public.families where finance_visibility = 'ADMINS_ONLY')
  );
end;
$$;

create function console_api.subscription_breakdown()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := now();
  v_plus record;
  v_families int;
begin
  perform company.require_role(array['OWNER', 'ADMIN', 'FINANCE', 'VIEWER']::company.admin_role[]);
  select * into v_plus from company.plus_state();
  select count(*) into v_families from public.families;
  return jsonb_build_object(
    'families_total', v_families,
    'paid_plus', v_plus.paid_plus,
    'plus_grace', v_plus.plus_grace,
    'plus_monthly', v_plus.plus_monthly,
    'plus_yearly', v_plus.plus_yearly,
    'plus_cancelling', v_plus.cancelling,
    'mrr_sen', v_plus.mrr_sen,
    'renewing_next_30d', (select count(*) from public.subscriptions
                          where plan = 'PLUS' and status in ('ACTIVE', 'GRACE') and provider = 'REVENUECAT' and will_renew
                            and current_period_end >= v_now and current_period_end < v_now + interval '30 days'),
    'expired_revenuecat', (select count(*) from public.subscriptions where provider = 'REVENUECAT' and status = 'EXPIRED'),
    'mock_plus', (select count(*) from public.subscriptions where plan = 'PLUS' and provider = 'MOCK'),
    'families_without_row', (select count(*) from public.families f
                             where not exists (select 1 from public.subscriptions s where s.family_id = f.id)),
    'by_state', coalesce((
      select jsonb_agg(jsonb_build_object('plan', plan, 'status', status, 'provider', provider,
                                          'billing_period', billing_period, 'families', n) order by n desc)
      from (select plan::text, status::text, provider::text, billing_period::text, count(*) n
            from public.subscriptions group by 1, 2, 3, 4) t), '[]'::jsonb),
    'ledger_30d', coalesce((
      select jsonb_object_agg(event_type, n)
      from (select event_type, count(*) n from company.billing_events
            where environment = 'PRODUCTION' and event_at >= v_now - interval '30 days' group by 1) t), '{}'::jsonb),
    'price_list', coalesce((select jsonb_agg(jsonb_build_object('rc_product_id', rc_product_id, 'billing_period', billing_period,
                                                                 'price_sen', price_sen) order by price_sen)
                            from company.plan_prices), '[]'::jsonb)
  );
end;
$$;

create function console_api.revenue_series(p_grain text default 'month', p_count int default 12)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform company.require_role(array['OWNER', 'ADMIN', 'FINANCE', 'VIEWER']::company.admin_role[]);
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'period', p.period,
      'gross_sen', coalesce(r.gross, 0),
      'refunds_sen', coalesce(r.refunds, 0),
      'store_fees_sen', coalesce(r.fees, 0),
      'tax_sen', coalesce(r.tax, 0),
      'net_sen', coalesce(r.gross, 0) - coalesce(r.refunds, 0) - coalesce(r.fees, 0) - coalesce(r.tax, 0),
      'purchases', coalesce(r.purchases, 0),
      'renewals', coalesce(r.renewals, 0),
      'refunds', coalesce(r.refund_count, 0),
      'excluded_events', (select count(*) from company.billing_events b
                          where b.environment = 'PRODUCTION' and b.price_in_purchased_currency is not null
                            and coalesce(b.currency, '') <> 'MYR'
                            and b.event_at >= p.period_start and b.event_at < p.period_end)
    ) order by p.period)
    from company.periods(p_grain, p_count) p
    left join lateral (
      select sum(l.amount_sen) filter (where l.amount_sen > 0) as gross,
             -sum(l.amount_sen) filter (where l.amount_sen < 0) as refunds,
             sum(l.fee_sen) as fees,
             sum(l.tax_sen) as tax,
             count(*) filter (where l.amount_sen > 0 and l.event_type in ('INITIAL_PURCHASE', 'NON_RENEWING_PURCHASE')) as purchases,
             count(*) filter (where l.amount_sen > 0 and l.event_type = 'RENEWAL') as renewals,
             count(*) filter (where l.amount_sen < 0) as refund_count
      from company.revenue_lines(p.period_start, p.period_end) l
    ) r on true
  ), '[]'::jsonb);
end;
$$;

create function console_api.metric_history(p_days int default 90)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform company.require_role(array['OWNER', 'ADMIN', 'FINANCE', 'VIEWER']::company.admin_role[]);
  if p_days is null or p_days < 1 or p_days > 730 then
    perform company.raise_error('INVALID_INPUT');
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('day', day, 'users_total', users_total, 'families_total', families_total,
                                        'paid_plus', paid_plus, 'plus_grace', plus_grace, 'mrr_sen', mrr_sen,
                                        'active_families_30d', active_families_30d) order by day)
    from company.metric_snapshots
    where day > (now() at time zone company.tz())::date - p_days
  ), '[]'::jsonb);
end;
$$;

create function console_api.product_usage(p_days int default 30)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := now();
  v_from timestamptz;
begin
  perform company.require_role(array['OWNER', 'ADMIN', 'FINANCE', 'VIEWER']::company.admin_role[]);
  if p_days is null or p_days < 1 or p_days > 365 then
    perform company.raise_error('INVALID_INPUT');
  end if;
  v_from := v_now - make_interval(days => p_days);
  return jsonb_build_object(
    'days', p_days,
    'families_total', (select count(*) from public.families),
    'features', coalesce((
      select jsonb_agg(jsonb_build_object('feature', feature, 'actions', actions, 'families', families, 'users', users,
                                          'actions_prev', coalesce(prev.actions_prev, 0)) order by actions desc)
      from (select feature, count(*) actions, count(distinct family_id) families, count(distinct user_id) users
            from company.usage_events(v_from, v_now) group by feature) cur
      left join (select feature as pf, count(*) actions_prev
                 from company.usage_events(v_from - make_interval(days => p_days), v_from) group by feature) prev
        on prev.pf = cur.feature), '[]'::jsonb),
    'top_actions', coalesce((
      select jsonb_agg(jsonb_build_object('action', action, 'count', n) order by n desc)
      from (select action, count(*) n from public.family_activity_logs where created_at >= v_from
            group by action order by n desc limit 12) t), '[]'::jsonb),
    'feedback', jsonb_build_object(
      'total', (select count(*) from public.app_feedback where created_at >= v_from),
      'by_category', coalesce((select jsonb_object_agg(category, n)
                               from (select category, count(*) n from public.app_feedback where created_at >= v_from group by 1) t),
                              '{}'::jsonb),
      'avg_rating', (select round(avg(rating), 2) from public.app_feedback where created_at >= v_from and rating is not null),
      'by_platform', coalesce((select jsonb_object_agg(coalesce(platform, 'unknown'), n)
                               from (select platform, count(*) n from public.app_feedback where created_at >= v_from group by 1) t),
                              '{}'::jsonb)
    )
  );
end;
$$;

-- ---------- privileges ----------
revoke execute on function company.tz(), company.periods(text, int), company.usage_events(timestamptz, timestamptz),
  company.revenue_lines(timestamptz, timestamptz), company.plus_state()
  from public, anon, authenticated, service_role;

revoke execute on function console_api.kpi_overview(), console_api.growth_series(text, int), console_api.audience_breakdown(),
  console_api.subscription_breakdown(), console_api.revenue_series(text, int), console_api.metric_history(int),
  console_api.product_usage(int)
  from public, anon, service_role;
grant execute on function console_api.kpi_overview(), console_api.growth_series(text, int), console_api.audience_breakdown(),
  console_api.subscription_breakdown(), console_api.revenue_series(text, int), console_api.metric_history(int),
  console_api.product_usage(int)
  to authenticated;
