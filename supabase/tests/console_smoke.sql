-- Behavioural smoke tests for the Famly Business Console foundation
-- (migration 20261218000100_company_foundation). Runs after smoke.sql.
\set ON_ERROR_STOP on
set client_min_messages = warning;

-- Sign in as p_user with the given assurance level ('aal1' or 'aal2'). NULL user = no JWT.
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

grant execute on all functions in schema pg_temp to authenticated, anon;

-- Owner, a future viewer, a future finance admin, and an ordinary app user.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'Owner@Test.local'),
  ('00000000-0000-0000-0000-0000000000a2', 'viewer@test.local'),
  ('00000000-0000-0000-0000-0000000000a3', 'finance@test.local'),
  ('00000000-0000-0000-0000-0000000000a4', 'appuser@test.local');

-- ---------- seed data ----------
select pg_temp.check((select count(*) = 1 from company.products where id = 'famly'), 'famly product seeded');
select pg_temp.check((select legal_name = 'Famly Technologies' and currency = 'MYR' and timezone = 'Asia/Kuala_Lumpur'
                      from company.company_profile), 'company profile seeded');
select pg_temp.check((select count(*) = 0 from company.admin_users), 'no admins before bootstrap');

-- ---------- bootstrap (postgres only) ----------
select pg_temp.expect_error($$select company.bootstrap_owner('nobody@test.local')$$, 'USER_NOT_FOUND');
select pg_temp.check((select company.bootstrap_owner('  owner@test.LOCAL ') = '00000000-0000-0000-0000-0000000000a1'), 'bootstrap owner (case-insensitive email)');
select pg_temp.expect_error($$select company.bootstrap_owner('viewer@test.local')$$, 'OWNER_EXISTS');
select pg_temp.expect_error($$insert into company.admin_users (user_id, role) values ('00000000-0000-0000-0000-0000000000a2', 'OWNER')$$, 'admin_users_one_owner');
select pg_temp.check((select count(*) = 1 from company.admin_audit_logs where action = 'admin.owner_bootstrapped'), 'bootstrap audited');

-- ---------- anon: nothing ----------
set role anon;
select pg_temp.expect_error('select console_api.me()', 'permission denied');
select pg_temp.expect_error('select * from company.admin_users', 'permission denied');
reset role;

-- ---------- ordinary app user: isolated ----------
set role authenticated;
select pg_temp.as_admin('00000000-0000-0000-0000-0000000000a4');
select pg_temp.expect_error('select console_api.me()', 'FORBIDDEN');
select pg_temp.expect_error('select console_api.get_company_profile()', 'FORBIDDEN');
select pg_temp.expect_error('select * from console_api.list_admins()', 'FORBIDDEN');
select pg_temp.expect_error($$select console_api.record_event('session.login')$$, 'FORBIDDEN');
select pg_temp.expect_error('select * from company.admin_users', 'permission denied');
select pg_temp.expect_error('select * from company.admin_audit_logs', 'permission denied');
select pg_temp.expect_error($$select company.require_role(array['OWNER']::text[]::company.admin_role[])$$, 'permission denied');
select pg_temp.expect_error($$select company.bootstrap_owner('appuser@test.local')$$, 'permission denied');
select pg_temp.expect_error($$select company.write_audit('admin.added')$$, 'permission denied');

-- no JWT at all
select pg_temp.as_admin(null);
select pg_temp.expect_error('select console_api.me()', 'NOT_AUTHENTICATED');

-- ---------- owner before MFA (aal1) ----------
select pg_temp.as_admin('00000000-0000-0000-0000-0000000000a1', 'aal1');
select pg_temp.check((select (console_api.me() ->> 'role') = 'OWNER' and (console_api.me() ->> 'mfa_verified')::boolean = false), 'me() works at aal1');
select pg_temp.expect_error('select console_api.get_company_profile()', 'MFA_REQUIRED');
select pg_temp.expect_error('select * from console_api.list_admins()', 'MFA_REQUIRED');
select console_api.record_event('session.mfa_challenge');
select pg_temp.expect_error($$select console_api.record_event('export.csv')$$, 'MFA_REQUIRED');

-- ---------- owner with MFA (aal2) ----------
select pg_temp.as_admin('00000000-0000-0000-0000-0000000000a1');
select pg_temp.check((select (console_api.me() ->> 'mfa_verified')::boolean), 'me() reports MFA');
select pg_temp.check((select (console_api.get_company_profile() ->> 'currency') = 'MYR'), 'owner reads profile');
select pg_temp.check((select count(*) = 1 from console_api.list_products()), 'owner lists products');

select console_api.update_company_profile('Famly Technologies Sdn. Bhd.', '202601000001', 'Asia/Kuala_Lumpur', '203.0.113.7', 'test-agent');
select pg_temp.check((select (console_api.get_company_profile() ->> 'legal_name') = 'Famly Technologies Sdn. Bhd.'), 'profile updated');
select pg_temp.expect_error($$select console_api.update_company_profile('X', null, 'Mars/Olympus')$$, 'INVALID_TIMEZONE');
select pg_temp.expect_error($$select console_api.update_company_profile('   ', null, 'Asia/Kuala_Lumpur')$$, 'INVALID_INPUT');

select pg_temp.expect_error($$select console_api.add_admin('viewer@test.local', 'OWNER')$$, 'INVALID_ROLE');
select pg_temp.expect_error($$select console_api.add_admin('viewer@test.local', 'SUPERUSER')$$, 'INVALID_ROLE');
select pg_temp.expect_error($$select console_api.add_admin('nobody@test.local', 'VIEWER')$$, 'USER_NOT_FOUND');
select console_api.add_admin('viewer@test.local', 'VIEWER', 'Viewer');
select console_api.add_admin('finance@test.local', 'FINANCE');
select pg_temp.expect_error($$select console_api.add_admin('viewer@test.local', 'ADMIN')$$, 'ALREADY_ADMIN');
select pg_temp.check((select count(*) = 3 from console_api.list_admins()), 'three admins listed');
select pg_temp.expect_error($$select console_api.update_admin('00000000-0000-0000-0000-0000000000a1', 'ADMIN', 'ACTIVE')$$, 'CANNOT_CHANGE_OWNER');
select pg_temp.expect_error($$select console_api.update_admin('00000000-0000-0000-0000-0000000000a2', 'OWNER', 'ACTIVE')$$, 'INVALID_ROLE');
select pg_temp.expect_error($$select console_api.update_admin('00000000-0000-0000-0000-0000000000a9', 'VIEWER', 'ACTIVE')$$, 'NOT_FOUND');

select pg_temp.expect_error($$select console_api.record_event('admin.added')$$, 'INVALID_ACTION');
select pg_temp.expect_error($$select console_api.record_event('export')$$, 'INVALID_ACTION');
select console_api.record_event('export.csv', 'report', 'mrr', '{"rows": 12}', '203.0.113.7', 'test-agent');

select pg_temp.check((select count(*) >= 5 from console_api.list_audit_logs(200)), 'audit log has entries');
select pg_temp.check((select count(*) = 2 from console_api.list_audit_logs(200, null, 'admin.added')), 'audit filter by prefix');
select pg_temp.check((select details -> 'after' ->> 'legal_name' = 'Famly Technologies Sdn. Bhd.'
                      from console_api.list_audit_logs(1, null, 'company_profile.')), 'profile change audited with before/after');
select pg_temp.check((select actor_id = '00000000-0000-0000-0000-0000000000a1' and actor_role = 'OWNER' and ip = '203.0.113.7'
                      from console_api.list_audit_logs(1, null, 'export.')), 'event audited with actor and ip');
select pg_temp.check((select count(*) = 1 from console_api.list_audit_logs(1)), 'limit respected');

-- ---------- viewer ----------
select pg_temp.as_admin('00000000-0000-0000-0000-0000000000a2');
select pg_temp.check((select (console_api.get_company_profile() ->> 'currency') = 'MYR'), 'viewer reads profile');
select pg_temp.expect_error($$select console_api.update_company_profile('X', null, 'Asia/Kuala_Lumpur')$$, 'FORBIDDEN');
select pg_temp.expect_error('select * from console_api.list_admins()', 'FORBIDDEN');
select pg_temp.expect_error('select * from console_api.list_audit_logs()', 'FORBIDDEN');
select pg_temp.expect_error($$select console_api.add_admin('appuser@test.local', 'VIEWER')$$, 'FORBIDDEN');
select pg_temp.expect_error('select * from company.company_profile', 'permission denied');

-- finance cannot manage admins either
select pg_temp.as_admin('00000000-0000-0000-0000-0000000000a3');
select pg_temp.expect_error($$select console_api.update_admin('00000000-0000-0000-0000-0000000000a2', 'ADMIN', 'ACTIVE')$$, 'FORBIDDEN');

-- ---------- owner disables the viewer ----------
select pg_temp.as_admin('00000000-0000-0000-0000-0000000000a1');
select console_api.update_admin('00000000-0000-0000-0000-0000000000a2', 'VIEWER', 'DISABLED');
select pg_temp.as_admin('00000000-0000-0000-0000-0000000000a2');
select pg_temp.expect_error('select console_api.me()', 'FORBIDDEN');
reset role;

-- ---------- audit log is append-only, even for postgres ----------
select pg_temp.expect_error('update company.admin_audit_logs set action = $q$x.y$q$', 'AUDIT_LOG_IMMUTABLE');
select pg_temp.expect_error('delete from company.admin_audit_logs', 'AUDIT_LOG_IMMUTABLE');
select pg_temp.expect_error('truncate company.admin_audit_logs', 'AUDIT_LOG_IMMUTABLE');

-- Deleting an admin's account removes their access but keeps their audit trail.
delete from auth.users where id = '00000000-0000-0000-0000-0000000000a3';
select pg_temp.check((select count(*) = 0 from company.admin_users where user_id = '00000000-0000-0000-0000-0000000000a3'), 'admin row removed with account');

-- ---------- the app's public surface is unchanged ----------
select pg_temp.check((select count(*) = 0 from information_schema.role_table_grants
                      where table_schema in ('company', 'analytics') and grantee in ('anon', 'authenticated', 'PUBLIC')),
                     'no table grants on private schemas');
select pg_temp.check((select not has_schema_privilege('authenticated', 'company', 'USAGE')
                         and not has_schema_privilege('authenticated', 'analytics', 'USAGE')
                         and not has_schema_privilege('anon', 'console_api', 'USAGE')
                         and has_schema_privilege('authenticated', 'console_api', 'USAGE')),
                     'schema usage is limited to console_api for authenticated');

\echo 'ALL CONSOLE SMOKE TESTS PASSED'
