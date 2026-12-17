-- =============================================================================
-- Famly :: in-app feedback (ideas, bug reports, anything else).
--
-- Users can only SUBMIT feedback, through submit_feedback(). They cannot read,
-- change or delete it: the table has RLS on and no client policies or grants.
-- The team reads it in the Supabase dashboard (Table Editor → app_feedback),
-- which uses service_role.
-- Rows are removed with the account (on delete cascade), matching the
-- privacy policy's deletion promise.
-- =============================================================================

create table public.app_feedback (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users (id) on delete cascade,
  family_id    uuid references public.families (id) on delete set null,
  category     text not null check (category in ('idea', 'bug', 'other')),
  rating       smallint check (rating between 1 and 5),
  message      text not null check (char_length(btrim(message)) between 1 and 2000),
  app_version  text check (char_length(app_version) <= 32),
  platform     text check (platform in ('ios', 'android', 'web')),
  created_at   timestamptz not null default now()
);

create index app_feedback_user_created_idx on public.app_feedback (user_id, created_at desc);
create index app_feedback_created_idx on public.app_feedback (created_at desc);

alter table public.app_feedback enable row level security;
revoke all on public.app_feedback from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- submit_feedback: the only client entry point. Identity and family come from
-- the session, never from the caller; a simple daily cap stops spam.
-- -----------------------------------------------------------------------------
create or replace function public.submit_feedback(
  p_category text,
  p_message text,
  p_rating smallint default null,
  p_app_version text default null,
  p_platform text default null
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

  select family_id into v_family from public.family_members where user_id = v_uid;

  insert into public.app_feedback (user_id, family_id, category, rating, message, app_version, platform)
  values (v_uid, v_family, p_category, p_rating, v_message, left(p_app_version, 32), p_platform);
end;
$$;

revoke execute on function public.submit_feedback(text, text, smallint, text, text) from public, anon;
grant execute on function public.submit_feedback(text, text, smallint, text, text) to authenticated;
