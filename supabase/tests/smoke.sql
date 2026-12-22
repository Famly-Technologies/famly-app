-- Behavioural smoke tests for RLS + RPCs. Runs after shim.sql + all migrations.
-- Each check raises on failure; psql runs with ON_ERROR_STOP.
\set ON_ERROR_STOP on
set client_min_messages = warning;

create function pg_temp.as_user(p uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(p::text, ''), false);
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

grant execute on all functions in schema pg_temp to authenticated;

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-000000000001', 'u1@test.local', '{"full_name":"Aisyah","preferred_language":"ms"}'),
  ('00000000-0000-0000-0000-000000000002', 'u2@test.local', '{"full_name":"Badrul"}'),
  ('00000000-0000-0000-0000-000000000003', 'u3@test.local', '{"full_name":"Chong"}'),
  ('00000000-0000-0000-0000-000000000004', 'u4@test.local', '{"full_name":"Devi"}'),
  ('00000000-0000-0000-0000-000000000005', 'u5@test.local', '{"full_name":"Ehsan"}'),
  ('00000000-0000-0000-0000-000000000006', 'u6@test.local', '{"full_name":"Farah"}'),
  ('00000000-0000-0000-0000-000000000007', 'u7@test.local', '{"full_name":"Gopal"}');

select pg_temp.check((select count(*) = 7 from public.profiles), 'profiles auto-created');
select pg_temp.check((select preferred_language = 'ms' from public.profiles where id = '00000000-0000-0000-0000-000000000001'), 'language from metadata');

set role authenticated;

-- ---------- family creation & invitations ----------
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
select public.create_family('Keluarga Aisyah') as fid \gset
select pg_temp.expect_error($$select public.create_family('Second')$$, 'ALREADY_IN_FAMILY');
select code as invite from public.create_invitation(:'fid', 24, 10) \gset

select pg_temp.as_user('00000000-0000-0000-0000-000000000002');
select pg_temp.check((select (public.preview_invitation(lower(:'invite')) ->> 'family_name') = 'Keluarga Aisyah'), 'preview by code (case-insensitive)');
select public.accept_invitation(:'invite');
select pg_temp.expect_error(format('select public.create_invitation(%L)', :'fid'), 'FORBIDDEN');
select pg_temp.check((select count(*) = 0 from public.family_invitations), 'members cannot read invitations');

select pg_temp.as_user('00000000-0000-0000-0000-000000000003');
select public.accept_invitation(:'invite');

-- direct writes to protected columns are denied
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
select pg_temp.expect_error(format($$update public.families set owner_id = '00000000-0000-0000-0000-000000000002' where id = %L$$, :'fid'), 'permission denied');
select pg_temp.expect_error(format($$insert into public.family_members (family_id, user_id) values (%L, '00000000-0000-0000-0000-000000000004')$$, :'fid'), 'permission denied');
select pg_temp.expect_error(format($$update public.subscriptions set plan = 'PLUS' where family_id = %L$$, :'fid'), 'permission denied');
select pg_temp.expect_error(format($$select public.dev_set_mock_subscription(%L, 'MONTHLY')$$, :'fid'), 'MOCK_BILLING_DISABLED');

-- ---------- split expenses ----------
select public.save_expense(:'fid', null, 'Groceries', 1000, 'groceries', '2026-12-01', null,
  '00000000-0000-0000-0000-000000000001', 'EQUAL',
  '[{"user_id":"00000000-0000-0000-0000-000000000001"},{"user_id":"00000000-0000-0000-0000-000000000002"},{"user_id":"00000000-0000-0000-0000-000000000003"}]',
  true) as eid \gset
select pg_temp.check((select array_agg(share_sen order by position) = array[334,333,333]::bigint[] from public.expense_participants where expense_id = :'eid'), 'equal split remainder');
select pg_temp.check((select settled_sen = share_sen from public.expense_participants where expense_id = :'eid' and user_id = '00000000-0000-0000-0000-000000000001'), 'payer share auto-settled');
select pg_temp.check((select count(*) = 1 from public.wallet_transactions where expense_id = :'eid'), 'wallet mirror');
select pg_temp.expect_error(format($$select public.save_expense(%L, null, 'Bad', 1000, 'food', '2026-12-01', null, '00000000-0000-0000-0000-000000000001', 'CUSTOM', '[{"user_id":"00000000-0000-0000-0000-000000000002","share_sen":600},{"user_id":"00000000-0000-0000-0000-000000000003","share_sen":300}]')$$, :'fid'), 'SPLIT_SUM_MISMATCH');
select pg_temp.expect_error(format($$select public.save_expense(%L, null, 'Bad', 1000, 'food', '2026-12-01', null, '00000000-0000-0000-0000-000000000001', 'EQUAL', '[{"user_id":"00000000-0000-0000-0000-000000000007"}]')$$, :'fid'), 'NOT_A_FAMILY_MEMBER');

select pg_temp.as_user('00000000-0000-0000-0000-000000000002');
select id as p2 from public.expense_participants where expense_id = :'eid' and user_id = '00000000-0000-0000-0000-000000000002' \gset
select public.record_settlement(:'p2', 200, 'aaaaaaaa-0000-0000-0000-000000000001') as s1 \gset
select pg_temp.check((select public.record_settlement(:'p2', 200, 'aaaaaaaa-0000-0000-0000-000000000001') = :'s1'::uuid), 'idempotent settlement');
select pg_temp.expect_error(format($$select public.record_settlement(%L, 500, gen_random_uuid())$$, :'p2'), 'INVALID_SETTLEMENT_AMOUNT');
select pg_temp.expect_error(format($$select public.record_settlement(%L, 0, gen_random_uuid())$$, :'p2'), 'INVALID_SETTLEMENT_AMOUNT');
select public.record_settlement(:'p2', 133, gen_random_uuid());
select pg_temp.expect_error(format($$select public.record_settlement(%L, 1, gen_random_uuid())$$, :'p2'), 'ALREADY_SETTLED');
-- amounts can no longer change once settlements exist
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
select pg_temp.expect_error(format($$select public.save_expense(%L, %L, 'Groceries', 2000, 'groceries', '2026-12-01', null, '00000000-0000-0000-0000-000000000001', 'EQUAL', '[{"user_id":"00000000-0000-0000-0000-000000000001"},{"user_id":"00000000-0000-0000-0000-000000000002"},{"user_id":"00000000-0000-0000-0000-000000000003"}]')$$, :'fid', :'eid'), 'EXPENSE_HAS_SETTLEMENTS');
select public.save_expense(:'fid', :'eid', 'Groceries (Tesco)', 1000, 'groceries', '2026-12-01', 'note',
  '00000000-0000-0000-0000-000000000001', 'EQUAL',
  '[{"user_id":"00000000-0000-0000-0000-000000000001"},{"user_id":"00000000-0000-0000-0000-000000000002"},{"user_id":"00000000-0000-0000-0000-000000000003"}]', true);

select pg_temp.check((select outstanding_sen = 333 from public.member_balances where debtor_id = '00000000-0000-0000-0000-000000000003'), 'balance view');

select pg_temp.as_user('00000000-0000-0000-0000-000000000003');
select pg_temp.expect_error(format('select public.leave_family(%L)', :'fid'), 'OUTSTANDING_BALANCE');
select pg_temp.check((select (public.settle_all_between(:'fid', '00000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000001', gen_random_uuid()) ->> 'total_sen')::bigint = 333), 'settle all');
select pg_temp.check((select is_settled from public.expenses where id = :'eid'), 'expense settled');

-- ---------- cross-family isolation ----------
select pg_temp.as_user('00000000-0000-0000-0000-000000000004');
select public.create_family('Other family') as fid2 \gset
select pg_temp.check((select count(*) = 0 from public.expenses), 'no cross-family expenses');
select pg_temp.check((select count(*) = 0 from public.wallet_transactions), 'no cross-family wallet');
select pg_temp.check((select count(*) = 1 from public.profiles), 'only own profile visible');
select pg_temp.expect_error(format($$insert into public.bills (family_id, name, amount_sen, category, next_due_date) values (%L, 'x', 1, 'other', '2026-12-01')$$, :'fid'), 'row-level security');
select pg_temp.expect_error(format($$select public.record_settlement(%L, 1, gen_random_uuid())$$, :'p2'), 'FORBIDDEN');

-- ---------- bills ----------
select pg_temp.as_user('00000000-0000-0000-0000-000000000002');
insert into public.bills (family_id, name, provider, amount_sen, category, recurrence, next_due_date)
values (:'fid', 'Electricity', 'TNB', 15000, 'electricity', 'MONTHLY', '2026-01-31') returning id as bid \gset
select pg_temp.expect_error(format($$insert into public.bills (family_id, name, provider, amount_sen, category, recurrence, next_due_date) values (%L, 'electricity ', 'tnb', 100, 'electricity', 'MONTHLY', '2026-02-01')$$, :'fid'), 'bills_no_duplicates');
select public.mark_bill_paid(:'bid', 15000, '2026-01-30') as pay1 \gset
select pg_temp.check((select next_due_date = '2026-02-28' from public.bills where id = :'bid'), 'month-end clamp');
select pg_temp.expect_error(format($$insert into public.bill_payments (family_id, bill_id, due_date, amount_sen, paid_on) values (%L, %L, '2026-02-28', 1, '2026-02-01')$$, :'fid', :'bid'), 'permission denied');
select public.mark_bill_paid(:'bid', 15000, '2026-02-27', null, true) as pay2 \gset
select pg_temp.check((select next_due_date = '2026-03-31' from public.bills where id = :'bid'), 'anchor day restored');
select pg_temp.expect_error(format('select public.undo_bill_payment(%L)', :'pay1'), 'ONLY_LATEST_PAYMENT_UNDOABLE');
select public.undo_bill_payment(:'pay2');
select pg_temp.check((select next_due_date = '2026-02-28' from public.bills where id = :'bid'), 'undo payment');
select pg_temp.check((select count(*) = 0 from public.wallet_transactions where description = 'Electricity'), 'undo removes wallet mirror');

-- ---------- shopping limits ----------
insert into public.shopping_lists (family_id, name) values (:'fid', 'Groceries') returning id as lid \gset
select pg_temp.expect_error(format($$insert into public.shopping_lists (family_id, name) values (%L, 'Second')$$, :'fid'), 'SHOPPING_LIST_LIMIT_REACHED');
insert into public.shopping_items (family_id, list_id, name, quantity, estimated_price_sen) values (:'fid', :'lid', 'Milk', 2, 750) returning id as iid \gset
update public.shopping_items set is_purchased = true where id = :'iid';
select pg_temp.check((select purchased_by = '00000000-0000-0000-0000-000000000002' from public.shopping_items where id = :'iid'), 'purchase stamped');

-- ---------- calendar ----------
select pg_temp.expect_error(format($$insert into public.calendar_events (family_id, title, starts_at, ends_at, reminder_minutes) values (%L, 'Dinner', now(), now() + interval '1 hour', '{10,60}')$$, :'fid'), 'REMINDER_LIMIT_REACHED');
insert into public.calendar_events (family_id, title, starts_at, ends_at, reminder_minutes) values (:'fid', 'Dinner', now(), now() + interval '1 hour', '{60}') returning id as evid \gset
insert into public.event_participants (event_id, family_id, user_id) values (:'evid', :'fid', '00000000-0000-0000-0000-000000000003');

-- ---------- finance visibility ----------
insert into public.wallet_transactions (family_id, type, amount_sen, category, description, occurred_on) values (:'fid', 'INCOME', 500000, 'salary', 'Salary', '2026-12-01');
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
update public.families set finance_visibility = 'ADMINS_ONLY' where id = :'fid';
select pg_temp.check((select balance_sen = 500000 - 1000 from public.wallet_totals(:'fid')), 'wallet totals');
select pg_temp.as_user('00000000-0000-0000-0000-000000000002');
select pg_temp.check((select count(*) = 0 from public.wallet_transactions), 'finance hidden from members');
update public.families set name = 'Hacked' where id = :'fid';
select pg_temp.check((select name = 'Keluarga Aisyah' from public.families where id = :'fid'), 'members cannot rename family');

-- an edit by a member without wallet visibility must not delete the admin's wallet mirror
select public.save_expense(:'fid', null, 'Petrol', 5000, 'transport', '2026-12-02', null,
  '00000000-0000-0000-0000-000000000002', 'EQUAL',
  '[{"user_id":"00000000-0000-0000-0000-000000000001"},{"user_id":"00000000-0000-0000-0000-000000000002"}]', false) as eid2 \gset
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
select public.save_expense(:'fid', :'eid2', 'Petrol', 5000, 'transport', '2026-12-02', null,
  '00000000-0000-0000-0000-000000000002', 'EQUAL',
  '[{"user_id":"00000000-0000-0000-0000-000000000001"},{"user_id":"00000000-0000-0000-0000-000000000002"}]', true);
select pg_temp.as_user('00000000-0000-0000-0000-000000000002');
select public.save_expense(:'fid', :'eid2', 'Petrol Shell', 5000, 'transport', '2026-12-02', null,
  '00000000-0000-0000-0000-000000000002', 'EQUAL',
  '[{"user_id":"00000000-0000-0000-0000-000000000001"},{"user_id":"00000000-0000-0000-0000-000000000002"}]', false);
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
select pg_temp.check((select count(*) = 1 from public.wallet_transactions where expense_id = :'eid2'), 'wallet mirror kept on restricted edit');

-- ---------- member limit ----------
select pg_temp.as_user('00000000-0000-0000-0000-000000000005');
select public.accept_invitation(:'invite');
select pg_temp.as_user('00000000-0000-0000-0000-000000000006');
select public.accept_invitation(:'invite');
select pg_temp.as_user('00000000-0000-0000-0000-000000000007');
select pg_temp.expect_error(format('select public.accept_invitation(%L)', :'invite'), 'MEMBER_LIMIT_REACHED');

-- ---------- roles & ownership ----------
select pg_temp.as_user('00000000-0000-0000-0000-000000000002');
select pg_temp.expect_error(format($$select public.remove_family_member(%L, '00000000-0000-0000-0000-000000000006')$$, :'fid'), 'FORBIDDEN');
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
select public.set_member_role(:'fid', '00000000-0000-0000-0000-000000000002', 'ADMIN');
select pg_temp.expect_error(format('select public.leave_family(%L)', :'fid'), 'OWNER_MUST_TRANSFER');
select public.request_ownership_transfer(:'fid', '00000000-0000-0000-0000-000000000003') as tid \gset
select pg_temp.as_user('00000000-0000-0000-0000-000000000002');
select pg_temp.expect_error(format('select public.respond_ownership_transfer(%L, true)', :'tid'), 'FORBIDDEN');
select public.remove_family_member(:'fid', '00000000-0000-0000-0000-000000000006');
select pg_temp.as_user('00000000-0000-0000-0000-000000000003');
select public.respond_ownership_transfer(:'tid', true);
select pg_temp.check((select role = 'OWNER' from public.family_members where user_id = '00000000-0000-0000-0000-000000000003'), 'new owner');
select pg_temp.check((select role = 'ADMIN' from public.family_members where user_id = '00000000-0000-0000-0000-000000000001'), 'old owner demoted');
select pg_temp.check((select count(*) >= 10 from public.family_activity_logs), 'activity logged');

-- ---------- account deletion ----------
select pg_temp.as_user('00000000-0000-0000-0000-000000000005');
select public.delete_my_account();
reset role;
select pg_temp.check((select count(*) = 0 from auth.users where id = '00000000-0000-0000-0000-000000000005'), 'account deleted');
select pg_temp.check((select count(*) = 0 from public.family_members where user_id = '00000000-0000-0000-0000-000000000005'), 'membership removed');

-- ---------- in-app tips ----------
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
update public.profiles set dismissed_tips = array['home.wallet', 'expenses.split'], tips_disabled = true
where id = '00000000-0000-0000-0000-000000000001';
select pg_temp.check((select dismissed_tips = array['home.wallet', 'expenses.split'] and tips_disabled from public.profiles where id = '00000000-0000-0000-0000-000000000001'), 'tips saved');
select pg_temp.expect_error($$update public.profiles set dismissed_tips = array['Bad Tip!'] where id = '00000000-0000-0000-0000-000000000001'$$, 'check constraint');
select pg_temp.as_user('00000000-0000-0000-0000-000000000002');
update public.profiles set tips_disabled = false where id = '00000000-0000-0000-0000-000000000001';
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
select pg_temp.check((select tips_disabled from public.profiles where id = '00000000-0000-0000-0000-000000000001'), 'cannot change another user''s tips');

-- ---------- savings goals (Plus only) ----------
select pg_temp.as_user('00000000-0000-0000-0000-000000000004');
select pg_temp.expect_error(format($$insert into public.savings_goals (family_id, name, target_sen) values (%L, 'Raya', 100000)$$, :'fid2'), 'PLUS_REQUIRED');
select pg_temp.check((select (public.get_family_entitlements(:'fid2') ->> 'savings_goals')::boolean = false), 'free plan has no goals');
reset role;
insert into public.subscriptions (family_id, plan, status, current_period_end)
values (:'fid2', 'PLUS', 'ACTIVE', now() + interval '30 days')
on conflict (family_id) do update set plan = 'PLUS', status = 'ACTIVE', current_period_end = now() + interval '30 days';
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000004');
insert into public.savings_goals (family_id, name, target_sen) values (:'fid2', 'Tabung Raya', 100000) returning id as gid \gset
insert into public.savings_goal_entries (family_id, goal_id, amount_sen, member_id, entry_date)
values (:'fid2', :'gid', 60000, '00000000-0000-0000-0000-000000000004', '2026-12-01');
select pg_temp.expect_error(format($$insert into public.savings_goal_entries (family_id, goal_id, amount_sen, entry_date) values (%L, %L, -70000, '2026-12-02')$$, :'fid2', :'gid'), 'GOAL_BALANCE_NEGATIVE');
select pg_temp.expect_error(format($$insert into public.savings_goal_entries (family_id, goal_id, amount_sen, member_id, entry_date) values (%L, %L, 100, '00000000-0000-0000-0000-000000000001', '2026-12-02')$$, :'fid2', :'gid'), 'NOT_A_FAMILY_MEMBER');
insert into public.savings_goal_entries (family_id, goal_id, amount_sen, entry_date) values (:'fid2', :'gid', 40000, '2026-12-03');
select pg_temp.check((select count(*) = 1 from public.family_activity_logs where action = 'goal.reached' and entity_id = :'gid'), 'goal reached logged');
select pg_temp.expect_error(format($$insert into public.savings_goals (family_id, name, target_sen) values (%L, 'x', 1)$$, :'fid'), 'FORBIDDEN');
select pg_temp.as_user('00000000-0000-0000-0000-000000000003');
select pg_temp.check((select count(*) = 0 from public.savings_goals), 'goals isolated across families');
-- downgrade: data stays readable and deletable, but becomes read-only
reset role;
update public.subscriptions set plan = 'FREE' where family_id = :'fid2';
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000004');
select pg_temp.check((select count(*) = 1 from public.savings_goals), 'goals readable after downgrade');
select pg_temp.expect_error(format($$update public.savings_goals set name = 'x' where id = %L$$, :'gid'), 'PLUS_REQUIRED');
select pg_temp.expect_error(format($$insert into public.savings_goal_entries (family_id, goal_id, amount_sen, entry_date) values (%L, %L, 100, '2026-12-04')$$, :'fid2', :'gid'), 'PLUS_REQUIRED');
delete from public.savings_goals where id = :'gid';
select pg_temp.check((select count(*) = 0 from public.savings_goal_entries where goal_id = :'gid'), 'goal delete cascades to entries');
reset role;

-- anon has nothing
set role anon;
select pg_temp.expect_error('select * from public.families', 'permission denied');
reset role;

\echo 'ALL SMOKE TESTS PASSED'
