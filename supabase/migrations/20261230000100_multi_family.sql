-- =============================================================================
-- Famly :: several families per user, part 1 of 2 (functions)
--
-- Prepares every server function for a user with up to THREE families. The
-- one-family unique index still applies until part 2, so nothing changes for
-- users yet and both old and new app versions keep working.
--
-- Rollout: apply this file, deploy the app, check it, then apply part 2
-- (20261230000200). No rows are changed: every record, role and subscription
-- already belongs to a family, and Plus stays per family.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Limits on every membership insert: members per family (by plan) and
-- families per user (3, keep in sync with MAX_FAMILIES in
-- src/features/family/activeFamily.ts).
-- ---------------------------------------------------------------------------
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

  -- Serialises concurrent joins by the same user, so two requests cannot both pass.
  perform 1 from public.profiles where id = new.user_id for no key update;
  select count(*) into v_count from public.family_members where user_id = new.user_id;
  if v_count >= 3 then
    perform public.raise_app_error('FAMILY_LIMIT_REACHED');
  end if;
  return new;
end;
$$;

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
  insert into public.families (name, avatar_path, owner_id, created_by)
  values (btrim(p_name), p_avatar_path, v_uid, v_uid)
  returning id into v_family_id;

  -- enforce_member_limit() rejects a fourth family and rolls everything back.
  insert into public.family_members (family_id, user_id, role) values (v_family_id, v_uid, 'OWNER');
  insert into public.subscriptions (family_id) values (v_family_id);

  perform public.log_activity(v_family_id, 'family.created', 'family', v_family_id, btrim(p_name));
  return v_family_id;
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
  if public.is_family_member(v_inv.family_id) then
    perform public.raise_app_error('ALREADY_MEMBER');
  end if;

  insert into public.family_members (family_id, user_id, role) values (v_inv.family_id, v_uid, 'MEMBER');
  update public.family_invitations set use_count = use_count + 1 where id = v_inv.id;

  select full_name into v_name from public.profiles where id = v_uid;
  perform public.log_activity(v_inv.family_id, 'member.joined', 'member', v_uid, v_name);
  return v_inv.family_id;
end;
$$;

-- Deletes the caller's auth user (cascades to profile, memberships,
-- preferences, tokens). EVERY family the caller owns is checked: one with other
-- members must be transferred first; those with no one else are deleted.
create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_uid();
begin
  -- Lock first, so nobody can join an owned family between the check and the delete.
  perform 1 from public.families f
  where exists (select 1 from public.family_members m
                where m.family_id = f.id and m.user_id = v_uid and m.role = 'OWNER')
  order by f.id
  for update;

  if exists (
    select 1
    from public.family_members mine
    join public.family_members other on other.family_id = mine.family_id and other.user_id <> v_uid
    where mine.user_id = v_uid and mine.role = 'OWNER'
  ) then
    perform public.raise_app_error('OWNER_MUST_TRANSFER');
  end if;

  delete from public.families f
  where exists (select 1 from public.family_members m
                where m.family_id = f.id and m.user_id = v_uid and m.role = 'OWNER');
  delete from auth.users where id = v_uid;
end;
$$;

-- ---------------------------------------------------------------------------
-- Feedback: the app says which family was open. Ignored unless the sender is a
-- member of it. Older apps send no family: used only when there is no doubt.
-- ---------------------------------------------------------------------------
drop function public.submit_feedback(text, text, smallint, text, text);
create function public.submit_feedback(
  p_category text,
  p_message text,
  p_rating smallint default null,
  p_app_version text default null,
  p_platform text default null,
  p_family_id uuid default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.require_uid();
  v_family uuid;
  v_message text := btrim(coalesce(p_message, ''));
begin
  if p_category is null or p_category not in ('idea', 'bug', 'other')
     or char_length(v_message) not between 1 and 2000
     or (p_rating is not null and p_rating not between 1 and 5)
     or (p_platform is not null and p_platform not in ('ios', 'android', 'web')) then
    perform public.raise_app_error('INVALID_INPUT');
  end if;

  if (select count(*) from public.app_feedback
      where user_id = v_uid and created_at > now() - interval '1 day') >= 10 then
    perform public.raise_app_error('RATE_LIMITED');
  end if;

  if p_family_id is not null then
    select family_id into v_family from public.family_members
      where user_id = v_uid and family_id = p_family_id;
  elsif (select count(*) from public.family_members where user_id = v_uid) = 1 then
    select family_id into v_family from public.family_members where user_id = v_uid;
  end if;

  insert into public.app_feedback (user_id, family_id, category, rating, message, app_version, platform)
  values (v_uid, v_family, p_category, p_rating, v_message, left(p_app_version, 32), p_platform);
end;
$$;

revoke execute on function public.submit_feedback(text, text, smallint, text, text, uuid) from public, anon;
grant execute on function public.submit_feedback(text, text, smallint, text, text, uuid) to authenticated;
