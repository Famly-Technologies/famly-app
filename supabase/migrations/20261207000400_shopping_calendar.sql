-- =============================================================================
-- Famly :: 0400 shopping lists and family calendar
-- =============================================================================

create table public.shopping_lists (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  archived_at timestamptz,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, family_id)
);
create index shopping_lists_family_idx on public.shopping_lists (family_id, archived_at);

create trigger shopping_lists_updated_at
  before update on public.shopping_lists
  for each row execute function public.set_updated_at();
create trigger shopping_lists_created_by
  before insert on public.shopping_lists
  for each row execute function public.stamp_created_by();

-- FREE: 1 active (non-archived) list. PLUS: many.
create or replace function public.enforce_shopping_list_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_max int := (public.family_entitlements(new.family_id) ->> 'max_active_shopping_lists')::int;
begin
  if new.archived_at is null and (tg_op = 'INSERT' or old.archived_at is not null) then
    if (select count(*) from public.shopping_lists
        where family_id = new.family_id and archived_at is null and id <> new.id) >= v_max then
      perform public.raise_app_error('SHOPPING_LIST_LIMIT_REACHED');
    end if;
  end if;
  return new;
end;
$$;
create trigger shopping_lists_limit
  before insert or update of archived_at on public.shopping_lists
  for each row execute function public.enforce_shopping_list_limit();

create table public.shopping_items (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null,
  list_id uuid not null,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  quantity int not null default 1 check (quantity between 1 and 9999),
  unit text check (unit is null or char_length(unit) <= 16),
  estimated_price_sen bigint check (estimated_price_sen is null or (estimated_price_sen >= 0 and estimated_price_sen <= 100000000)),
  category text not null default 'other' check (category ~ '^[a-z_]{1,32}$'),
  assigned_to uuid references public.profiles (id) on delete set null,
  notes text check (notes is null or char_length(notes) <= 500),
  is_purchased boolean not null default false,
  purchased_by uuid references public.profiles (id) on delete set null,
  purchased_at timestamptz,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (list_id, family_id) references public.shopping_lists (id, family_id) on delete cascade
);
create index shopping_items_list_idx on public.shopping_items (list_id, is_purchased, created_at);

create trigger shopping_items_updated_at
  before update on public.shopping_items
  for each row execute function public.set_updated_at();
create trigger shopping_items_created_by
  before insert on public.shopping_items
  for each row execute function public.stamp_created_by();
create trigger shopping_items_assignee_ref
  before insert or update on public.shopping_items
  for each row execute function public.ensure_family_member_ref('assigned_to');

-- Purchased metadata is server-stamped.
create or replace function public.shopping_items_stamp_purchase()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.is_purchased and (tg_op = 'INSERT' or not old.is_purchased) then
    new.purchased_by := auth.uid();
    new.purchased_at := now();
  elsif not new.is_purchased then
    new.purchased_by := null;
    new.purchased_at := null;
  end if;
  return new;
end;
$$;
create trigger shopping_items_purchase
  before insert or update on public.shopping_items
  for each row execute function public.shopping_items_stamp_purchase();

-- ---------------------------------------------------------------------------
-- Calendar
-- ---------------------------------------------------------------------------
create table public.calendar_events (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 100),
  description text check (description is null or char_length(description) <= 1000),
  location text check (location is null or char_length(location) <= 160),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  all_day boolean not null default false,
  recurrence public.event_recurrence not null default 'NONE',
  recurrence_until date,
  reminder_minutes int[] not null default '{}',
  color text check (color is null or color ~ '^#[0-9A-Fa-f]{6}$'),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at >= starts_at),
  check (ends_at - starts_at <= interval '31 days'),
  check (cardinality(reminder_minutes) <= 3),
  check (reminder_minutes <@ array[0, 5, 10, 15, 30, 60, 120, 1440, 2880, 10080]),
  unique (id, family_id)
);
create index calendar_events_family_start_idx on public.calendar_events (family_id, starts_at);

create trigger calendar_events_updated_at
  before update on public.calendar_events
  for each row execute function public.set_updated_at();
create trigger calendar_events_created_by
  before insert on public.calendar_events
  for each row execute function public.stamp_created_by();

-- FREE: max 1 reminder per event. PLUS: up to 3.
create or replace function public.enforce_event_reminders()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if cardinality(new.reminder_minutes) > (public.family_entitlements(new.family_id) ->> 'max_event_reminders')::int then
    perform public.raise_app_error('REMINDER_LIMIT_REACHED');
  end if;
  return new;
end;
$$;
create trigger calendar_events_reminders
  before insert or update of reminder_minutes on public.calendar_events
  for each row execute function public.enforce_event_reminders();

create table public.event_participants (
  event_id uuid not null,
  family_id uuid not null,
  user_id uuid not null references public.profiles (id) on delete cascade,
  primary key (event_id, user_id),
  foreign key (event_id, family_id) references public.calendar_events (id, family_id) on delete cascade
);
create index event_participants_user_idx on public.event_participants (user_id);

create trigger event_participants_member_ref
  before insert on public.event_participants
  for each row execute function public.ensure_family_member_ref('user_id');
