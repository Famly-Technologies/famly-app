-- =============================================================================
-- Famly :: 0200 families, membership, invitations, subscriptions, activity
-- =============================================================================

create table public.families (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 60),
  avatar_path text check (avatar_path is null or char_length(avatar_path) <= 300),
  owner_id uuid references public.profiles (id) on delete set null,
  created_by uuid references public.profiles (id) on delete set null,
  finance_visibility public.finance_visibility not null default 'ALL_MEMBERS',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger families_updated_at
  before update on public.families
  for each row execute function public.set_updated_at();

create table public.family_members (
  family_id uuid not null references public.families (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role public.family_role not null default 'MEMBER',
  joined_at timestamptz not null default now(),
  primary key (family_id, user_id)
);

-- MVP rule: a user belongs to at most ONE family group at a time.
create unique index family_members_one_family_per_user on public.family_members (user_id);
-- Exactly one OWNER per family.
create unique index family_members_one_owner on public.family_members (family_id) where role = 'OWNER';

-- ---------------------------------------------------------------------------
-- Subscriptions: one row per family. Written ONLY by trusted server code
-- (billing webhooks via service role, or the guarded dev mock RPC).
-- ---------------------------------------------------------------------------
create table public.subscriptions (
  family_id uuid primary key references public.families (id) on delete cascade,
  plan public.subscription_plan not null default 'FREE',
  status public.subscription_status not null default 'ACTIVE',
  provider public.subscription_provider not null default 'NONE',
  billing_period public.billing_period,
  current_period_end timestamptz,
  will_renew boolean not null default false,
  provider_customer_id text,
  provider_product_id text,
  updated_at timestamptz not null default now()
);

create trigger subscriptions_updated_at
  before update on public.subscriptions
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Membership helper functions (SECURITY DEFINER to avoid recursive RLS).
-- ---------------------------------------------------------------------------
create or replace function public.family_role_of(p_family_id uuid)
returns public.family_role
language sql
stable
security definer
set search_path = ''
as $$
  select role from public.family_members
  where family_id = p_family_id and user_id = auth.uid();
$$;

create or replace function public.is_family_member(p_family_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.family_members
    where family_id = p_family_id and user_id = auth.uid()
  );
$$;

create or replace function public.is_family_admin(p_family_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.family_members
    where family_id = p_family_id and user_id = auth.uid() and role in ('OWNER', 'ADMIN')
  );
$$;

create or replace function public.is_user_in_family(p_family_id uuid, p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.family_members
    where family_id = p_family_id and user_id = p_user_id
  );
$$;

create or replace function public.shares_family_with(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.family_members a
    join public.family_members b on a.family_id = b.family_id
    where a.user_id = auth.uid() and b.user_id = p_user_id
  );
$$;

-- Wallet / budget visibility respects the family's finance_visibility setting.
create or replace function public.can_view_finance(p_family_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.family_members m
    join public.families f on f.id = m.family_id
    where m.family_id = p_family_id
      and m.user_id = auth.uid()
      and (f.finance_visibility = 'ALL_MEMBERS' or m.role in ('OWNER', 'ADMIN'))
  );
$$;

-- ---------------------------------------------------------------------------
-- Entitlements (server-side source of truth).
-- ---------------------------------------------------------------------------
create or replace function public.family_has_plus(p_family_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.subscriptions s
    where s.family_id = p_family_id
      and s.plan = 'PLUS'
      and s.status in ('ACTIVE', 'TRIALING', 'GRACE')
      and (s.current_period_end is null or s.current_period_end > now())
  );
$$;

-- Keep these limits in sync with src/features/subscription/entitlements.ts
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
      'insight_months', 12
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
      'insight_months', 3
    )
  end;
$$;

-- Oldest date visible for settled history on the FREE plan (NULL = unlimited).
create or replace function public.history_cutoff(p_family_id uuid)
returns date
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when public.family_has_plus(p_family_id) then null
    else (public.today_kl() - interval '6 months')::date
  end;
$$;

-- Enforce member limit on every membership insert.
create or replace function public.enforce_member_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_max int := (public.family_entitlements(new.family_id) ->> 'max_members')::int;
  v_count int;
begin
  perform 1 from public.families where id = new.family_id for update;
  select count(*) into v_count from public.family_members where family_id = new.family_id;
  if v_count >= v_max then
    perform public.raise_app_error('MEMBER_LIMIT_REACHED');
  end if;
  return new;
end;
$$;

create trigger family_members_limit
  before insert on public.family_members
  for each row execute function public.enforce_member_limit();

-- Generic guard: the user referenced by column TG_ARGV[0] must be a member of
-- NEW.family_id (NULL allowed). Used for assignee/attribution columns.
create or replace function public.ensure_family_member_ref()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_col text;
  v_user uuid;
begin
  foreach v_col in array tg_argv loop
    v_user := (to_jsonb(new) ->> v_col)::uuid;
    if v_user is not null then
      -- On UPDATE only validate when the value changed (former members may
      -- remain on historical rows).
      if tg_op = 'UPDATE' and (to_jsonb(old) ->> v_col)::uuid is not distinct from v_user then
        continue;
      end if;
      if not public.is_user_in_family(new.family_id, v_user) then
        perform public.raise_app_error('NOT_A_FAMILY_MEMBER');
      end if;
    end if;
  end loop;
  return new;
end;
$$;

-- Stamp created_by from the JWT so clients cannot forge authorship.
create or replace function public.stamp_created_by()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if auth.uid() is not null then
    new.created_by := auth.uid();
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Invitations
-- ---------------------------------------------------------------------------
create table public.family_invitations (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id) on delete cascade,
  code text not null unique check (code ~ '^[A-HJ-NP-Z2-9]{10}$'),
  created_by uuid references public.profiles (id) on delete set null,
  expires_at timestamptz not null,
  max_uses int not null default 1 check (max_uses between 1 and 20),
  use_count int not null default 0 check (use_count >= 0),
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  check (use_count <= max_uses)
);
create index family_invitations_family_idx on public.family_invitations (family_id);

-- ---------------------------------------------------------------------------
-- Ownership transfer (two-step: owner requests, target accepts).
-- ---------------------------------------------------------------------------
create table public.ownership_transfers (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id) on delete cascade,
  from_user uuid not null references public.profiles (id) on delete cascade,
  to_user uuid not null references public.profiles (id) on delete cascade,
  status text not null default 'PENDING' check (status in ('PENDING', 'ACCEPTED', 'DECLINED', 'CANCELLED', 'EXPIRED')),
  expires_at timestamptz not null default now() + interval '72 hours',
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  check (from_user <> to_user)
);
create unique index ownership_transfers_one_pending on public.ownership_transfers (family_id) where status = 'PENDING';

-- ---------------------------------------------------------------------------
-- Activity log (written by triggers / RPCs only; never by clients).
-- Contains titles and actions only — never amounts or notes.
-- ---------------------------------------------------------------------------
create table public.family_activity_logs (
  id bigint generated always as identity primary key,
  family_id uuid not null references public.families (id) on delete cascade,
  actor_id uuid references public.profiles (id) on delete set null,
  action text not null check (char_length(action) <= 64),
  entity_type text not null check (char_length(entity_type) <= 32),
  entity_id uuid,
  label text check (label is null or char_length(label) <= 120),
  created_at timestamptz not null default now()
);
create index family_activity_logs_family_created_idx on public.family_activity_logs (family_id, created_at desc);

create or replace function public.log_activity(
  p_family_id uuid,
  p_action text,
  p_entity_type text,
  p_entity_id uuid,
  p_label text
)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.family_activity_logs (family_id, actor_id, action, entity_type, entity_id, label)
  values (p_family_id, auth.uid(), p_action, p_entity_type, p_entity_id, left(p_label, 120));
$$;
