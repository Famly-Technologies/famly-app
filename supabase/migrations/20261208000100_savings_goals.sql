-- =============================================================================
-- Famly :: 1000 savings goals ("Tabung Matlamat") — a Famly Plus module.
--
-- Goals are a LEDGER of what the family says it has set aside. Famly does not
-- hold, move or safeguard money; entries are records only.
--
-- Plan gating (server-enforced, never trusted from the client):
--   * Creating/updating goals and adding entries requires an active Plus plan.
--   * After a downgrade the data stays readable and deletable (read-only), so
--     families never lose their history.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Entitlements: add the savings_goals flag. Keep in sync with
-- src/features/subscription/entitlements.ts.
-- ---------------------------------------------------------------------------
create or replace function public.family_entitlements(p_family_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select case when public.family_has_plus(p_family_id) then
    jsonb_build_object(
      'plan', 'PLUS',
      'max_members', 15,
      'max_active_shopping_lists', 50,
      'history_months', null,
      'max_budgets', 50,
      'max_event_reminders', 3,
      'advanced_insights', true,
      'insight_months', 12,
      'savings_goals', true
    )
  else
    jsonb_build_object(
      'plan', 'FREE',
      'max_members', 5,
      'max_active_shopping_lists', 1,
      'history_months', 6,
      'max_budgets', 3,
      'max_event_reminders', 1,
      'advanced_insights', false,
      'insight_months', 3,
      'savings_goals', false
    )
  end;
$$;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table public.savings_goals (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  icon text not null default 'wallet' check (icon ~ '^[a-z][a-z-]{0,31}$'),
  target_sen bigint not null check (target_sen > 0 and target_sen <= 1000000000),
  target_date date,
  notes text check (notes is null or char_length(notes) <= 500),
  completed_at timestamptz,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, family_id)
);
create index savings_goals_family_idx on public.savings_goals (family_id, created_at desc);

-- Positive amount = money set aside, negative = taken out of the goal.
create table public.savings_goal_entries (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null,
  goal_id uuid not null,
  amount_sen bigint not null check (amount_sen <> 0 and abs(amount_sen) <= 1000000000),
  member_id uuid references public.profiles (id) on delete set null,
  entry_date date not null,
  note text check (note is null or char_length(note) <= 200),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (goal_id, family_id) references public.savings_goals (id, family_id) on delete cascade
);
create index savings_goal_entries_goal_idx on public.savings_goal_entries (goal_id, entry_date desc);
create index savings_goal_entries_family_idx on public.savings_goal_entries (family_id);

create trigger savings_goals_updated_at
  before update on public.savings_goals
  for each row execute function public.set_updated_at();
create trigger savings_goals_created_by
  before insert on public.savings_goals
  for each row execute function public.stamp_created_by();
create trigger savings_goal_entries_created_by
  before insert on public.savings_goal_entries
  for each row execute function public.stamp_created_by();
create trigger savings_goal_entries_member_ref
  before insert on public.savings_goal_entries
  for each row execute function public.ensure_family_member_ref('member_id');

-- ---------------------------------------------------------------------------
-- Plan gate + invariants
-- ---------------------------------------------------------------------------
create or replace function public.enforce_savings_goal_rules()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Triggers run before RLS: deny outsiders first so the plan is not leaked.
  if not public.can_view_finance(new.family_id) then
    perform public.raise_app_error('FORBIDDEN');
  end if;
  if not public.family_has_plus(new.family_id) then
    perform public.raise_app_error('PLUS_REQUIRED');
  end if;
  if tg_op = 'INSERT'
     and (select count(*) from public.savings_goals where family_id = new.family_id and completed_at is null) >= 30 then
    perform public.raise_app_error('GOAL_LIMIT_REACHED');
  end if;
  return new;
end;
$$;
create trigger savings_goals_rules
  before insert or update on public.savings_goals
  for each row execute function public.enforce_savings_goal_rules();

create or replace function public.enforce_savings_entry_rules()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_saved bigint;
begin
  -- Triggers run before RLS: deny outsiders first so the plan is not leaked.
  if not public.can_view_finance(new.family_id) then
    perform public.raise_app_error('FORBIDDEN');
  end if;
  if not public.family_has_plus(new.family_id) then
    perform public.raise_app_error('PLUS_REQUIRED');
  end if;
  -- Serialise entries per goal so concurrent withdrawals cannot overdraw it.
  perform 1 from public.savings_goals where id = new.goal_id for update;
  select coalesce(sum(amount_sen), 0) into v_saved
  from public.savings_goal_entries where goal_id = new.goal_id;
  if v_saved + new.amount_sen < 0 then
    perform public.raise_app_error('GOAL_BALANCE_NEGATIVE');
  end if;
  return new;
end;
$$;
create trigger savings_goal_entries_rules
  before insert on public.savings_goal_entries
  for each row execute function public.enforce_savings_entry_rules();

-- Activity: contributions, withdrawals and reaching the target.
create or replace function public.savings_entry_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_goal record;
  v_saved bigint;
begin
  select name, target_sen into v_goal from public.savings_goals where id = new.goal_id;
  select coalesce(sum(amount_sen), 0) into v_saved
  from public.savings_goal_entries where goal_id = new.goal_id;
  perform public.log_activity(new.family_id,
    case when new.amount_sen > 0 then 'goal.contributed' else 'goal.withdrawn' end,
    'goal', new.goal_id, v_goal.name);
  if new.amount_sen > 0 and v_saved >= v_goal.target_sen and v_saved - new.amount_sen < v_goal.target_sen then
    perform public.log_activity(new.family_id, 'goal.reached', 'goal', new.goal_id, v_goal.name);
  end if;
  return new;
end;
$$;
create trigger savings_goal_entries_activity
  after insert on public.savings_goal_entries
  for each row execute function public.savings_entry_activity();

create trigger savings_goals_activity after insert on public.savings_goals
  for each row execute function public.activity_trigger('goal.created', 'goal', 'name');

-- ---------------------------------------------------------------------------
-- RLS + column grants (respect finance visibility, like the wallet)
-- ---------------------------------------------------------------------------
alter table public.savings_goals enable row level security;
alter table public.savings_goal_entries enable row level security;
revoke all on public.savings_goals from anon, authenticated;
revoke all on public.savings_goal_entries from anon, authenticated;

grant select, delete on public.savings_goals to authenticated;
grant insert (family_id, name, icon, target_sen, target_date, notes) on public.savings_goals to authenticated;
grant update (name, icon, target_sen, target_date, notes, completed_at) on public.savings_goals to authenticated;

create policy savings_goals_select on public.savings_goals for select to authenticated
  using (public.can_view_finance(family_id));
create policy savings_goals_insert on public.savings_goals for insert to authenticated
  with check (public.can_view_finance(family_id));
create policy savings_goals_update on public.savings_goals for update to authenticated
  using (public.can_view_finance(family_id) and (created_by = (select auth.uid()) or public.is_family_admin(family_id)))
  with check (public.can_view_finance(family_id));
create policy savings_goals_delete on public.savings_goals for delete to authenticated
  using (public.can_view_finance(family_id) and (created_by = (select auth.uid()) or public.is_family_admin(family_id)));

grant select, delete on public.savings_goal_entries to authenticated;
grant insert (family_id, goal_id, amount_sen, member_id, entry_date, note) on public.savings_goal_entries to authenticated;

create policy savings_goal_entries_select on public.savings_goal_entries for select to authenticated
  using (public.can_view_finance(family_id));
create policy savings_goal_entries_insert on public.savings_goal_entries for insert to authenticated
  with check (public.can_view_finance(family_id));
create policy savings_goal_entries_delete on public.savings_goal_entries for delete to authenticated
  using (public.can_view_finance(family_id) and (created_by = (select auth.uid()) or public.is_family_admin(family_id)));

-- Deleting an entry must not leave the goal below zero.
create or replace function public.enforce_savings_entry_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_saved bigint;
begin
  -- Cascades from a deleted goal skip the check (the goal row is already gone).
  if not exists (select 1 from public.savings_goals where id = old.goal_id) then
    return old;
  end if;
  perform 1 from public.savings_goals where id = old.goal_id for update;
  select coalesce(sum(amount_sen), 0) into v_saved
  from public.savings_goal_entries where goal_id = old.goal_id;
  if v_saved - old.amount_sen < 0 then
    perform public.raise_app_error('GOAL_BALANCE_NEGATIVE');
  end if;
  return old;
end;
$$;
create trigger savings_goal_entries_delete_rules
  before delete on public.savings_goal_entries
  for each row execute function public.enforce_savings_entry_delete();

-- ---------------------------------------------------------------------------
-- Realtime + function privileges
-- ---------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.savings_goals, public.savings_goal_entries;
  end if;
end $$;

revoke execute on function
  public.enforce_savings_goal_rules(),
  public.enforce_savings_entry_rules(),
  public.savings_entry_activity(),
  public.enforce_savings_entry_delete()
from public, anon, authenticated;
