-- =============================================================================
-- Famly Business Console :: feedback inbox
--
-- Lets OWNER and ADMIN read in-app feedback, set a status and keep an internal
-- note. public.app_feedback itself is not changed: triage lives in its own
-- table. Triage rows (whose notes may describe a person) are deleted with the
-- feedback, which is deleted with the account, so account deletion still
-- removes everything.
--
-- The sender's email is included because the app tells users "We may reply to
-- your account email". Message and note text are never copied to the audit log.
-- =============================================================================

create table company.feedback_triage (
  feedback_id uuid primary key references public.app_feedback (id) on delete cascade,
  status text not null check (status in ('NEW', 'IN_PROGRESS', 'DONE')),
  note text check (note is null or char_length(note) between 1 and 2000),
  updated_by uuid,
  updated_at timestamptz not null default now()
);

alter table company.feedback_triage enable row level security;
revoke all on company.feedback_triage from public, anon, authenticated, service_role;

create function console_api.feedback_counts()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform company.require_role(array['OWNER', 'ADMIN']::company.admin_role[]);
  return (
    select jsonb_build_object(
      'NEW', count(*) filter (where coalesce(t.status, 'NEW') = 'NEW'),
      'IN_PROGRESS', count(*) filter (where t.status = 'IN_PROGRESS'),
      'DONE', count(*) filter (where t.status = 'DONE'))
    from public.app_feedback f
    left join company.feedback_triage t on t.feedback_id = f.id
  );
end;
$$;

-- Newest first, keyset-paginated on (created_at, id). Null filters mean "all".
-- Reading people's messages is audited, at most once per admin per 10 minutes.
create function console_api.list_feedback(
  p_status text default null, p_category text default null,
  p_before_at timestamptz default null, p_before_id uuid default null,
  p_limit int default 25, p_ip inet default null, p_user_agent text default null
)
returns table (
  id uuid, category text, rating smallint, message text, app_version text, platform text, created_at timestamptz,
  sender_email text, status text, note text, triaged_at timestamptz
)
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform company.require_role(array['OWNER', 'ADMIN']::company.admin_role[]);
  if (p_status is not null and p_status not in ('NEW', 'IN_PROGRESS', 'DONE'))
     or (p_category is not null and p_category not in ('idea', 'bug', 'other'))
     or (p_before_at is null) <> (p_before_id is null)
     or p_limit is null or p_limit not between 1 and 100 then
    perform company.raise_error('INVALID_INPUT');
  end if;

  if not exists (select 1 from company.admin_audit_logs l
                 where l.actor_id = auth.uid() and l.action = 'feedback.viewed'
                   and l.created_at > now() - interval '10 minutes') then
    perform company.write_audit('feedback.viewed', 'feedback', null, '{}'::jsonb, p_ip, p_user_agent);
  end if;

  return query
    select f.id, f.category, f.rating, f.message, f.app_version, f.platform, f.created_at,
           u.email::text, coalesce(t.status, 'NEW'), t.note, t.updated_at
    from public.app_feedback f
    left join company.feedback_triage t on t.feedback_id = f.id
    left join auth.users u on u.id = f.user_id
    where (p_status is null or coalesce(t.status, 'NEW') = p_status)
      and (p_category is null or f.category = p_category)
      and (p_before_at is null or (f.created_at, f.id) < (p_before_at, p_before_id))
    order by f.created_at desc, f.id desc
    limit p_limit;
end;
$$;

create function console_api.update_feedback(
  p_id uuid, p_status text, p_note text default null, p_ip inet default null, p_user_agent text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_note text := company.clean_text(p_note);
  v_old_status text;
  v_old_note text;
begin
  perform company.require_role(array['OWNER', 'ADMIN']::company.admin_role[]);
  if p_status is null or p_status not in ('NEW', 'IN_PROGRESS', 'DONE') or char_length(v_note) > 2000 then
    perform company.raise_error('INVALID_INPUT');
  end if;
  perform 1 from public.app_feedback f where f.id = p_id for update;
  if not found then
    perform company.raise_error('NOT_FOUND');
  end if;
  select t.status, t.note into v_old_status, v_old_note from company.feedback_triage t where t.feedback_id = p_id;

  insert into company.feedback_triage (feedback_id, status, note, updated_by)
  values (p_id, p_status, v_note, auth.uid())
  on conflict (feedback_id) do update
    set status = excluded.status, note = excluded.note, updated_by = excluded.updated_by, updated_at = now();

  perform company.write_audit('feedback.updated', 'feedback', p_id::text,
    jsonb_build_object('before', coalesce(v_old_status, 'NEW'), 'after', p_status,
                       'note_changed', v_old_note is distinct from v_note),
    p_ip, p_user_agent);
end;
$$;

revoke execute on function
  console_api.feedback_counts(),
  console_api.list_feedback(text, text, timestamptz, uuid, int, inet, text),
  console_api.update_feedback(uuid, text, text, inet, text)
  from public, anon, service_role;
grant execute on function
  console_api.feedback_counts(),
  console_api.list_feedback(text, text, timestamptz, uuid, int, inet, text),
  console_api.update_feedback(uuid, text, text, inet, text)
  to authenticated;
