-- Behavioural smoke tests for several families per user (migration
-- 20261230000100). Self-contained users d1..d6; runs after feedback_smoke.sql.
--   d1 = son (member of the big family, owner of his own)
--   d2 = father (owner of the big family)   d3 = wife (only in the small family)
\set ON_ERROR_STOP on
set client_min_messages = warning;

create function pg_temp.as_user(p uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', p::text, false);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', p, 'role', 'authenticated')::text, false);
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
  if not v_failed then
    raise exception 'expected error % but statement succeeded: %', p_code, p_sql;
  end if;
end $$;
create function pg_temp.check(p_ok boolean, p_msg text) returns void language plpgsql as $$
begin
  if not coalesce(p_ok, false) then raise exception 'CHECK FAILED: %', p_msg; end if;
end $$;
grant execute on all functions in schema pg_temp to authenticated;

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000d1', 'd1@test.local', '{"full_name":"Son"}'),
  ('00000000-0000-0000-0000-0000000000d2', 'd2@test.local', '{"full_name":"Father"}'),
  ('00000000-0000-0000-0000-0000000000d3', 'd3@test.local', '{"full_name":"Wife"}'),
  ('00000000-0000-0000-0000-0000000000d4', 'd4@test.local', '{"full_name":"Sister"}');

set role authenticated;

-- ---------- join one, create another ----------
select pg_temp.as_user('00000000-0000-0000-0000-0000000000d2');
select public.create_family('Big family') as big \gset
select code as bigcode from public.create_invitation(:'big') \gset

select pg_temp.as_user('00000000-0000-0000-0000-0000000000d1');
select public.accept_invitation(:'bigcode');
select pg_temp.expect_error(format('select public.accept_invitation(%L)', :'bigcode'), 'ALREADY_MEMBER');
select public.create_family('Small family') as small \gset
select code as smallcode from public.create_invitation(:'small') \gset
select pg_temp.check((select count(*) = 2 from public.family_members where user_id = auth.uid()), 'in two families');
select pg_temp.check(public.family_role_of(:'big') = 'MEMBER' and public.family_role_of(:'small') = 'OWNER', 'role is per family');
select pg_temp.expect_error(format('select public.create_invitation(%L)', :'big'), 'FORBIDDEN');

select pg_temp.as_user('00000000-0000-0000-0000-0000000000d3');
select public.accept_invitation(:'smallcode');

-- ---------- isolation ----------
select pg_temp.as_user('00000000-0000-0000-0000-0000000000d1');
insert into public.wallet_transactions (family_id, type, amount_sen, category, description, occurred_on)
values (:'big', 'EXPENSE', 1000, 'food', 'Big only', current_date), (:'small', 'EXPENSE', 2000, 'food', 'Small only', current_date);
insert into public.shopping_lists (family_id, name) values (:'big', 'Big list') returning id as biglist \gset
select pg_temp.check((select count(*) = 2 from public.wallet_transactions), 'son sees both wallets');
-- Records cannot be mixed between his own two families.
select pg_temp.expect_error(format($$insert into public.shopping_items (family_id, list_id, name, quantity) values (%L, %L, 'x', 1)$$, :'small', :'biglist'), 'foreign key');
select pg_temp.expect_error(format($$update public.wallet_transactions set family_id = %L where family_id = %L$$, :'big', :'small'), 'permission denied');
select pg_temp.expect_error(format($$insert into public.wallet_transactions (family_id, type, amount_sen, category, description, occurred_on, member_id)
  values (%L, 'EXPENSE', 1, 'food', 'x', current_date, '00000000-0000-0000-0000-0000000000d3')$$, :'big'), 'NOT_A_FAMILY_MEMBER');

select pg_temp.as_user('00000000-0000-0000-0000-0000000000d3');
select pg_temp.check((select count(*) = 1 and min(description) = 'Small only' from public.wallet_transactions), 'wife sees only the small wallet');
select pg_temp.check((select count(*) = 1 from public.families), 'wife sees only her family');
select pg_temp.check((select count(*) = 0 from public.family_members where family_id = :'big'), 'wife cannot see that her husband is in another family');
select pg_temp.check((select count(*) = 0 from public.profiles where id = '00000000-0000-0000-0000-0000000000d2'), 'wife cannot see the father profile');
select pg_temp.expect_error(format('select public.get_family_entitlements(%L)', :'big'), 'FORBIDDEN');

select pg_temp.as_user('00000000-0000-0000-0000-0000000000d2');
select pg_temp.check((select count(*) = 1 and min(description) = 'Big only' from public.wallet_transactions), 'father sees only the big wallet');
update public.families set finance_visibility = 'ADMINS_ONLY' where id = :'big';
select pg_temp.as_user('00000000-0000-0000-0000-0000000000d1');
select pg_temp.check((select count(*) = 1 and min(description) = 'Small only' from public.wallet_transactions), 'owner of one family is still a plain member in the other');

-- ---------- Plus is per family ----------
reset role;
update public.subscriptions set plan = 'PLUS', status = 'ACTIVE', current_period_end = now() + interval '1 month' where family_id = :'small';
set role authenticated;
select pg_temp.check(public.get_family_entitlements(:'small') ->> 'plan' = 'PLUS', 'small family has Plus');
select pg_temp.check(public.get_family_entitlements(:'big') ->> 'plan' = 'FREE', 'Plus does not follow the user');

-- ---------- limit of three ----------
select public.create_family('Third') as third \gset
select pg_temp.expect_error($$select public.create_family('Fourth')$$, 'FAMILY_LIMIT_REACHED');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000d4');
select public.create_family('Sister family') as sis \gset
select code as siscode from public.create_invitation(:'sis') \gset
select pg_temp.as_user('00000000-0000-0000-0000-0000000000d1');
select pg_temp.expect_error(format('select public.accept_invitation(%L)', :'siscode'), 'FAMILY_LIMIT_REACHED');
reset role;
select pg_temp.check((select count(*) = 0 from public.families where name = 'Fourth'), 'rejected family is rolled back');
select pg_temp.check((select use_count = 0 from public.family_invitations where code = :'siscode'), 'rejected join does not use up the code');
set role authenticated;

-- ---------- feedback names the open family ----------
select public.submit_feedback('idea', 'from small', null, null, null, :'small');
select public.submit_feedback('idea', 'not mine', null, null, null, :'sis');
select public.submit_feedback('idea', 'old app');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000d3');
select public.submit_feedback('idea', 'old app one family');
reset role;
select pg_temp.check((select family_id = :'small' from public.app_feedback where message = 'from small'), 'feedback keeps the open family');
select pg_temp.check((select family_id is null from public.app_feedback where message = 'not mine'), 'foreign family is ignored');
select pg_temp.check((select family_id is null from public.app_feedback where message = 'old app'), 'ambiguous family is left empty');
select pg_temp.check((select family_id = :'small' from public.app_feedback where message = 'old app one family'), 'single family is still inferred');
set role authenticated;

-- ---------- leaving one keeps the others ----------
select pg_temp.as_user('00000000-0000-0000-0000-0000000000d1');
select public.leave_family(:'big');
select pg_temp.check((select count(*) = 2 from public.family_members where user_id = auth.uid()), 'left only the big family');

-- ---------- account deletion checks EVERY owned family ----------
-- d1 owns "Small family" (with d3) and "Third" (alone).
select pg_temp.expect_error('select public.delete_my_account()', 'OWNER_MUST_TRANSFER');
select pg_temp.check((select count(*) = 2 from public.families), 'refused deletion removes nothing');
select public.request_ownership_transfer(:'small', '00000000-0000-0000-0000-0000000000d3') as tid \gset
select pg_temp.as_user('00000000-0000-0000-0000-0000000000d3');
select public.respond_ownership_transfer(:'tid', true);
select pg_temp.as_user('00000000-0000-0000-0000-0000000000d1');
select public.delete_my_account();
reset role;
select pg_temp.check((select count(*) = 0 from auth.users where id = '00000000-0000-0000-0000-0000000000d1'), 'account deleted');
select pg_temp.check((select count(*) = 0 from public.families where id = :'third'), 'family with nobody else is deleted');
select pg_temp.check((select owner_id = '00000000-0000-0000-0000-0000000000d3' from public.families where id = :'small'), 'shared family survives with its new owner');
select pg_temp.check((select count(*) = 0 from public.families f where not exists
  (select 1 from public.family_members m where m.family_id = f.id and m.role = 'OWNER')), 'no family is left without an owner');

select 'multi-family smoke tests passed' as result;
