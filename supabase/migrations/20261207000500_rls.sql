-- =============================================================================
-- Famly :: 0500 Row Level Security and column-level privileges
--
-- Model:
--   * RLS is enabled on every table. Anonymous role has no access to anything.
--   * Reads: family members can read their family's rows (wallet/budgets also
--     respect families.finance_visibility).
--   * Simple writes go through PostgREST, restricted by RLS policies AND
--     column-level GRANTs (so e.g. created_by/owner_id can never be set by a
--     client).
--   * Multi-row / invariant-heavy writes (expenses, settlements, membership,
--     invitations, bill payments, subscriptions) have NO client write grants;
--     they go through SECURITY DEFINER RPCs that re-check authorization.
-- =============================================================================

do $$
declare
  t text;
begin
  foreach t in array array[
    'profiles', 'notification_preferences', 'push_tokens', 'notification_log',
    'families', 'family_members', 'subscriptions', 'family_invitations',
    'ownership_transfers', 'family_activity_logs',
    'expenses', 'expense_participants', 'expense_settlements',
    'wallet_transactions', 'budgets', 'bills', 'bill_payments',
    'shopping_lists', 'shopping_items', 'calendar_events', 'event_participants'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Profiles
-- ---------------------------------------------------------------------------
grant select on public.profiles to authenticated;
grant update (full_name, avatar_path, preferred_language, currency, timezone, onboarded_at)
  on public.profiles to authenticated;

create policy profiles_select on public.profiles for select to authenticated
  using (id = (select auth.uid()) or public.shares_family_with(id));
create policy profiles_update on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- Notification preferences / push tokens
-- ---------------------------------------------------------------------------
grant select on public.notification_preferences to authenticated;
grant insert (user_id, bills_upcoming, bills_overdue, settlements, events, invitations, shopping, bill_reminder_days)
  on public.notification_preferences to authenticated;
grant update (bills_upcoming, bills_overdue, settlements, events, invitations, shopping, bill_reminder_days)
  on public.notification_preferences to authenticated;

create policy notification_preferences_select on public.notification_preferences for select to authenticated
  using (user_id = (select auth.uid()));
create policy notification_preferences_insert on public.notification_preferences for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy notification_preferences_update on public.notification_preferences for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

grant select, delete on public.push_tokens to authenticated;
create policy push_tokens_select on public.push_tokens for select to authenticated
  using (user_id = (select auth.uid()));
create policy push_tokens_delete on public.push_tokens for delete to authenticated
  using (user_id = (select auth.uid()));
-- notification_log: no client policies at all (service role only).

-- ---------------------------------------------------------------------------
-- Families & membership
-- ---------------------------------------------------------------------------
grant select, delete on public.families to authenticated;
grant update (name, avatar_path, finance_visibility) on public.families to authenticated;

create policy families_select on public.families for select to authenticated
  using (public.is_family_member(id));
create policy families_update on public.families for update to authenticated
  using (public.is_family_admin(id)) with check (public.is_family_admin(id));
create policy families_delete on public.families for delete to authenticated
  using (public.family_role_of(id) = 'OWNER');

grant select on public.family_members to authenticated;
create policy family_members_select on public.family_members for select to authenticated
  using (public.is_family_member(family_id));

grant select on public.subscriptions to authenticated;
create policy subscriptions_select on public.subscriptions for select to authenticated
  using (public.is_family_member(family_id));

grant select on public.family_invitations to authenticated;
create policy family_invitations_select on public.family_invitations for select to authenticated
  using (public.is_family_admin(family_id));

grant select on public.ownership_transfers to authenticated;
create policy ownership_transfers_select on public.ownership_transfers for select to authenticated
  using (public.is_family_member(family_id));

grant select on public.family_activity_logs to authenticated;
create policy family_activity_logs_select on public.family_activity_logs for select to authenticated
  using (public.is_family_member(family_id));

-- ---------------------------------------------------------------------------
-- Split expenses (writes via RPC; delete allowed for creator/payer/admin)
-- ---------------------------------------------------------------------------
grant select, delete on public.expenses to authenticated;
create policy expenses_select on public.expenses for select to authenticated
  using (
    public.is_family_member(family_id)
    and (
      not is_settled
      or public.history_cutoff(family_id) is null
      or expense_date >= public.history_cutoff(family_id)
    )
  );
create policy expenses_delete on public.expenses for delete to authenticated
  using (
    public.is_family_member(family_id)
    and (created_by = (select auth.uid()) or paid_by = (select auth.uid()) or public.is_family_admin(family_id))
  );

grant select on public.expense_participants to authenticated;
create policy expense_participants_select on public.expense_participants for select to authenticated
  using (exists (select 1 from public.expenses e where e.id = expense_id));

grant select on public.expense_settlements to authenticated;
create policy expense_settlements_select on public.expense_settlements for select to authenticated
  using (exists (select 1 from public.expenses e where e.id = expense_id));

-- ---------------------------------------------------------------------------
-- Wallet ledger & budgets (respect finance visibility)
-- ---------------------------------------------------------------------------
grant select, delete on public.wallet_transactions to authenticated;
grant insert (family_id, type, amount_sen, category, description, occurred_on, member_id, notes)
  on public.wallet_transactions to authenticated;
grant update (type, amount_sen, category, description, occurred_on, member_id, notes)
  on public.wallet_transactions to authenticated;

create policy wallet_select on public.wallet_transactions for select to authenticated
  using (public.can_view_finance(family_id));
create policy wallet_insert on public.wallet_transactions for insert to authenticated
  with check (public.can_view_finance(family_id) and expense_id is null and bill_payment_id is null);
create policy wallet_update on public.wallet_transactions for update to authenticated
  using (
    public.can_view_finance(family_id)
    and expense_id is null and bill_payment_id is null
    and (created_by = (select auth.uid()) or public.is_family_admin(family_id))
  )
  with check (public.can_view_finance(family_id));
create policy wallet_delete on public.wallet_transactions for delete to authenticated
  using (
    public.can_view_finance(family_id)
    and (created_by = (select auth.uid()) or public.is_family_admin(family_id))
  );

grant select, delete on public.budgets to authenticated;
grant insert (family_id, category, monthly_limit_sen, alert_threshold_pct) on public.budgets to authenticated;
grant update (monthly_limit_sen, alert_threshold_pct) on public.budgets to authenticated;

create policy budgets_select on public.budgets for select to authenticated
  using (public.can_view_finance(family_id));
create policy budgets_insert on public.budgets for insert to authenticated
  with check (public.is_family_admin(family_id));
create policy budgets_update on public.budgets for update to authenticated
  using (public.is_family_admin(family_id)) with check (public.is_family_admin(family_id));
create policy budgets_delete on public.budgets for delete to authenticated
  using (public.is_family_admin(family_id));

-- ---------------------------------------------------------------------------
-- Bills
-- ---------------------------------------------------------------------------
grant select, delete on public.bills to authenticated;
grant insert (family_id, name, provider, amount_sen, category, recurrence, interval_days, next_due_date,
              assigned_to, reminders_enabled, reminder_days_before, notes)
  on public.bills to authenticated;
grant update (name, provider, amount_sen, category, recurrence, interval_days, next_due_date,
              assigned_to, reminders_enabled, reminder_days_before, notes, is_active)
  on public.bills to authenticated;

create policy bills_select on public.bills for select to authenticated
  using (public.is_family_member(family_id));
create policy bills_insert on public.bills for insert to authenticated
  with check (public.is_family_member(family_id));
create policy bills_update on public.bills for update to authenticated
  using (
    public.is_family_member(family_id)
    and (created_by = (select auth.uid()) or assigned_to = (select auth.uid()) or public.is_family_admin(family_id))
  )
  with check (public.is_family_member(family_id));
create policy bills_delete on public.bills for delete to authenticated
  using (public.is_family_member(family_id) and (created_by = (select auth.uid()) or public.is_family_admin(family_id)));

grant select on public.bill_payments to authenticated;
create policy bill_payments_select on public.bill_payments for select to authenticated
  using (
    public.is_family_member(family_id)
    and (public.history_cutoff(family_id) is null or paid_on >= public.history_cutoff(family_id))
  );

-- ---------------------------------------------------------------------------
-- Shopping
-- ---------------------------------------------------------------------------
grant select, delete on public.shopping_lists to authenticated;
grant insert (family_id, name) on public.shopping_lists to authenticated;
grant update (name, archived_at) on public.shopping_lists to authenticated;

create policy shopping_lists_select on public.shopping_lists for select to authenticated
  using (public.is_family_member(family_id));
create policy shopping_lists_insert on public.shopping_lists for insert to authenticated
  with check (public.is_family_member(family_id));
create policy shopping_lists_update on public.shopping_lists for update to authenticated
  using (public.is_family_member(family_id)) with check (public.is_family_member(family_id));
create policy shopping_lists_delete on public.shopping_lists for delete to authenticated
  using (public.is_family_member(family_id) and (created_by = (select auth.uid()) or public.is_family_admin(family_id)));

grant select, delete on public.shopping_items to authenticated;
grant insert (family_id, list_id, name, quantity, unit, estimated_price_sen, category, assigned_to, notes, is_purchased)
  on public.shopping_items to authenticated;
grant update (name, quantity, unit, estimated_price_sen, category, assigned_to, notes, is_purchased)
  on public.shopping_items to authenticated;

create policy shopping_items_select on public.shopping_items for select to authenticated
  using (public.is_family_member(family_id));
create policy shopping_items_insert on public.shopping_items for insert to authenticated
  with check (public.is_family_member(family_id));
create policy shopping_items_update on public.shopping_items for update to authenticated
  using (public.is_family_member(family_id)) with check (public.is_family_member(family_id));
create policy shopping_items_delete on public.shopping_items for delete to authenticated
  using (public.is_family_member(family_id));

-- ---------------------------------------------------------------------------
-- Calendar
-- ---------------------------------------------------------------------------
grant select, delete on public.calendar_events to authenticated;
grant insert (family_id, title, description, location, starts_at, ends_at, all_day, recurrence,
              recurrence_until, reminder_minutes, color)
  on public.calendar_events to authenticated;
grant update (title, description, location, starts_at, ends_at, all_day, recurrence,
              recurrence_until, reminder_minutes, color)
  on public.calendar_events to authenticated;

create policy calendar_events_select on public.calendar_events for select to authenticated
  using (public.is_family_member(family_id));
create policy calendar_events_insert on public.calendar_events for insert to authenticated
  with check (public.is_family_member(family_id));
create policy calendar_events_update on public.calendar_events for update to authenticated
  using (public.is_family_member(family_id) and (created_by = (select auth.uid()) or public.is_family_admin(family_id)))
  with check (public.is_family_member(family_id));
create policy calendar_events_delete on public.calendar_events for delete to authenticated
  using (public.is_family_member(family_id) and (created_by = (select auth.uid()) or public.is_family_admin(family_id)));

grant select, insert, delete on public.event_participants to authenticated;
create policy event_participants_select on public.event_participants for select to authenticated
  using (public.is_family_member(family_id));
create policy event_participants_insert on public.event_participants for insert to authenticated
  with check (
    exists (
      select 1 from public.calendar_events e
      where e.id = event_id and e.family_id = event_participants.family_id
        and (e.created_by = (select auth.uid()) or public.is_family_admin(e.family_id))
    )
  );
create policy event_participants_delete on public.event_participants for delete to authenticated
  using (
    exists (
      select 1 from public.calendar_events e
      where e.id = event_id
        and (e.created_by = (select auth.uid()) or public.is_family_admin(e.family_id))
    )
  );
