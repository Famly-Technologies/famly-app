-- =============================================================================
-- Famly :: 0700 finance RPCs and analytics
-- Split logic mirrors src/features/expenses/split.ts (unit tested).
-- =============================================================================

-- ---------------------------------------------------------------------------
-- save_expense: create or update a split expense atomically.
-- p_participants: JSON array of {"user_id": uuid, "share_sen": int?}
--   EQUAL  -> server computes shares; remainder sen go to the first
--             participants in array order.
--   CUSTOM -> share_sen required, integer >= 0, must sum to p_amount_sen.
-- ---------------------------------------------------------------------------
create or replace function public.save_expense(
  p_family_id uuid,
  p_expense_id uuid,
  p_title text,
  p_amount_sen bigint,
  p_category text,
  p_expense_date date,
  p_notes text,
  p_paid_by uuid,
  p_split_type public.split_type,
  p_participants jsonb,
  p_record_in_wallet boolean default false
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_uid();
  v_expense public.expenses;
  v_id uuid;
  v_n int;
  v_base bigint;
  v_rem bigint;
  v_sum bigint := 0;
  v_elem jsonb;
  v_idx int := 0;
  v_user uuid;
  v_share bigint;
  v_new jsonb := '[]'::jsonb;
  v_old jsonb;
  v_has_settlements boolean := false;
begin
  if not public.is_family_member(p_family_id) then
    perform public.raise_app_error('FORBIDDEN');
  end if;
  if p_amount_sen is null or p_amount_sen <= 0 or p_amount_sen > 1000000000 then
    perform public.raise_app_error('INVALID_AMOUNT');
  end if;
  if p_paid_by is null or not public.is_user_in_family(p_family_id, p_paid_by) then
    perform public.raise_app_error('NOT_A_FAMILY_MEMBER');
  end if;
  if jsonb_typeof(p_participants) <> 'array' then
    perform public.raise_app_error('INVALID_INPUT');
  end if;
  v_n := jsonb_array_length(p_participants);
  if v_n < 1 or v_n > 50 then
    perform public.raise_app_error('INVALID_PARTICIPANTS');
  end if;
  if (select count(distinct value ->> 'user_id') from jsonb_array_elements(p_participants)) <> v_n then
    perform public.raise_app_error('INVALID_PARTICIPANTS');
  end if;

  -- Compute / validate shares.
  v_base := p_amount_sen / v_n;
  v_rem := p_amount_sen % v_n;
  for v_elem in select value from jsonb_array_elements(p_participants) loop
    v_user := (v_elem ->> 'user_id')::uuid;
    if v_user is null or not public.is_user_in_family(p_family_id, v_user) then
      perform public.raise_app_error('NOT_A_FAMILY_MEMBER');
    end if;
    if p_split_type = 'EQUAL' then
      v_share := v_base + case when v_idx < v_rem then 1 else 0 end;
    else
      if jsonb_typeof(v_elem -> 'share_sen') <> 'number' or (v_elem ->> 'share_sen') !~ '^\d+$' then
        perform public.raise_app_error('INVALID_AMOUNT');
      end if;
      v_share := (v_elem ->> 'share_sen')::bigint;
    end if;
    v_sum := v_sum + v_share;
    v_new := v_new || jsonb_build_array(jsonb_build_object('user_id', v_user, 'share_sen', v_share, 'position', v_idx));
    v_idx := v_idx + 1;
  end loop;
  if v_sum <> p_amount_sen then
    perform public.raise_app_error('SPLIT_SUM_MISMATCH');
  end if;

  if p_expense_id is null then
    insert into public.expenses (family_id, title, amount_sen, category, expense_date, notes, paid_by, split_type, created_by)
    values (p_family_id, btrim(p_title), p_amount_sen, p_category, p_expense_date, nullif(btrim(p_notes), ''),
            p_paid_by, p_split_type, v_uid)
    returning * into v_expense;
  else
    select * into v_expense from public.expenses where id = p_expense_id and family_id = p_family_id for update;
    if v_expense.id is null then
      perform public.raise_app_error('NOT_FOUND');
    end if;
    if not (v_expense.created_by = v_uid or v_expense.paid_by = v_uid or public.is_family_admin(p_family_id)) then
      perform public.raise_app_error('FORBIDDEN');
    end if;

    v_has_settlements := exists (select 1 from public.expense_settlements where expense_id = v_expense.id);
    if v_has_settlements then
      select coalesce(jsonb_agg(jsonb_build_object('user_id', user_id, 'share_sen', share_sen) order by user_id), '[]'::jsonb)
        into v_old from public.expense_participants where expense_id = v_expense.id;
      if v_expense.amount_sen <> p_amount_sen
         or v_expense.paid_by is distinct from p_paid_by
         or v_old <> (select jsonb_agg(jsonb_build_object('user_id', (e ->> 'user_id')::uuid, 'share_sen', (e ->> 'share_sen')::bigint)
                                       order by (e ->> 'user_id')::uuid)
                      from jsonb_array_elements(v_new) e) then
        perform public.raise_app_error('EXPENSE_HAS_SETTLEMENTS');
      end if;
    end if;

    update public.expenses set
      title = btrim(p_title), amount_sen = p_amount_sen, category = p_category,
      expense_date = p_expense_date, notes = nullif(btrim(p_notes), ''),
      paid_by = p_paid_by, split_type = p_split_type
    where id = v_expense.id
    returning * into v_expense;
  end if;

  v_id := v_expense.id;

  if not v_has_settlements then
    delete from public.expense_participants where expense_id = v_id;
    insert into public.expense_participants (expense_id, family_id, user_id, share_sen, settled_sen, position)
    select v_id, p_family_id, (e ->> 'user_id')::uuid, (e ->> 'share_sen')::bigint,
           case when (e ->> 'user_id')::uuid = p_paid_by then (e ->> 'share_sen')::bigint else 0 end,
           (e ->> 'position')::smallint
    from jsonb_array_elements(v_new) e;
  end if;

  update public.expenses set is_settled = not exists (
    select 1 from public.expense_participants where expense_id = v_id and settled_sen < share_sen
  ) where id = v_id;

  -- Optional mirror into the Family Wallet ledger.
  if p_record_in_wallet then
    if not public.can_view_finance(p_family_id) then
      perform public.raise_app_error('FINANCE_RESTRICTED');
    end if;
    insert into public.wallet_transactions (family_id, type, amount_sen, category, description, occurred_on, member_id, expense_id, created_by)
    values (p_family_id, 'EXPENSE', p_amount_sen, p_category, btrim(p_title), p_expense_date, p_paid_by, v_id, v_uid)
    on conflict (expense_id) where expense_id is not null do update set
      amount_sen = excluded.amount_sen, category = excluded.category, description = excluded.description,
      occurred_on = excluded.occurred_on, member_id = excluded.member_id;
  elsif public.can_view_finance(p_family_id) then
    -- Only members who can see the ledger may remove the mirror entry; an edit
    -- by a member without wallet visibility leaves it untouched.
    delete from public.wallet_transactions where expense_id = v_id;
  end if;

  perform public.log_activity(p_family_id, case when p_expense_id is null then 'expense.created' else 'expense.updated' end,
                              'expense', v_id, btrim(p_title));
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Settlements
-- ---------------------------------------------------------------------------
create or replace function public.apply_settlement(
  p_participant public.expense_participants,
  p_expense public.expenses,
  p_amount_sen bigint,
  p_client_ref uuid,
  p_note text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_outstanding bigint := p_participant.share_sen - p_participant.settled_sen;
begin
  if p_participant.user_id is null or p_participant.user_id is not distinct from p_expense.paid_by then
    perform public.raise_app_error('NOTHING_TO_SETTLE');
  end if;
  if v_outstanding <= 0 then
    perform public.raise_app_error('ALREADY_SETTLED');
  end if;
  if p_amount_sen is null or p_amount_sen <= 0 or p_amount_sen > v_outstanding then
    perform public.raise_app_error('INVALID_SETTLEMENT_AMOUNT');
  end if;

  insert into public.expense_settlements
    (family_id, expense_id, participant_id, from_user, to_user, amount_sen, note, client_ref, recorded_by)
  values
    (p_expense.family_id, p_expense.id, p_participant.id, p_participant.user_id, p_expense.paid_by,
     p_amount_sen, nullif(btrim(p_note), ''), p_client_ref, auth.uid())
  returning id into v_id;

  update public.expense_participants set settled_sen = settled_sen + p_amount_sen where id = p_participant.id;
  update public.expenses set is_settled = not exists (
    select 1 from public.expense_participants where expense_id = p_expense.id and settled_sen < share_sen
  ) where id = p_expense.id;
  return v_id;
end;
$$;

create or replace function public.record_settlement(
  p_participant_id uuid,
  p_amount_sen bigint,
  p_client_ref uuid,
  p_note text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_uid();
  v_existing public.expense_settlements;
  v_p public.expense_participants;
  v_e public.expenses;
  v_id uuid;
begin
  if p_client_ref is null then
    perform public.raise_app_error('INVALID_INPUT');
  end if;

  -- Idempotency: a retried request returns the original settlement.
  select * into v_existing from public.expense_settlements where client_ref = p_client_ref;
  if v_existing.id is not null then
    if v_existing.participant_id <> p_participant_id or v_existing.amount_sen <> p_amount_sen then
      perform public.raise_app_error('DUPLICATE_SETTLEMENT');
    end if;
    return v_existing.id;
  end if;

  select * into v_p from public.expense_participants where id = p_participant_id for update;
  if v_p.id is null then
    perform public.raise_app_error('NOT_FOUND');
  end if;
  select * into v_e from public.expenses where id = v_p.expense_id for update;
  if not public.is_family_member(v_e.family_id) then
    perform public.raise_app_error('FORBIDDEN');
  end if;
  if not (v_p.user_id = v_uid or v_e.paid_by = v_uid or public.is_family_admin(v_e.family_id)) then
    perform public.raise_app_error('FORBIDDEN');
  end if;

  v_id := public.apply_settlement(v_p, v_e, p_amount_sen, p_client_ref, p_note);
  perform public.log_activity(v_e.family_id, 'settlement.recorded', 'expense', v_e.id, v_e.title);
  return v_id;
end;
$$;

-- Settle up between two members: clears every outstanding share in BOTH
-- directions (debtor -> creditor and creditor -> debtor), i.e. the members
-- have exchanged the net amount shown in the app.
create or replace function public.settle_all_between(
  p_family_id uuid,
  p_debtor uuid,
  p_creditor uuid,
  p_client_ref uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_uid();
  v_row record;
  v_p public.expense_participants;
  v_e public.expenses;
  v_count int := 0;
  v_total bigint := 0;
begin
  if not public.is_family_member(p_family_id) or p_client_ref is null or p_debtor = p_creditor then
    perform public.raise_app_error('FORBIDDEN');
  end if;
  if not (v_uid = p_debtor or v_uid = p_creditor or public.is_family_admin(p_family_id)) then
    perform public.raise_app_error('FORBIDDEN');
  end if;

  for v_row in
    select p.id as participant_id
    from public.expense_participants p
    join public.expenses e on e.id = p.expense_id
    where e.family_id = p_family_id
      and ((p.user_id = p_debtor and e.paid_by = p_creditor) or (p.user_id = p_creditor and e.paid_by = p_debtor))
      and p.settled_sen < p.share_sen
    order by e.expense_date, e.created_at
  loop
    select * into v_p from public.expense_participants where id = v_row.participant_id for update;
    select * into v_e from public.expenses where id = v_p.expense_id for update;
    if v_p.settled_sen < v_p.share_sen then
      perform public.apply_settlement(
        v_p, v_e, v_p.share_sen - v_p.settled_sen,
        extensions.uuid_generate_v5(p_client_ref, v_p.id::text), null
      );
      v_count := v_count + 1;
      v_total := v_total + (v_p.share_sen - v_p.settled_sen);
    end if;
  end loop;

  if v_count > 0 then
    perform public.log_activity(p_family_id, 'settlement.settled_all', 'member', p_debtor, null);
  end if;
  return jsonb_build_object('count', v_count, 'total_sen', v_total);
end;
$$;

create or replace function public.delete_settlement(p_settlement_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_uid();
  v_s public.expense_settlements;
begin
  select * into v_s from public.expense_settlements where id = p_settlement_id;
  if v_s.id is null or not public.is_family_member(v_s.family_id) then
    perform public.raise_app_error('NOT_FOUND');
  end if;
  if not (v_s.recorded_by = v_uid or public.is_family_admin(v_s.family_id)) then
    perform public.raise_app_error('FORBIDDEN');
  end if;

  perform 1 from public.expense_participants where id = v_s.participant_id for update;
  delete from public.expense_settlements where id = v_s.id;
  update public.expense_participants set settled_sen = settled_sen - v_s.amount_sen where id = v_s.participant_id;
  update public.expenses set is_settled = false where id = v_s.expense_id;
  perform public.log_activity(v_s.family_id, 'settlement.deleted', 'expense', v_s.expense_id, null);
end;
$$;

-- Outstanding debts per (debtor -> creditor) pair. security_invoker = RLS applies.
create view public.member_balances
with (security_invoker = true) as
select
  e.family_id,
  p.user_id as debtor_id,
  e.paid_by as creditor_id,
  sum(p.share_sen - p.settled_sen)::bigint as outstanding_sen,
  count(*)::int as expense_count
from public.expense_participants p
join public.expenses e on e.id = p.expense_id
where p.user_id is not null
  and e.paid_by is not null
  and p.user_id <> e.paid_by
  and p.settled_sen < p.share_sen
group by e.family_id, p.user_id, e.paid_by;

-- ---------------------------------------------------------------------------
-- Bills
-- ---------------------------------------------------------------------------
create or replace function public.mark_bill_paid(
  p_bill_id uuid,
  p_amount_sen bigint,
  p_paid_on date,
  p_note text default null,
  p_record_in_wallet boolean default false
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_uid();
  v_b public.bills;
  v_payment_id uuid;
  v_next date;
begin
  select * into v_b from public.bills where id = p_bill_id for update;
  if v_b.id is null or not public.is_family_member(v_b.family_id) then
    perform public.raise_app_error('NOT_FOUND');
  end if;
  if not v_b.is_active then
    perform public.raise_app_error('BILL_INACTIVE');
  end if;
  if p_amount_sen is null or p_amount_sen <= 0 or p_amount_sen > 1000000000 then
    perform public.raise_app_error('INVALID_AMOUNT');
  end if;
  if p_paid_on is null or p_paid_on > public.today_kl() + 1 then
    perform public.raise_app_error('INVALID_DATE');
  end if;

  begin
    insert into public.bill_payments (family_id, bill_id, due_date, amount_sen, paid_on, paid_by, note, recorded_by)
    values (v_b.family_id, v_b.id, v_b.next_due_date, p_amount_sen, p_paid_on, v_uid, nullif(btrim(p_note), ''), v_uid)
    returning id into v_payment_id;
  exception when unique_violation then
    perform public.raise_app_error('BILL_ALREADY_PAID');
  end;

  v_next := public.next_bill_due(v_b.next_due_date, v_b.recurrence, v_b.interval_days, v_b.anchor_day);
  perform set_config('famly.advancing', 'on', true);
  if v_next is null then
    update public.bills set is_active = false, completed_at = now() where id = v_b.id;
  else
    update public.bills set next_due_date = v_next where id = v_b.id;
  end if;
  perform set_config('famly.advancing', 'off', true);

  if p_record_in_wallet then
    if not public.can_view_finance(v_b.family_id) then
      perform public.raise_app_error('FINANCE_RESTRICTED');
    end if;
    insert into public.wallet_transactions (family_id, type, amount_sen, category, description, occurred_on, member_id, bill_payment_id, created_by)
    values (v_b.family_id, 'EXPENSE', p_amount_sen, 'bills', v_b.name, p_paid_on, v_uid, v_payment_id, v_uid);
  end if;

  perform public.log_activity(v_b.family_id, 'bill.paid', 'bill', v_b.id, v_b.name);
  return v_payment_id;
end;
$$;

-- Undo the most recent payment of a bill ("mark as unpaid").
create or replace function public.undo_bill_payment(p_payment_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_uid();
  v_p public.bill_payments;
  v_b public.bills;
begin
  select * into v_p from public.bill_payments where id = p_payment_id;
  if v_p.id is null or not public.is_family_member(v_p.family_id) then
    perform public.raise_app_error('NOT_FOUND');
  end if;
  select * into v_b from public.bills where id = v_p.bill_id for update;
  if not (v_p.recorded_by = v_uid or v_b.created_by = v_uid or public.is_family_admin(v_p.family_id)) then
    perform public.raise_app_error('FORBIDDEN');
  end if;
  if exists (select 1 from public.bill_payments where bill_id = v_p.bill_id and due_date > v_p.due_date) then
    perform public.raise_app_error('ONLY_LATEST_PAYMENT_UNDOABLE');
  end if;

  delete from public.bill_payments where id = v_p.id;
  perform set_config('famly.advancing', 'on', true);
  update public.bills set next_due_date = v_p.due_date, is_active = true, completed_at = null where id = v_b.id;
  perform set_config('famly.advancing', 'off', true);

  perform public.log_activity(v_p.family_id, 'bill.unpaid', 'bill', v_b.id, v_b.name);
end;
$$;

-- ---------------------------------------------------------------------------
-- Wallet analytics (SECURITY INVOKER: RLS / finance visibility apply).
-- ---------------------------------------------------------------------------
create or replace function public.wallet_totals(p_family_id uuid)
returns table (income_sen bigint, expense_sen bigint, balance_sen bigint)
language sql
stable
set search_path = ''
as $$
  select
    coalesce(sum(amount_sen) filter (where type = 'INCOME'), 0)::bigint,
    coalesce(sum(amount_sen) filter (where type = 'EXPENSE'), 0)::bigint,
    (coalesce(sum(amount_sen) filter (where type = 'INCOME'), 0)
      - coalesce(sum(amount_sen) filter (where type = 'EXPENSE'), 0))::bigint
  from public.wallet_transactions
  where family_id = p_family_id;
$$;

-- Monthly series; months are clamped by plan (FREE 3, PLUS 12).
create or replace function public.wallet_monthly_summary(p_family_id uuid, p_months int default 6)
returns table (month date, income_sen bigint, expense_sen bigint)
language sql
stable
set search_path = ''
as $$
  with lim as (
    select least(greatest(coalesce(p_months, 6), 1),
                 (public.get_family_entitlements(p_family_id) ->> 'insight_months')::int) as n
  ),
  months as (
    select (date_trunc('month', public.today_kl()) - make_interval(months => g))::date as month
    from lim, generate_series(0, lim.n - 1) as g
  )
  select
    m.month,
    coalesce(sum(t.amount_sen) filter (where t.type = 'INCOME'), 0)::bigint,
    coalesce(sum(t.amount_sen) filter (where t.type = 'EXPENSE'), 0)::bigint
  from months m
  left join public.wallet_transactions t
    on t.family_id = p_family_id
   and t.occurred_on >= m.month
   and t.occurred_on < (m.month + interval '1 month')::date
  group by m.month
  order by m.month;
$$;

create or replace function public.wallet_category_breakdown(p_family_id uuid, p_month date)
returns table (type public.wallet_tx_type, category text, total_sen bigint, tx_count int)
language sql
stable
set search_path = ''
as $$
  select type, category, sum(amount_sen)::bigint, count(*)::int
  from public.wallet_transactions
  where family_id = p_family_id
    and occurred_on >= date_trunc('month', p_month)::date
    and occurred_on < (date_trunc('month', p_month) + interval '1 month')::date
  group by type, category
  order by sum(amount_sen) desc;
$$;
