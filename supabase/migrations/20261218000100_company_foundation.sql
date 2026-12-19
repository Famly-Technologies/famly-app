-- =============================================================================
-- Famly Business Console :: Phase 2 foundation
--
-- Internal back-office schemas that live in the same Supabase project as the
-- Famly app but are fully isolated from it:
--
--   company      private: admins, audit log, company profile, products.
--   analytics    private: snapshots and rollups (tables arrive in later phases).
--   console_api  the ONLY callable surface for the console. SECURITY DEFINER
--                functions that check the caller is an active admin (and MFA,
--                aal2) on every call. Nothing else in this file is reachable by
--                anon or authenticated.
--
-- This migration does not touch any existing public table, policy or grant.
-- App users share auth.users with admins: calling console_api with an app
-- user's JWT fails with FORBIDDEN because they are not in company.admin_users.
--
-- The first OWNER is NOT seeded here (no personal data in migrations). After
-- applying, run once as the postgres role:
--   select company.bootstrap_owner('<owner email of an existing account>');
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Schemas and default privileges
-- ---------------------------------------------------------------------------
create schema company;
create schema analytics;
create schema console_api;

revoke all on schema company, analytics, console_api from public;
-- console_api is the only schema app-facing roles may resolve names in.
grant usage on schema console_api to authenticated;

alter default privileges in schema company revoke all on tables from public, anon, authenticated;
alter default privileges in schema analytics revoke all on tables from public, anon, authenticated;
alter default privileges in schema console_api revoke all on tables from public, anon, authenticated;
alter default privileges in schema company revoke execute on functions from public;
alter default privileges in schema analytics revoke execute on functions from public;
alter default privileges in schema console_api revoke execute on functions from public;

-- ---------------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------------
create type company.admin_role as enum ('OWNER', 'ADMIN', 'FINANCE', 'VIEWER');
create type company.admin_status as enum ('ACTIVE', 'DISABLED');

-- Raise an error whose MESSAGE is a stable machine-readable code (the console
-- maps codes to messages), mirroring public.raise_app_error.
create function company.raise_error(p_code text)
returns void
language plpgsql
set search_path = ''
as $$
begin
  raise exception '%', p_code using errcode = 'P0001';
end;
$$;

-- Text -> enum without leaking cast errors; NULL when not a valid value.
-- console_api takes roles as text so callers never need the company schema.
create function company.parse_role(p text)
returns company.admin_role
language sql
immutable
set search_path = ''
as $$
  select case when p in ('OWNER', 'ADMIN', 'FINANCE', 'VIEWER') then p::company.admin_role end;
$$;

create function company.parse_status(p text)
returns company.admin_status
language sql
immutable
set search_path = ''
as $$
  select case when p in ('ACTIVE', 'DISABLED') then p::company.admin_status end;
$$;

-- ---------------------------------------------------------------------------
-- Products (multi-product from day one; Famly is the first)
-- ---------------------------------------------------------------------------
create table company.products (
  id text primary key check (id ~ '^[a-z][a-z0-9_]{1,31}$'),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
insert into company.products (id, name) values ('famly', 'Famly');

-- ---------------------------------------------------------------------------
-- Company profile (exactly one row)
-- ---------------------------------------------------------------------------
create table company.company_profile (
  id boolean primary key default true check (id),
  legal_name text not null check (char_length(btrim(legal_name)) between 1 and 120),
  registration_no text check (registration_no is null or char_length(registration_no) <= 40),
  -- Reporting currency. All console money is BIGINT sen in this currency.
  currency char(3) not null default 'MYR' check (currency = 'MYR'),
  timezone text not null default 'Asia/Kuala_Lumpur' check (char_length(timezone) between 1 and 64),
  default_product_id text not null default 'famly' references company.products (id),
  updated_by uuid,
  updated_at timestamptz not null default now()
);
insert into company.company_profile (legal_name) values ('Famly Technologies');

create trigger company_profile_updated_at
  before update on company.company_profile
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Admin users. No public registration: rows are created only by
-- bootstrap_owner() (postgres) or console_api.add_admin() (OWNER).
-- ---------------------------------------------------------------------------
create table company.admin_users (
  user_id uuid primary key references auth.users (id) on delete cascade,
  role company.admin_role not null,
  status company.admin_status not null default 'ACTIVE',
  display_name text check (display_name is null or char_length(btrim(display_name)) between 1 and 80),
  invited_by uuid,
  last_seen_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- Exactly one OWNER at most.
create unique index admin_users_one_owner on company.admin_users ((true)) where role = 'OWNER';

create trigger admin_users_updated_at
  before update on company.admin_users
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Audit log: append-only. actor_id has no foreign key on purpose, so entries
-- survive the deletion of the admin's account.
-- ---------------------------------------------------------------------------
create table company.admin_audit_logs (
  id bigint generated always as identity primary key,
  actor_id uuid,
  actor_role company.admin_role,
  action text not null check (action ~ '^[a-z][a-z0-9_]*(\.[a-z0-9_]+)+$' and char_length(action) <= 64),
  entity_type text check (entity_type is null or entity_type ~ '^[a-z][a-z0-9_]{0,31}$'),
  entity_id text check (entity_id is null or char_length(entity_id) <= 64),
  product_id text references company.products (id),
  details jsonb not null default '{}'::jsonb
    check (jsonb_typeof(details) = 'object' and pg_column_size(details) <= 8192),
  -- Reported by the console server (Vercel request headers); informational only.
  ip inet,
  user_agent text check (user_agent is null or char_length(user_agent) <= 300),
  created_at timestamptz not null default now()
);
create index admin_audit_logs_created_idx on company.admin_audit_logs (created_at desc);
create index admin_audit_logs_actor_idx on company.admin_audit_logs (actor_id, created_at desc);
create index admin_audit_logs_action_idx on company.admin_audit_logs (action, created_at desc);

create function company.audit_log_immutable()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  perform company.raise_error('AUDIT_LOG_IMMUTABLE');
  return null;
end;
$$;
create trigger admin_audit_logs_no_update_delete
  before update or delete on company.admin_audit_logs
  for each row execute function company.audit_log_immutable();
create trigger admin_audit_logs_no_truncate
  before truncate on company.admin_audit_logs
  for each statement execute function company.audit_log_immutable();

-- ---------------------------------------------------------------------------
-- Lock down every table: RLS on, no policies, no grants. All access goes
-- through the SECURITY DEFINER functions below.
-- ---------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array['products', 'company_profile', 'admin_users', 'admin_audit_logs'] loop
    execute format('alter table company.%I enable row level security', t);
    execute format('revoke all on company.%I from public, anon, authenticated', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Internal helpers (not callable by anon / authenticated)
-- ---------------------------------------------------------------------------

-- Authorize the caller. Returns their role, or raises:
--   NOT_AUTHENTICATED  no JWT
--   FORBIDDEN          not an ACTIVE admin, or role not in p_allowed
--   MFA_REQUIRED       session is not aal2 (TOTP verified); skipped when p_need_mfa = false
create function company.require_role(p_allowed company.admin_role[], p_need_mfa boolean default true)
returns company.admin_role
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_role company.admin_role;
begin
  if v_uid is null then
    perform company.raise_error('NOT_AUTHENTICATED');
  end if;
  select role into v_role
  from company.admin_users
  where user_id = v_uid and status = 'ACTIVE';
  if v_role is null or not (v_role = any (p_allowed)) then
    perform company.raise_error('FORBIDDEN');
  end if;
  if p_need_mfa and coalesce(auth.jwt() ->> 'aal', 'aal1') <> 'aal2' then
    perform company.raise_error('MFA_REQUIRED');
  end if;
  return v_role;
end;
$$;

create function company.write_audit(
  p_action text,
  p_entity_type text default null,
  p_entity_id text default null,
  p_details jsonb default '{}'::jsonb,
  p_ip inet default null,
  p_user_agent text default null
)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into company.admin_audit_logs (actor_id, actor_role, action, entity_type, entity_id, details, ip, user_agent)
  values (
    auth.uid(),
    (select role from company.admin_users where user_id = auth.uid()),
    p_action, p_entity_type, p_entity_id, coalesce(p_details, '{}'::jsonb), p_ip, left(p_user_agent, 300)
  );
$$;

-- One-time bootstrap of the first OWNER, by email of an EXISTING auth account.
-- Callable only by the postgres role (SQL editor / CLI), never by API roles.
create function company.bootstrap_owner(p_email text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid;
begin
  if exists (select 1 from company.admin_users where role = 'OWNER') then
    perform company.raise_error('OWNER_EXISTS');
  end if;
  select id into v_uid from auth.users where lower(email) = lower(btrim(p_email));
  if v_uid is null then
    perform company.raise_error('USER_NOT_FOUND');
  end if;
  insert into company.admin_users (user_id, role) values (v_uid, 'OWNER');
  insert into company.admin_audit_logs (actor_id, actor_role, action, entity_type, entity_id)
  values (null, null, 'admin.owner_bootstrapped', 'admin_user', v_uid::text);
  return v_uid;
end;
$$;

-- ---------------------------------------------------------------------------
-- console_api: the console's callable surface
-- ---------------------------------------------------------------------------

-- Who am I? Works before MFA (aal1) so the console can route the admin to
-- TOTP enrollment / verification. Non-admins get FORBIDDEN.
create function console_api.me()
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_role company.admin_role := company.require_role(array['OWNER', 'ADMIN', 'FINANCE', 'VIEWER']::company.admin_role[], false);
  v_aal text := coalesce(auth.jwt() ->> 'aal', 'aal1');
  v_row company.admin_users;
begin
  update company.admin_users
    set last_seen_at = now()
    where user_id = auth.uid()
      and (last_seen_at is null or last_seen_at < now() - interval '5 minutes')
    returning * into v_row;
  if v_row.user_id is null then
    select * into v_row from company.admin_users where user_id = auth.uid();
  end if;
  return jsonb_build_object(
    'user_id', v_row.user_id,
    'role', v_role,
    'display_name', v_row.display_name,
    'aal', v_aal,
    'mfa_verified', v_aal = 'aal2'
  );
end;
$$;

create function console_api.get_company_profile()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_profile jsonb;
begin
  perform company.require_role(array['OWNER', 'ADMIN', 'FINANCE', 'VIEWER']::company.admin_role[]);
  select jsonb_build_object(
    'legal_name', legal_name,
    'registration_no', registration_no,
    'currency', currency,
    'timezone', timezone,
    'default_product_id', default_product_id,
    'updated_at', updated_at
  ) into v_profile
  from company.company_profile;
  return v_profile;
end;
$$;

create function console_api.update_company_profile(
  p_legal_name text,
  p_registration_no text,
  p_timezone text,
  p_ip inet default null,
  p_user_agent text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_before jsonb;
  v_after jsonb;
begin
  perform company.require_role(array['OWNER']::company.admin_role[]);
  if p_timezone is null or not exists (select 1 from pg_catalog.pg_timezone_names where name = p_timezone) then
    perform company.raise_error('INVALID_TIMEZONE');
  end if;
  if p_legal_name is null or char_length(btrim(p_legal_name)) not between 1 and 120
     or (p_registration_no is not null and char_length(btrim(p_registration_no)) > 40) then
    perform company.raise_error('INVALID_INPUT');
  end if;

  select to_jsonb(p) - 'id' - 'updated_at' - 'updated_by' into v_before from company.company_profile p;
  update company.company_profile
    set legal_name = btrim(p_legal_name),
        registration_no = nullif(btrim(p_registration_no), ''),
        timezone = p_timezone,
        updated_by = auth.uid();
  select to_jsonb(p) - 'id' - 'updated_at' - 'updated_by' into v_after from company.company_profile p;

  perform company.write_audit('company_profile.updated', 'company_profile', null,
    jsonb_build_object('before', v_before, 'after', v_after), p_ip, p_user_agent);
end;
$$;

create function console_api.list_products()
returns table (id text, name text, is_active boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform company.require_role(array['OWNER', 'ADMIN', 'FINANCE', 'VIEWER']::company.admin_role[]);
  return query select p.id, p.name, p.is_active from company.products p order by p.created_at;
end;
$$;

-- Admin management (OWNER only in this phase).
create function console_api.list_admins()
returns table (
  user_id uuid,
  email text,
  display_name text,
  role text,
  status text,
  last_seen_at timestamptz,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform company.require_role(array['OWNER', 'ADMIN']::company.admin_role[]);
  return query
    select a.user_id, u.email::text, a.display_name, a.role::text, a.status::text, a.last_seen_at, a.created_at
    from company.admin_users a
    join auth.users u on u.id = a.user_id
    order by a.created_at;
end;
$$;

-- Grant console access to an EXISTING account (the person signs up / signs in
-- with Supabase Auth first). OWNER cannot be granted here.
create function console_api.add_admin(
  p_email text,
  p_role text,
  p_display_name text default null,
  p_ip inet default null,
  p_user_agent text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid;
  v_role company.admin_role := company.parse_role(p_role);
begin
  perform company.require_role(array['OWNER']::company.admin_role[]);
  if v_role is null or v_role = 'OWNER' then
    perform company.raise_error('INVALID_ROLE');
  end if;
  select id into v_uid from auth.users where lower(email) = lower(btrim(p_email));
  if v_uid is null then
    perform company.raise_error('USER_NOT_FOUND');
  end if;
  if exists (select 1 from company.admin_users where user_id = v_uid) then
    perform company.raise_error('ALREADY_ADMIN');
  end if;
  insert into company.admin_users (user_id, role, display_name, invited_by)
  values (v_uid, v_role, nullif(btrim(p_display_name), ''), auth.uid());
  perform company.write_audit('admin.added', 'admin_user', v_uid::text,
    jsonb_build_object('role', v_role), p_ip, p_user_agent);
  return v_uid;
end;
$$;

-- Change another admin's role and/or status. The OWNER row is immutable here
-- (ownership transfer is a separate, later feature).
create function console_api.update_admin(
  p_user_id uuid,
  p_role text,
  p_status text,
  p_ip inet default null,
  p_user_agent text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old company.admin_users;
  v_role company.admin_role := company.parse_role(p_role);
  v_status company.admin_status := company.parse_status(p_status);
begin
  perform company.require_role(array['OWNER']::company.admin_role[]);
  select * into v_old from company.admin_users where user_id = p_user_id for update;
  if v_old.user_id is null then
    perform company.raise_error('NOT_FOUND');
  end if;
  if v_old.role = 'OWNER' then
    perform company.raise_error('CANNOT_CHANGE_OWNER');
  end if;
  if v_role is null or v_role = 'OWNER' or v_status is null then
    perform company.raise_error('INVALID_ROLE');
  end if;
  update company.admin_users set role = v_role, status = v_status where user_id = p_user_id;
  perform company.write_audit('admin.updated', 'admin_user', p_user_id::text,
    jsonb_build_object(
      'before', jsonb_build_object('role', v_old.role, 'status', v_old.status),
      'after', jsonb_build_object('role', v_role, 'status', v_status)
    ), p_ip, p_user_agent);
end;
$$;

create function console_api.list_audit_logs(
  p_limit int default 50,
  p_before_id bigint default null,
  p_action_prefix text default null
)
returns table (
  id bigint,
  actor_id uuid,
  actor_role text,
  action text,
  entity_type text,
  entity_id text,
  product_id text,
  details jsonb,
  ip inet,
  user_agent text,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform company.require_role(array['OWNER', 'ADMIN']::company.admin_role[]);
  return query
    select l.id, l.actor_id, l.actor_role::text, l.action, l.entity_type, l.entity_id, l.product_id,
           l.details, l.ip, l.user_agent, l.created_at
    from company.admin_audit_logs l
    where (p_before_id is null or l.id < p_before_id)
      and (p_action_prefix is null or l.action like replace(replace(p_action_prefix, '%', ''), '_', '\_') || '%')
    order by l.id desc
    limit least(greatest(coalesce(p_limit, 50), 1), 200);
end;
$$;

-- Events the console server records on the admin's behalf (sign-in, exports,
-- report downloads, PII reveals). Only these prefixes are accepted, so a caller
-- cannot forge admin.* or company_profile.* entries.
create function console_api.record_event(
  p_action text,
  p_entity_type text default null,
  p_entity_id text default null,
  p_details jsonb default '{}'::jsonb,
  p_ip inet default null,
  p_user_agent text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- session.* may be recorded before MFA completes (e.g. session.mfa_failed).
  perform company.require_role(array['OWNER', 'ADMIN', 'FINANCE', 'VIEWER']::company.admin_role[],
                               p_action is null or p_action not like 'session.%');
  if p_action is null
     or p_action !~ '^(session|export|report|view)\.[a-z0-9_]+(\.[a-z0-9_]+)*$'
     or char_length(p_action) > 64 then
    perform company.raise_error('INVALID_ACTION');
  end if;
  if p_details is not null and (jsonb_typeof(p_details) <> 'object' or pg_column_size(p_details) > 8192) then
    perform company.raise_error('INVALID_INPUT');
  end if;
  perform company.write_audit(p_action, p_entity_type, left(p_entity_id, 64), p_details, p_ip, p_user_agent);
end;
$$;

-- ---------------------------------------------------------------------------
-- Function privileges: deny everything, then allow the console_api surface to
-- authenticated (each function re-checks admin role + MFA itself).
-- ---------------------------------------------------------------------------
revoke execute on all functions in schema company from public, anon, authenticated;
revoke execute on all functions in schema console_api from public, anon, authenticated;

grant execute on function
  console_api.me(),
  console_api.get_company_profile(),
  console_api.update_company_profile(text, text, text, inet, text),
  console_api.list_products(),
  console_api.list_admins(),
  console_api.add_admin(text, text, text, inet, text),
  console_api.update_admin(uuid, text, text, inet, text),
  console_api.list_audit_logs(int, bigint, text),
  console_api.record_event(text, text, text, jsonb, inet, text)
to authenticated;
