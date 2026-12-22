-- Behavioural smoke tests for the console feedback inbox (migration
-- 20261222000100). Runs after analytics_smoke.sql (reuses OWNER a1, FINANCE b1
-- and VIEWER b2).
\set ON_ERROR_STOP on
set client_min_messages = warning;

create function pg_temp.as_admin(p uuid, p_aal text default 'aal2') returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(p::text, ''), false);
  perform set_config('request.jwt.claims',
    case when p is null then '' else jsonb_build_object('sub', p, 'aal', p_aal, 'role', 'authenticated')::text end, false);
end $$;

create function pg_temp.expect_error(p_sql text, p_code text) returns void language plpgsql as $$
declare
  v_failed boolean := false;
begin
  begin
    execute p_sql;
  exception when others then
    v_failed := true;
    if sqlerrm not like '%' || p_code || '%' then
      raise exception 'expected error % but got: % (%)', p_code, sqlerrm, p_sql;
    end if;
  end;
  -- Outside the handler, so an unexpected success can never be swallowed.
  if not v_failed then
    raise exception 'expected error % but statement succeeded: %', p_code, p_sql;
  end if;
end $$;

create function pg_temp.check(p_ok boolean, p_msg text) returns void language plpgsql as $$
begin
  if not coalesce(p_ok, false) then raise exception 'CHECK FAILED: %', p_msg; end if;
end $$;

grant execute on all functions in schema pg_temp to authenticated, anon, service_role;


insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000c1', 'sender@test.local'),
  ('00000000-0000-0000-0000-0000000000c2', 'admin3@test.local');
insert into company.admin_users (user_id, role) values ('00000000-0000-0000-0000-0000000000c2', 'ADMIN');
delete from public.app_feedback;
insert into public.app_feedback (id, user_id, category, rating, message, platform, created_at) values
  ('00000000-0000-0000-0000-00000000f001', '00000000-0000-0000-0000-0000000000c1', 'bug', 2, 'SECRETTEXT crash', 'web', '2026-12-01T00:00:00Z'),
  ('00000000-0000-0000-0000-00000000f002', '00000000-0000-0000-0000-0000000000c1', 'idea', null, 'Dark mode', 'ios', '2026-12-02T00:00:00Z'),
  -- same timestamp as f002: paging must not skip or repeat it
  ('00000000-0000-0000-0000-00000000f003', '00000000-0000-0000-0000-0000000000c1', 'other', 5, 'Love it', null, '2026-12-02T00:00:00Z');

-- ---------- access ----------
set role anon;
select pg_temp.expect_error('select console_api.list_feedback()', 'permission denied');
reset role;
set role authenticated;
select pg_temp.expect_error('select * from company.feedback_triage', 'permission denied');
select pg_temp.as_admin('00000000-0000-0000-0000-0000000000a4');
select pg_temp.expect_error('select console_api.list_feedback()', 'FORBIDDEN');
select pg_temp.as_admin('00000000-0000-0000-0000-0000000000a1', 'aal1');
select pg_temp.expect_error('select console_api.list_feedback()', 'MFA_REQUIRED');
select pg_temp.as_admin('00000000-0000-0000-0000-0000000000b1');
select pg_temp.expect_error('select console_api.list_feedback()', 'FORBIDDEN');
select pg_temp.as_admin('00000000-0000-0000-0000-0000000000b2');
select pg_temp.expect_error('select console_api.list_feedback()', 'FORBIDDEN');
select pg_temp.expect_error('select console_api.feedback_counts()', 'FORBIDDEN');
select pg_temp.expect_error($$select console_api.update_feedback('00000000-0000-0000-0000-00000000f001', 'DONE')$$, 'FORBIDDEN');

-- ---------- read ----------
select pg_temp.as_admin('00000000-0000-0000-0000-0000000000a1');
select pg_temp.check((select count(*) = 3 and bool_and(status = 'NEW' and sender_email = 'sender@test.local')
                      from console_api.list_feedback()), 'untriaged feedback is NEW, with sender email');
select pg_temp.check((select array_agg(right(id::text, 1)) = array['3', '2'] from console_api.list_feedback(p_limit => 2)), 'newest first');
select pg_temp.check((select array_agg(right(id::text, 1)) = array['2', '1']
                      from console_api.list_feedback(p_before_at => '2026-12-02T00:00:00Z', p_before_id => '00000000-0000-0000-0000-00000000f003')),
                     'paging handles equal timestamps');
select pg_temp.check((select count(*) = 1 from console_api.list_feedback(p_category => 'bug')), 'category filter');
select pg_temp.expect_error($$select console_api.list_feedback(p_status => 'BOGUS')$$, 'INVALID_INPUT');
select pg_temp.expect_error($$select console_api.list_feedback(p_limit => 1000)$$, 'INVALID_INPUT');
select pg_temp.expect_error($$select console_api.list_feedback(p_before_at => now())$$, 'INVALID_INPUT');

-- ---------- triage ----------
select console_api.update_feedback('00000000-0000-0000-0000-00000000f001', 'IN_PROGRESS', '  SECRETNOTE  ', '203.0.113.5', 'test');
select pg_temp.check((select status = 'IN_PROGRESS' and note = 'SECRETNOTE' from console_api.list_feedback(p_status => 'IN_PROGRESS')), 'status and trimmed note saved');
select pg_temp.as_admin('00000000-0000-0000-0000-0000000000c2');
select console_api.update_feedback('00000000-0000-0000-0000-00000000f001', 'DONE', '');
select pg_temp.check((select status = 'DONE' and note is null from console_api.list_feedback(p_status => 'DONE')), 'ADMIN can update; blank clears note');
select pg_temp.check(console_api.feedback_counts() = '{"NEW": 2, "IN_PROGRESS": 0, "DONE": 1}'::jsonb, 'counts');
select pg_temp.expect_error($$select console_api.update_feedback('00000000-0000-0000-0000-00000000f001', 'CLOSED')$$, 'INVALID_INPUT');
select pg_temp.expect_error($$select console_api.update_feedback('00000000-0000-0000-0000-00000000f001', 'DONE', repeat('x', 2001))$$, 'INVALID_INPUT');
select pg_temp.expect_error($$select console_api.update_feedback('00000000-0000-0000-0000-00000000f0ff', 'DONE')$$, 'NOT_FOUND');
reset role;

-- ---------- audit and deletion ----------
select pg_temp.check((select count(*) = 2 from company.admin_audit_logs where action = 'feedback.viewed'), 'reads audited once per admin, throttled');
select pg_temp.check((select count(*) = 2 from company.admin_audit_logs where action = 'feedback.updated'), 'updates audited');
select pg_temp.check((select count(*) = 0 from company.admin_audit_logs where details::text like '%SECRET%'), 'no message or note text in audit log');
delete from auth.users where id = '00000000-0000-0000-0000-0000000000c1';
select pg_temp.check((select count(*) = 0 from public.app_feedback) and (select count(*) = 0 from company.feedback_triage), 'account deletion removes feedback and notes');
select pg_temp.check(not has_table_privilege('authenticated', 'company.feedback_triage', 'select')
                     and not has_table_privilege('service_role', 'company.feedback_triage', 'select'), 'no grants on triage table');

\echo 'ALL FEEDBACK SMOKE TESTS PASSED'
