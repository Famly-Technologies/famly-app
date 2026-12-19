-- =============================================================================
-- Famly Business Console :: Phase 6-7 company finance, targets and reports
--
-- These are Famly Technologies' OWN books (what the company spends and earns
-- to run the business). They never include money that families track in the
-- app: Famly does not hold customer money.
--
--   company.finance_entries     one-off expenses and other income (MYR, sen).
--                               Never deleted: an entry is voided with a reason.
--   company.operational_costs   recurring costs (hosting, software...). Counted
--                               automatically in every month they are active, so
--                               they must not also be entered as expenses.
--   company.kpi_targets         monthly targets per metric.
--
-- Subscription revenue is NOT entered by hand: it comes from the billing ledger
-- (company.billing_events). Income entries are other income only.
-- =============================================================================

create table company.finance_entries (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('EXPENSE', 'INCOME')),
  category text not null check (category ~ '^[A-Z][A-Z_]{1,31}$'),
  description text not null check (char_length(btrim(description)) between 1 and 200),
  counterparty text check (counterparty is null or char_length(counterparty) <= 120),
  amount_sen bigint not null check (amount_sen > 0 and amount_sen <= 10000000000),
  currency char(3) not null default 'MYR' check (currency = 'MYR'),
  entry_date date not null check (entry_date >= date '2020-01-01'),
  reference text check (reference is null or char_length(reference) <= 80),
  notes text check (notes is null or char_length(notes) <= 1000),
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_by uuid,
  updated_at timestamptz not null default now(),
  voided_at timestamptz,
  voided_by uuid,
  void_reason text check (void_reason is null or char_length(btrim(void_reason)) between 3 and 300),
  check ((voided_at is null) = (void_reason is null))
);
create index finance_entries_date_idx on company.finance_entries (kind, entry_date desc) where voided_at is null;

create table company.operational_costs (
  id bigint generated always as identity primary key,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  category text not null check (category ~ '^[A-Z][A-Z_]{1,31}$'),
  vendor text check (vendor is null or char_length(vendor) <= 120),
  amount_sen bigint not null check (amount_sen > 0 and amount_sen <= 10000000000),
  currency char(3) not null default 'MYR' check (currency = 'MYR'),
  cadence text not null check (cadence in ('MONTHLY', 'YEARLY')),
  starts_on date not null check (starts_on >= date '2020-01-01'),
  ends_on date,
  notes text check (notes is null or char_length(notes) <= 1000),
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_by uuid,
  updated_at timestamptz not null default now(),
  check (ends_on is null or ends_on >= starts_on)
);

create table company.kpi_targets (
  id bigint generated always as identity primary key,
  metric text not null check (metric in ('NEW_USERS', 'NEW_FAMILIES', 'ACTIVE_FAMILIES', 'PAID_PLUS', 'MRR_SEN',
                                         'CASH_COLLECTED_SEN', 'COSTS_SEN', 'NET_PROFIT_SEN')),
  period_month date not null check (extract(day from period_month) = 1),
  target_value bigint not null check (target_value between -10000000000 and 10000000000),
  notes text check (notes is null or char_length(notes) <= 300),
  created_by uuid,
  updated_by uuid,
  updated_at timestamptz not null default now(),
  unique (metric, period_month)
);

alter table company.finance_entries enable row level security;
alter table company.operational_costs enable row level security;
alter table company.kpi_targets enable row level security;
revoke all on company.finance_entries, company.operational_costs, company.kpi_targets
  from public, anon, authenticated, service_role;

-- Finance records are never deleted (void or end them instead).
create function company.no_delete()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  perform company.raise_error('RECORD_NOT_DELETABLE');
  return null;
end;
$$;
create trigger finance_entries_no_delete before delete on company.finance_entries
  for each row execute function company.no_delete();
create trigger finance_entries_no_truncate before truncate on company.finance_entries
  for each statement execute function company.no_delete();
create trigger operational_costs_no_delete before delete on company.operational_costs
  for each row execute function company.no_delete();
create trigger operational_costs_no_truncate before truncate on company.operational_costs
  for each statement execute function company.no_delete();

-- ---------- helpers ----------
create function company.expense_categories()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array['HOSTING', 'SOFTWARE', 'MARKETING', 'PAYMENT_FEES', 'PROFESSIONAL_SERVICES', 'PAYROLL',
               'EQUIPMENT', 'OFFICE', 'TAXES_FEES', 'OTHER'];
$$;

create function company.income_categories()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array['GRANT', 'SERVICES', 'INTEREST', 'OTHER'];
$$;

create function company.clean_text(p text)
returns text
language sql
immutable
set search_path = ''
as $$
  select nullif(btrim(p), '');
$$;

-- Monthly equivalent of the recurring costs active in a month, per category.
create function company.operational_costs_in(p_month date)
returns table (category text, amount_sen bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select c.category,
         sum(case c.cadence when 'YEARLY' then round(c.amount_sen / 12.0) else c.amount_sen end)::bigint
  from company.operational_costs c
  where c.starts_on < (p_month + interval '1 month')::date
    and (c.ends_on is null or c.ends_on >= p_month)
  group by c.category;
$$;

-- One month of company P&L. Amounts in sen.
create function company.month_pl(p_month date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_tz text := company.tz();
  v_start timestamptz := p_month::timestamp at time zone v_tz;
  v_end timestamptz := (p_month + interval '1 month')::timestamp at time zone v_tz;
  v_rev record;
  v_other_income bigint;
  v_expenses bigint;
  v_opex bigint;
  v_sub_net bigint;
begin
  select coalesce(sum(amount_sen) filter (where amount_sen > 0), 0) as gross,
         coalesce(-sum(amount_sen) filter (where amount_sen < 0), 0) as refunds,
         coalesce(sum(fee_sen), 0) as fees,
         coalesce(sum(tax_sen), 0) as tax
    into v_rev
    from company.revenue_lines(v_start, v_end);
  v_sub_net := v_rev.gross - v_rev.refunds - v_rev.fees - v_rev.tax;

  select coalesce(sum(amount_sen), 0) into v_other_income
    from company.finance_entries
    where kind = 'INCOME' and voided_at is null and entry_date >= p_month and entry_date < (p_month + interval '1 month')::date;
  select coalesce(sum(amount_sen), 0) into v_expenses
    from company.finance_entries
    where kind = 'EXPENSE' and voided_at is null and entry_date >= p_month and entry_date < (p_month + interval '1 month')::date;
  select coalesce(sum(amount_sen), 0) into v_opex from company.operational_costs_in(p_month);

  return jsonb_build_object(
    'month', p_month,
    'subscription_gross_sen', v_rev.gross,
    'refunds_sen', v_rev.refunds,
    'store_fees_sen', v_rev.fees,
    'tax_sen', v_rev.tax,
    'subscription_net_sen', v_sub_net,
    'other_income_sen', v_other_income,
    'total_income_sen', v_sub_net + v_other_income,
    'expenses_sen', v_expenses,
    'operational_costs_sen', v_opex,
    'total_costs_sen', v_expenses + v_opex,
    'net_profit_sen', v_sub_net + v_other_income - v_expenses - v_opex,
    'costs_by_category', coalesce((
      select jsonb_object_agg(category, amount_sen)
      from (select category, sum(amount_sen)::bigint amount_sen from (
              select category, amount_sen from company.finance_entries
              where kind = 'EXPENSE' and voided_at is null
                and entry_date >= p_month and entry_date < (p_month + interval '1 month')::date
              union all
              select category, amount_sen from company.operational_costs_in(p_month)) x
            group by category) t), '{}'::jsonb),
    'income_by_category', coalesce((
      select jsonb_object_agg(category, amount_sen)
      from (select category, sum(amount_sen)::bigint amount_sen from company.finance_entries
            where kind = 'INCOME' and voided_at is null
              and entry_date >= p_month and entry_date < (p_month + interval '1 month')::date
            group by category) t), '{}'::jsonb)
  );
end;
$$;

-- Actual value of every target metric for a month. Point-in-time metrics
-- (PAID_PLUS, MRR_SEN) are live for the current month and come from the last
-- snapshot of the month otherwise (null when none was recorded).
create function company.month_actuals(p_month date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_tz text := company.tz();
  v_start timestamptz := p_month::timestamp at time zone v_tz;
  v_end timestamptz := (p_month + interval '1 month')::timestamp at time zone v_tz;
  v_current boolean := date_trunc('month', now() at time zone v_tz)::date = p_month;
  v_paid int;
  v_mrr bigint;
  v_pl jsonb := company.month_pl(p_month);
begin
  if v_current then
    select s.paid_plus, s.mrr_sen into v_paid, v_mrr from company.plus_state() s;
  else
    select m.paid_plus, m.mrr_sen into v_paid, v_mrr from company.metric_snapshots m
      where m.day >= p_month and m.day < (p_month + interval '1 month')::date order by m.day desc limit 1;
  end if;
  return jsonb_build_object(
    'NEW_USERS', (select count(*) from public.profiles where created_at >= v_start and created_at < v_end),
    'NEW_FAMILIES', (select count(*) from public.families where created_at >= v_start and created_at < v_end),
    'ACTIVE_FAMILIES', (select count(distinct family_id) from company.usage_events(v_start, v_end)),
    'PAID_PLUS', v_paid,
    'MRR_SEN', v_mrr,
    'CASH_COLLECTED_SEN', (v_pl ->> 'subscription_gross_sen')::bigint - (v_pl ->> 'refunds_sen')::bigint,
    'COSTS_SEN', (v_pl ->> 'total_costs_sen')::bigint,
    'NET_PROFIT_SEN', (v_pl ->> 'net_profit_sen')::bigint
  );
end;
$$;

create function company.parse_month(p text)
returns date
language plpgsql
immutable
set search_path = ''
as $$
begin
  if p is null or p !~ '^\d{4}-(0[1-9]|1[0-2])$' then
    perform company.raise_error('INVALID_INPUT');
  end if;
  return (p || '-01')::date;
end;
$$;

-- ---------------------------------------------------------------------------
-- console_api: finance entries (OWNER, ADMIN, FINANCE)
-- ---------------------------------------------------------------------------

create function console_api.finance_categories()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform company.require_role(array['OWNER', 'ADMIN', 'FINANCE']::company.admin_role[]);
  return jsonb_build_object('EXPENSE', to_jsonb(company.expense_categories()), 'INCOME', to_jsonb(company.income_categories()));
end;
$$;

create function console_api.list_finance_entries(p_kind text, p_from date, p_to date, p_include_voided boolean default false)
returns table (
  id bigint, kind text, category text, description text, counterparty text, amount_sen bigint, entry_date date,
  reference text, notes text, created_by_email text, created_at timestamptz, updated_at timestamptz,
  voided_at timestamptz, void_reason text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform company.require_role(array['OWNER', 'ADMIN', 'FINANCE']::company.admin_role[]);
  if p_kind not in ('EXPENSE', 'INCOME') or p_from is null or p_to is null or p_to < p_from or p_to - p_from > 1100 then
    perform company.raise_error('INVALID_INPUT');
  end if;
  return query
    select e.id, e.kind, e.category, e.description, e.counterparty, e.amount_sen, e.entry_date, e.reference, e.notes,
           u.email::text, e.created_at, e.updated_at, e.voided_at, e.void_reason
    from company.finance_entries e
    left join auth.users u on u.id = e.created_by
    where e.kind = p_kind and e.entry_date between p_from and p_to
      and (p_include_voided or e.voided_at is null)
    order by e.entry_date desc, e.id desc
    limit 1000;
end;
$$;

create function console_api.create_finance_entry(
  p_kind text, p_category text, p_description text, p_counterparty text, p_amount_sen bigint, p_entry_date date,
  p_reference text default null, p_notes text default null, p_ip inet default null, p_user_agent text default null
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id bigint;
begin
  perform company.require_role(array['OWNER', 'ADMIN', 'FINANCE']::company.admin_role[]);
  if p_kind not in ('EXPENSE', 'INCOME')
     or not (p_category = any (case p_kind when 'EXPENSE' then company.expense_categories() else company.income_categories() end))
     or p_amount_sen is null or p_amount_sen <= 0 or p_amount_sen > 10000000000
     or p_entry_date is null or p_entry_date < date '2020-01-01' or p_entry_date > current_date + 366
     or company.clean_text(p_description) is null then
    perform company.raise_error('INVALID_INPUT');
  end if;
  insert into company.finance_entries (kind, category, description, counterparty, amount_sen, entry_date, reference, notes,
                                       created_by, updated_by)
  values (p_kind, p_category, company.clean_text(p_description), company.clean_text(p_counterparty), p_amount_sen,
          p_entry_date, company.clean_text(p_reference), company.clean_text(p_notes), auth.uid(), auth.uid())
  returning id into v_id;
  perform company.write_audit('finance.entry_created', 'finance_entry', v_id::text,
    jsonb_build_object('kind', p_kind, 'category', p_category, 'amount_sen', p_amount_sen, 'entry_date', p_entry_date),
    p_ip, p_user_agent);
  return v_id;
end;
$$;

create function console_api.update_finance_entry(
  p_id bigint, p_category text, p_description text, p_counterparty text, p_amount_sen bigint, p_entry_date date,
  p_reference text default null, p_notes text default null, p_ip inet default null, p_user_agent text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old company.finance_entries;
begin
  perform company.require_role(array['OWNER', 'ADMIN', 'FINANCE']::company.admin_role[]);
  select * into v_old from company.finance_entries where id = p_id for update;
  if v_old.id is null then
    perform company.raise_error('NOT_FOUND');
  end if;
  if v_old.voided_at is not null then
    perform company.raise_error('ENTRY_VOIDED');
  end if;
  if not (p_category = any (case v_old.kind when 'EXPENSE' then company.expense_categories() else company.income_categories() end))
     or p_amount_sen is null or p_amount_sen <= 0 or p_amount_sen > 10000000000
     or p_entry_date is null or p_entry_date < date '2020-01-01' or p_entry_date > current_date + 366
     or company.clean_text(p_description) is null then
    perform company.raise_error('INVALID_INPUT');
  end if;
  update company.finance_entries
    set category = p_category, description = company.clean_text(p_description),
        counterparty = company.clean_text(p_counterparty), amount_sen = p_amount_sen, entry_date = p_entry_date,
        reference = company.clean_text(p_reference), notes = company.clean_text(p_notes),
        updated_by = auth.uid(), updated_at = now()
    where id = p_id;
  perform company.write_audit('finance.entry_updated', 'finance_entry', p_id::text,
    jsonb_build_object('before', jsonb_build_object('category', v_old.category, 'amount_sen', v_old.amount_sen,
                                                    'entry_date', v_old.entry_date),
                       'after', jsonb_build_object('category', p_category, 'amount_sen', p_amount_sen, 'entry_date', p_entry_date)),
    p_ip, p_user_agent);
end;
$$;

create function console_api.void_finance_entry(p_id bigint, p_reason text, p_ip inet default null, p_user_agent text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old company.finance_entries;
begin
  perform company.require_role(array['OWNER', 'ADMIN', 'FINANCE']::company.admin_role[]);
  if char_length(coalesce(btrim(p_reason), '')) not between 3 and 300 then
    perform company.raise_error('INVALID_INPUT');
  end if;
  select * into v_old from company.finance_entries where id = p_id for update;
  if v_old.id is null then
    perform company.raise_error('NOT_FOUND');
  end if;
  if v_old.voided_at is not null then
    perform company.raise_error('ENTRY_VOIDED');
  end if;
  update company.finance_entries
    set voided_at = now(), voided_by = auth.uid(), void_reason = btrim(p_reason), updated_by = auth.uid(), updated_at = now()
    where id = p_id;
  perform company.write_audit('finance.entry_voided', 'finance_entry', p_id::text,
    jsonb_build_object('kind', v_old.kind, 'amount_sen', v_old.amount_sen, 'reason', left(btrim(p_reason), 300)),
    p_ip, p_user_agent);
end;
$$;

-- ---------------------------------------------------------------------------
-- console_api: operational costs
-- ---------------------------------------------------------------------------

create function console_api.list_operational_costs()
returns table (
  id bigint, name text, category text, vendor text, amount_sen bigint, cadence text, monthly_sen bigint,
  starts_on date, ends_on date, notes text, active boolean, updated_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone company.tz())::date;
begin
  perform company.require_role(array['OWNER', 'ADMIN', 'FINANCE']::company.admin_role[]);
  return query
    select c.id, c.name, c.category, c.vendor, c.amount_sen, c.cadence,
           (case c.cadence when 'YEARLY' then round(c.amount_sen / 12.0) else c.amount_sen end)::bigint,
           c.starts_on, c.ends_on, c.notes,
           c.starts_on <= v_today and (c.ends_on is null or c.ends_on >= v_today),
           c.updated_at
    from company.operational_costs c
    order by (c.ends_on is null or c.ends_on >= v_today) desc, c.name;
end;
$$;

create function console_api.save_operational_cost(
  p_id bigint, p_name text, p_category text, p_vendor text, p_amount_sen bigint, p_cadence text,
  p_starts_on date, p_ends_on date, p_notes text default null, p_ip inet default null, p_user_agent text default null
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id bigint := p_id;
  v_old company.operational_costs;
begin
  perform company.require_role(array['OWNER', 'ADMIN', 'FINANCE']::company.admin_role[]);
  if company.clean_text(p_name) is null
     or not (p_category = any (company.expense_categories()))
     or p_cadence not in ('MONTHLY', 'YEARLY')
     or p_amount_sen is null or p_amount_sen <= 0 or p_amount_sen > 10000000000
     or p_starts_on is null or p_starts_on < date '2020-01-01'
     or (p_ends_on is not null and p_ends_on < p_starts_on) then
    perform company.raise_error('INVALID_INPUT');
  end if;

  if v_id is null then
    insert into company.operational_costs (name, category, vendor, amount_sen, cadence, starts_on, ends_on, notes, created_by, updated_by)
    values (company.clean_text(p_name), p_category, company.clean_text(p_vendor), p_amount_sen, p_cadence, p_starts_on, p_ends_on,
            company.clean_text(p_notes), auth.uid(), auth.uid())
    returning id into v_id;
    perform company.write_audit('finance.cost_created', 'operational_cost', v_id::text,
      jsonb_build_object('category', p_category, 'amount_sen', p_amount_sen, 'cadence', p_cadence), p_ip, p_user_agent);
  else
    select * into v_old from company.operational_costs where id = v_id for update;
    if v_old.id is null then
      perform company.raise_error('NOT_FOUND');
    end if;
    update company.operational_costs
      set name = company.clean_text(p_name), category = p_category, vendor = company.clean_text(p_vendor), amount_sen = p_amount_sen,
          cadence = p_cadence, starts_on = p_starts_on, ends_on = p_ends_on, notes = company.clean_text(p_notes),
          updated_by = auth.uid(), updated_at = now()
      where id = v_id;
    perform company.write_audit('finance.cost_updated', 'operational_cost', v_id::text,
      jsonb_build_object('before', jsonb_build_object('amount_sen', v_old.amount_sen, 'cadence', v_old.cadence, 'ends_on', v_old.ends_on),
                         'after', jsonb_build_object('amount_sen', p_amount_sen, 'cadence', p_cadence, 'ends_on', p_ends_on)),
      p_ip, p_user_agent);
  end if;
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- console_api: P&L
-- ---------------------------------------------------------------------------

create function console_api.profit_loss(p_months int default 12)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform company.require_role(array['OWNER', 'ADMIN', 'FINANCE']::company.admin_role[]);
  if p_months is null or p_months < 1 or p_months > 36 then
    perform company.raise_error('INVALID_INPUT');
  end if;
  return coalesce((select jsonb_agg(company.month_pl(p.period) order by p.period) from company.periods('month', p_months) p),
                  '[]'::jsonb);
end;
$$;

-- ---------------------------------------------------------------------------
-- console_api: KPI targets (read: all roles; financial metrics hidden from
-- VIEWER. write: OWNER, ADMIN)
-- ---------------------------------------------------------------------------

create function console_api.list_targets(p_month text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_role company.admin_role := company.require_role(array['OWNER', 'ADMIN', 'FINANCE', 'VIEWER']::company.admin_role[]);
  v_month date := company.parse_month(p_month);
  v_actuals jsonb := company.month_actuals(v_month);
  v_hidden text[] := case when v_role = 'VIEWER' then array['COSTS_SEN', 'NET_PROFIT_SEN'] else array[]::text[] end;
begin
  return jsonb_build_object(
    'month', v_month,
    'actuals', (select coalesce(jsonb_object_agg(key, value), '{}'::jsonb) from jsonb_each(v_actuals) where not (key = any (v_hidden))),
    'targets', coalesce((
      select jsonb_agg(jsonb_build_object('id', t.id, 'metric', t.metric, 'target_value', t.target_value, 'notes', t.notes,
                                          'updated_at', t.updated_at) order by t.metric)
      from company.kpi_targets t
      where t.period_month = v_month and not (t.metric = any (v_hidden))), '[]'::jsonb)
  );
end;
$$;

create function console_api.set_target(p_metric text, p_month text, p_target_value bigint, p_notes text default null,
                                       p_ip inet default null, p_user_agent text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_month date := company.parse_month(p_month);
  v_old bigint;
begin
  perform company.require_role(array['OWNER', 'ADMIN']::company.admin_role[]);
  if p_metric not in ('NEW_USERS', 'NEW_FAMILIES', 'ACTIVE_FAMILIES', 'PAID_PLUS', 'MRR_SEN', 'CASH_COLLECTED_SEN', 'COSTS_SEN', 'NET_PROFIT_SEN')
     or p_target_value is null or p_target_value not between -10000000000 and 10000000000
     or (p_metric <> 'NET_PROFIT_SEN' and p_target_value < 0) then
    perform company.raise_error('INVALID_INPUT');
  end if;
  select target_value into v_old from company.kpi_targets where metric = p_metric and period_month = v_month;
  insert into company.kpi_targets (metric, period_month, target_value, notes, created_by, updated_by)
  values (p_metric, v_month, p_target_value, left(company.clean_text(p_notes), 300), auth.uid(), auth.uid())
  on conflict (metric, period_month) do update
    set target_value = excluded.target_value, notes = excluded.notes, updated_by = auth.uid(), updated_at = now();
  perform company.write_audit('target.set', 'kpi_target', p_metric || ':' || to_char(v_month, 'YYYY-MM'),
    jsonb_build_object('before', v_old, 'after', p_target_value), p_ip, p_user_agent);
end;
$$;

create function console_api.remove_target(p_metric text, p_month text, p_ip inet default null, p_user_agent text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_month date := company.parse_month(p_month);
  v_old bigint;
begin
  perform company.require_role(array['OWNER', 'ADMIN']::company.admin_role[]);
  delete from company.kpi_targets where metric = p_metric and period_month = v_month returning target_value into v_old;
  if v_old is null then
    perform company.raise_error('NOT_FOUND');
  end if;
  perform company.write_audit('target.removed', 'kpi_target', p_metric || ':' || to_char(v_month, 'YYYY-MM'),
    jsonb_build_object('before', v_old), p_ip, p_user_agent);
end;
$$;

-- ---------------------------------------------------------------------------
-- console_api: monthly business report (all roles; finance section only for
-- OWNER, ADMIN, FINANCE)
-- ---------------------------------------------------------------------------

create function console_api.monthly_report(p_month text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_role company.admin_role := company.require_role(array['OWNER', 'ADMIN', 'FINANCE', 'VIEWER']::company.admin_role[]);
  v_month date := company.parse_month(p_month);
  v_tz text := company.tz();
  v_start timestamptz := v_month::timestamp at time zone v_tz;
  v_end timestamptz := (v_month + interval '1 month')::timestamp at time zone v_tz;
  v_prev date := (v_month - interval '1 month')::date;
  v_finance boolean := v_role <> 'VIEWER';
  v_actuals jsonb := company.month_actuals(v_month);
  v_prev_actuals jsonb := company.month_actuals(v_prev);
  v_hidden text[] := case when v_finance then array[]::text[] else array['COSTS_SEN', 'NET_PROFIT_SEN'] end;
begin
  if v_month > date_trunc('month', now() at time zone v_tz)::date or v_month < date '2024-01-01' then
    perform company.raise_error('INVALID_INPUT');
  end if;
  return jsonb_build_object(
    'month', v_month,
    'generated_at', now(),
    'is_partial', v_end > now(),
    'company', (select jsonb_build_object('legal_name', legal_name, 'currency', currency, 'timezone', timezone)
                from company.company_profile limit 1),
    'actuals', (select coalesce(jsonb_object_agg(key, value), '{}'::jsonb) from jsonb_each(v_actuals) where not (key = any (v_hidden))),
    'previous', (select coalesce(jsonb_object_agg(key, value), '{}'::jsonb) from jsonb_each(v_prev_actuals) where not (key = any (v_hidden))),
    'users_total_end', (select count(*) from public.profiles where created_at < v_end),
    'families_total_end', (select count(*) from public.families where created_at < v_end),
    'active_users', (select count(distinct user_id) from company.usage_events(v_start, v_end) where user_id is not null),
    'features', coalesce((select jsonb_agg(jsonb_build_object('feature', feature, 'actions', n, 'families', f) order by n desc)
                          from (select feature, count(*) n, count(distinct family_id) f
                                from company.usage_events(v_start, v_end) group by feature) t), '[]'::jsonb),
    'billing_events', coalesce((select jsonb_object_agg(event_type, n)
                                from (select event_type, count(*) n from company.billing_events
                                      where environment = 'PRODUCTION' and event_at >= v_start and event_at < v_end group by 1) t),
                               '{}'::jsonb),
    'targets', coalesce((select jsonb_agg(jsonb_build_object('metric', metric, 'target_value', target_value) order by metric)
                         from company.kpi_targets where period_month = v_month and not (metric = any (v_hidden))), '[]'::jsonb),
    'pl', case when v_finance then company.month_pl(v_month) end
  );
end;
$$;

-- ---------- privileges ----------
revoke execute on function company.no_delete(), company.expense_categories(), company.income_categories(), company.clean_text(text),
  company.operational_costs_in(date), company.month_pl(date), company.month_actuals(date), company.parse_month(text)
  from public, anon, authenticated, service_role;

revoke execute on function
  console_api.finance_categories(),
  console_api.list_finance_entries(text, date, date, boolean),
  console_api.create_finance_entry(text, text, text, text, bigint, date, text, text, inet, text),
  console_api.update_finance_entry(bigint, text, text, text, bigint, date, text, text, inet, text),
  console_api.void_finance_entry(bigint, text, inet, text),
  console_api.list_operational_costs(),
  console_api.save_operational_cost(bigint, text, text, text, bigint, text, date, date, text, inet, text),
  console_api.profit_loss(int),
  console_api.list_targets(text),
  console_api.set_target(text, text, bigint, text, inet, text),
  console_api.remove_target(text, text, inet, text),
  console_api.monthly_report(text)
  from public, anon, service_role;
grant execute on function
  console_api.finance_categories(),
  console_api.list_finance_entries(text, date, date, boolean),
  console_api.create_finance_entry(text, text, text, text, bigint, date, text, text, inet, text),
  console_api.update_finance_entry(bigint, text, text, text, bigint, date, text, text, inet, text),
  console_api.void_finance_entry(bigint, text, inet, text),
  console_api.list_operational_costs(),
  console_api.save_operational_cost(bigint, text, text, text, bigint, text, date, date, text, inet, text),
  console_api.profit_loss(int),
  console_api.list_targets(text),
  console_api.set_target(text, text, bigint, text, inet, text),
  console_api.remove_target(text, text, inet, text),
  console_api.monthly_report(text)
  to authenticated;
