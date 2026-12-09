-- =============================================================================
-- Famly :: 0100 foundation
-- Extensions, enums, shared utility functions, profiles and app configuration.
-- All money is stored as BIGINT minor units (sen). Never use floating point.
-- =============================================================================

create extension if not exists pgcrypto with schema extensions;
create extension if not exists "uuid-ossp" with schema extensions;

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------
create type public.family_role as enum ('OWNER', 'ADMIN', 'MEMBER');
create type public.split_type as enum ('EQUAL', 'CUSTOM');
create type public.wallet_tx_type as enum ('INCOME', 'EXPENSE');
create type public.bill_recurrence as enum ('NONE', 'WEEKLY', 'MONTHLY', 'YEARLY', 'CUSTOM');
create type public.event_recurrence as enum ('NONE', 'DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY');
create type public.subscription_plan as enum ('FREE', 'PLUS');
create type public.subscription_status as enum ('ACTIVE', 'TRIALING', 'GRACE', 'EXPIRED', 'CANCELLED');
create type public.subscription_provider as enum ('NONE', 'REVENUECAT', 'APPLE', 'GOOGLE', 'MOCK');
create type public.billing_period as enum ('MONTHLY', 'YEARLY');
create type public.finance_visibility as enum ('ALL_MEMBERS', 'ADMINS_ONLY');

-- ---------------------------------------------------------------------------
-- Lock down default privileges: anonymous users get nothing in public schema.
-- ---------------------------------------------------------------------------
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke all on functions from anon;
alter default privileges in schema public revoke execute on functions from public;

-- ---------------------------------------------------------------------------
-- Utility functions
-- ---------------------------------------------------------------------------

-- Today's date in the product timezone (Asia/Kuala_Lumpur, UTC+8, no DST).
create or replace function public.today_kl()
returns date
language sql
stable
set search_path = ''
as $$
  select (now() at time zone 'Asia/Kuala_Lumpur')::date;
$$;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- Raise an application error whose MESSAGE is a stable machine-readable code.
-- The mobile client maps these codes to localized messages.
create or replace function public.raise_app_error(p_code text)
returns void
language plpgsql
set search_path = ''
as $$
begin
  raise exception '%', p_code using errcode = 'P0001';
end;
$$;

-- ---------------------------------------------------------------------------
-- App configuration (server-only flags). No client access at all.
-- ---------------------------------------------------------------------------
create table public.app_config (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now()
);
alter table public.app_config enable row level security;
revoke all on public.app_config from anon, authenticated;

-- Mock billing is OFF by default. Only enable on local/dev projects:
--   update public.app_config set value = 'true' where key = 'allow_mock_billing';
insert into public.app_config (key, value) values ('allow_mock_billing', 'false');

create or replace function public.config_flag(p_key text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select value = 'true' from public.app_config where key = p_key), false);
$$;
revoke all on function public.config_flag(text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Profiles (1:1 with auth.users)
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null default '' check (char_length(full_name) <= 80),
  avatar_path text check (avatar_path is null or char_length(avatar_path) <= 300),
  preferred_language text not null default 'en' check (preferred_language in ('en', 'ms')),
  currency char(3) not null default 'MYR' check (currency ~ '^[A-Z]{3}$'),
  timezone text not null default 'Asia/Kuala_Lumpur' check (char_length(timezone) between 1 and 64),
  onboarded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- Auto-create a profile row whenever a user signs up.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_lang text := coalesce(new.raw_user_meta_data ->> 'preferred_language', 'en');
begin
  if v_lang not in ('en', 'ms') then
    v_lang := 'en';
  end if;
  insert into public.profiles (id, full_name, preferred_language)
  values (
    new.id,
    left(coalesce(new.raw_user_meta_data ->> 'full_name', ''), 80),
    v_lang
  )
  on conflict (id) do nothing;

  insert into public.notification_preferences (user_id)
  values (new.id)
  on conflict (user_id) do nothing;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Notification preferences & push tokens (per user)
-- ---------------------------------------------------------------------------
create table public.notification_preferences (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  bills_upcoming boolean not null default true,
  bills_overdue boolean not null default true,
  settlements boolean not null default true,
  events boolean not null default true,
  invitations boolean not null default true,
  shopping boolean not null default false,
  bill_reminder_days smallint not null default 1 check (bill_reminder_days between 0 and 14),
  updated_at timestamptz not null default now()
);

create trigger notification_preferences_updated_at
  before update on public.notification_preferences
  for each row execute function public.set_updated_at();

create table public.push_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  token text not null unique check (char_length(token) between 10 and 300),
  platform text not null check (platform in ('ios', 'android', 'web')),
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);
create index push_tokens_user_idx on public.push_tokens (user_id);

-- Server-side dedupe ledger for remote notifications (written by Edge Functions
-- using the service role; never by clients).
create table public.notification_log (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null,
  entity_id uuid not null,
  ref_date date not null,
  sent_at timestamptz not null default now(),
  unique (user_id, kind, entity_id, ref_date)
);

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
