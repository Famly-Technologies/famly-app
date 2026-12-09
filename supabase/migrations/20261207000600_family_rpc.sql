-- =============================================================================
-- Famly :: 0600 family lifecycle RPCs (SECURITY DEFINER, re-check authz)
-- Errors are raised with machine-readable codes (see src/lib/errors.ts).
-- =============================================================================

create or replace function public.require_uid()
returns uuid
language plpgsql
stable
set search_path = ''
as $$
declare
  v uuid := auth.uid();
begin
  if v is null then
    perform public.raise_app_error('NOT_AUTHENTICATED');
  end if;
  return v;
end;
$$;

-- 10 characters from a 32-symbol alphabet (no I/O/0/1) ≈ 50 bits of entropy.
create or replace function public.generate_invite_code()
returns text
language plpgsql
volatile
set search_path = ''
as $$
declare
  v_alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_bytes bytea := extensions.gen_random_bytes(10);
  v_code text := '';
  i int;
begin
  for i in 0..9 loop
    v_code := v_code || substr(v_alphabet, (get_byte(v_bytes, i) % 32) + 1, 1);
  end loop;
  return v_code;
end;
$$;

create or replace function public.normalize_invite_code(p_code text)
returns text
language sql
immutable
set search_path = ''
as $$
  select upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
$$;

-- ---------------------------------------------------------------------------
create or replace function public.create_family(p_name text, p_avatar_path text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_uid();
  v_family_id uuid;
begin
  if exists (select 1 from public.family_members where user_id = v_uid) then
    perform public.raise_app_error('ALREADY_IN_FAMILY');
  end if;

  insert into public.families (name, avatar_path, owner_id, created_by)
  values (btrim(p_name), p_avatar_path, v_uid, v_uid)
  returning id into v_family_id;

  insert into public.family_members (family_id, user_id, role) values (v_family_id, v_uid, 'OWNER');
  insert into public.subscriptions (family_id) values (v_family_id);

  perform public.log_activity(v_family_id, 'family.created', 'family', v_family_id, btrim(p_name));
  return v_family_id;
end;
$$;

-- ---------------------------------------------------------------------------
create or replace function public.create_invitation(
  p_family_id uuid,
  p_valid_hours int default 168,
  p_max_uses int default 5
)
returns public.family_invitations
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_uid();
  v_row public.family_invitations;
  v_attempt int := 0;
begin
  if not public.is_family_admin(p_family_id) then
    perform public.raise_app_error('FORBIDDEN');
  end if;
  if p_valid_hours not between 1 and 720 or p_max_uses not between 1 and 20 then
    perform public.raise_app_error('INVALID_INPUT');
  end if;

  loop
    begin
      insert into public.family_invitations (family_id, code, created_by, expires_at, max_uses)
      values (p_family_id, public.generate_invite_code(), v_uid, now() + make_interval(hours => p_valid_hours), p_max_uses)
      returning * into v_row;
      exit;
    exception when unique_violation then
      v_attempt := v_attempt + 1;
      if v_attempt > 5 then raise; end if;
    end;
  end loop;

  perform public.log_activity(p_family_id, 'invitation.created', 'invitation', v_row.id, null);
  return v_row;
end;
$$;

create or replace function public.revoke_invitation(p_invitation_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_family uuid;
begin
  perform public.require_uid();
  select family_id into v_family from public.family_invitations where id = p_invitation_id;
  if v_family is null or not public.is_family_admin(v_family) then
    perform public.raise_app_error('FORBIDDEN');
  end if;
  update public.family_invitations set revoked_at = now() where id = p_invitation_id and revoked_at is null;
end;
$$;

-- Lets a signed-in non-member see which family a valid code belongs to.
create or replace function public.preview_invitation(p_code text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_inv public.family_invitations;
  v_family public.families;
begin
  perform public.require_uid();
  select * into v_inv from public.family_invitations where code = public.normalize_invite_code(p_code);
  if v_inv.id is null or v_inv.revoked_at is not null or v_inv.expires_at <= now()
     or v_inv.use_count >= v_inv.max_uses then
    perform public.raise_app_error('INVITE_INVALID');
  end if;
  select * into v_family from public.families where id = v_inv.family_id;
  return jsonb_build_object(
    'family_id', v_family.id,
    'family_name', v_family.name,
    'member_count', (select count(*) from public.family_members where family_id = v_family.id),
    'expires_at', v_inv.expires_at
  );
end;
$$;

create or replace function public.accept_invitation(p_code text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_uid();
  v_inv public.family_invitations;
  v_name text;
begin
  select * into v_inv from public.family_invitations
  where code = public.normalize_invite_code(p_code)
  for update;

  if v_inv.id is null or v_inv.revoked_at is not null or v_inv.expires_at <= now()
     or v_inv.use_count >= v_inv.max_uses then
    perform public.raise_app_error('INVITE_INVALID');
  end if;
  if exists (select 1 from public.family_members where user_id = v_uid) then
    perform public.raise_app_error('ALREADY_IN_FAMILY');
  end if;

  insert into public.family_members (family_id, user_id, role) values (v_inv.family_id, v_uid, 'MEMBER');
  update public.family_invitations set use_count = use_count + 1 where id = v_inv.id;

  select full_name into v_name from public.profiles where id = v_uid;
  perform public.log_activity(v_inv.family_id, 'member.joined', 'member', v_uid, v_name);
  return v_inv.family_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Does the user have unsettled split-expense balances in this family?
create or replace function public.has_outstanding_balance(p_family_id uuid, p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.expense_participants p
    join public.expenses e on e.id = p.expense_id
    where e.family_id = p_family_id
      and p.settled_sen < p.share_sen
      and p.user_id is distinct from e.paid_by
      and (p.user_id = p_user_id or e.paid_by = p_user_id)
  );
$$;

create or replace function public.leave_family(p_family_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_uid();
  v_role public.family_role := public.family_role_of(p_family_id);
  v_others int;
  v_name text;
begin
  if v_role is null then
    perform public.raise_app_error('FORBIDDEN');
  end if;

  select count(*) into v_others from public.family_members where family_id = p_family_id and user_id <> v_uid;

  if v_role = 'OWNER' then
    if v_others > 0 then
      perform public.raise_app_error('OWNER_MUST_TRANSFER');
    end if;
    -- Last member leaving: the family and all of its records are deleted.
    delete from public.families where id = p_family_id;
    return;
  end if;

  if public.has_outstanding_balance(p_family_id, v_uid) then
    perform public.raise_app_error('OUTSTANDING_BALANCE');
  end if;

  delete from public.family_members where family_id = p_family_id and user_id = v_uid;
  update public.ownership_transfers set status = 'CANCELLED', resolved_at = now()
    where family_id = p_family_id and status = 'PENDING' and to_user = v_uid;

  select full_name into v_name from public.profiles where id = v_uid;
  perform public.log_activity(p_family_id, 'member.left', 'member', v_uid, v_name);
end;
$$;

create or replace function public.remove_family_member(p_family_id uuid, p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_uid();
  v_actor public.family_role := public.family_role_of(p_family_id);
  v_target public.family_role;
  v_name text;
begin
  select role into v_target from public.family_members where family_id = p_family_id and user_id = p_user_id;
  if v_actor is null or v_target is null or p_user_id = v_uid then
    perform public.raise_app_error('FORBIDDEN');
  end if;
  -- OWNER may remove ADMIN/MEMBER; ADMIN may remove MEMBER only.
  if v_target = 'OWNER' or (v_actor = 'ADMIN' and v_target <> 'MEMBER') or v_actor = 'MEMBER' then
    perform public.raise_app_error('FORBIDDEN');
  end if;

  delete from public.family_members where family_id = p_family_id and user_id = p_user_id;
  update public.ownership_transfers set status = 'CANCELLED', resolved_at = now()
    where family_id = p_family_id and status = 'PENDING' and to_user = p_user_id;

  select full_name into v_name from public.profiles where id = p_user_id;
  perform public.log_activity(p_family_id, 'member.removed', 'member', p_user_id, v_name);
end;
$$;

create or replace function public.set_member_role(p_family_id uuid, p_user_id uuid, p_role public.family_role)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_uid();
  v_target public.family_role;
  v_name text;
begin
  if public.family_role_of(p_family_id) is distinct from 'OWNER' or p_role = 'OWNER' or p_user_id = v_uid then
    perform public.raise_app_error('FORBIDDEN');
  end if;
  select role into v_target from public.family_members where family_id = p_family_id and user_id = p_user_id;
  if v_target is null or v_target = 'OWNER' then
    perform public.raise_app_error('FORBIDDEN');
  end if;

  update public.family_members set role = p_role where family_id = p_family_id and user_id = p_user_id;
  select full_name into v_name from public.profiles where id = p_user_id;
  perform public.log_activity(p_family_id, 'member.role_changed', 'member', p_user_id, v_name);
end;
$$;

-- ---------------------------------------------------------------------------
-- Ownership transfer: owner requests -> target member accepts within 72h.
-- ---------------------------------------------------------------------------
create or replace function public.request_ownership_transfer(p_family_id uuid, p_to_user uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_uid();
  v_id uuid;
begin
  if public.family_role_of(p_family_id) is distinct from 'OWNER' or p_to_user = v_uid
     or not public.is_user_in_family(p_family_id, p_to_user) then
    perform public.raise_app_error('FORBIDDEN');
  end if;

  update public.ownership_transfers set status = 'CANCELLED', resolved_at = now()
    where family_id = p_family_id and status = 'PENDING';

  insert into public.ownership_transfers (family_id, from_user, to_user)
  values (p_family_id, v_uid, p_to_user)
  returning id into v_id;

  perform public.log_activity(p_family_id, 'ownership.requested', 'member', p_to_user, null);
  return v_id;
end;
$$;

create or replace function public.respond_ownership_transfer(p_transfer_id uuid, p_accept boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_uid();
  v_t public.ownership_transfers;
begin
  select * into v_t from public.ownership_transfers where id = p_transfer_id for update;
  if v_t.id is null or v_t.to_user <> v_uid or v_t.status <> 'PENDING' then
    perform public.raise_app_error('FORBIDDEN');
  end if;
  if v_t.expires_at <= now() then
    update public.ownership_transfers set status = 'EXPIRED', resolved_at = now() where id = v_t.id;
    perform public.raise_app_error('TRANSFER_EXPIRED');
  end if;

  if not p_accept then
    update public.ownership_transfers set status = 'DECLINED', resolved_at = now() where id = v_t.id;
    return;
  end if;

  -- The requester must still be owner and the target still a member.
  if not exists (select 1 from public.family_members where family_id = v_t.family_id and user_id = v_t.from_user and role = 'OWNER')
     or not public.is_user_in_family(v_t.family_id, v_uid) then
    update public.ownership_transfers set status = 'CANCELLED', resolved_at = now() where id = v_t.id;
    perform public.raise_app_error('FORBIDDEN');
  end if;

  update public.family_members set role = 'ADMIN' where family_id = v_t.family_id and user_id = v_t.from_user;
  update public.family_members set role = 'OWNER' where family_id = v_t.family_id and user_id = v_uid;
  update public.families set owner_id = v_uid where id = v_t.family_id;
  update public.ownership_transfers set status = 'ACCEPTED', resolved_at = now() where id = v_t.id;

  perform public.log_activity(v_t.family_id, 'ownership.transferred', 'member', v_uid, null);
end;
$$;

create or replace function public.cancel_ownership_transfer(p_transfer_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_uid();
begin
  update public.ownership_transfers set status = 'CANCELLED', resolved_at = now()
  where id = p_transfer_id and from_user = v_uid and status = 'PENDING';
  if not found then
    perform public.raise_app_error('FORBIDDEN');
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Entitlements, subscriptions, push tokens, account deletion
-- ---------------------------------------------------------------------------
create or replace function public.get_family_entitlements(p_family_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_family_member(p_family_id) then
    perform public.raise_app_error('FORBIDDEN');
  end if;
  return public.family_entitlements(p_family_id);
end;
$$;

-- DEVELOPMENT ONLY. Refuses to run unless app_config.allow_mock_billing = 'true'
-- (which must never be set on a production project). Never call from prod builds.
create or replace function public.dev_set_mock_subscription(p_family_id uuid, p_period public.billing_period)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.require_uid();
  if not public.config_flag('allow_mock_billing') then
    perform public.raise_app_error('MOCK_BILLING_DISABLED');
  end if;
  if not public.is_family_admin(p_family_id) then
    perform public.raise_app_error('FORBIDDEN');
  end if;

  if p_period is null then
    update public.subscriptions
      set plan = 'FREE', status = 'CANCELLED', provider = 'MOCK', will_renew = false,
          current_period_end = now()
      where family_id = p_family_id;
    return;
  end if;

  insert into public.subscriptions (family_id, plan, status, provider, billing_period, current_period_end, will_renew)
  values (
    p_family_id, 'PLUS', 'ACTIVE', 'MOCK', p_period,
    now() + case when p_period = 'YEARLY' then interval '1 year' else interval '1 month' end,
    true
  )
  on conflict (family_id) do update set
    plan = excluded.plan, status = excluded.status, provider = excluded.provider,
    billing_period = excluded.billing_period, current_period_end = excluded.current_period_end,
    will_renew = excluded.will_renew;
end;
$$;

create or replace function public.register_push_token(p_token text, p_platform text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_uid();
begin
  insert into public.push_tokens (user_id, token, platform)
  values (v_uid, p_token, p_platform)
  on conflict (token) do update set user_id = v_uid, platform = excluded.platform, last_seen_at = now();
end;
$$;

-- Deletes the caller's auth user (cascades to profile, memberships,
-- preferences, tokens). Historical family records keep NULL attribution.
-- The client must delete the user's storage objects (avatar) first.
create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_uid();
  v_family uuid;
  v_role public.family_role;
begin
  select family_id, role into v_family, v_role from public.family_members where user_id = v_uid;
  if v_family is not null and v_role = 'OWNER' then
    if exists (select 1 from public.family_members where family_id = v_family and user_id <> v_uid) then
      perform public.raise_app_error('OWNER_MUST_TRANSFER');
    end if;
    delete from public.families where id = v_family;
  end if;
  delete from auth.users where id = v_uid;
end;
$$;
