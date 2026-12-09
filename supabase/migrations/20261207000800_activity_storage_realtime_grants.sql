-- =============================================================================
-- Famly :: 0800 activity triggers, storage buckets, realtime, function grants
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Activity triggers for tables written directly through PostgREST.
-- TG_ARGV: [0] action, [1] entity_type, [2] label column
-- ---------------------------------------------------------------------------
create or replace function public.activity_trigger()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.log_activity(new.family_id, tg_argv[0], tg_argv[1], new.id, to_jsonb(new) ->> tg_argv[2]);
  return new;
end;
$$;

create trigger bills_activity after insert on public.bills
  for each row execute function public.activity_trigger('bill.created', 'bill', 'name');
create trigger shopping_lists_activity after insert on public.shopping_lists
  for each row execute function public.activity_trigger('shopping_list.created', 'shopping_list', 'name');
create trigger calendar_events_activity after insert on public.calendar_events
  for each row execute function public.activity_trigger('event.created', 'event', 'title');
create trigger shopping_items_purchased_activity after update of is_purchased on public.shopping_items
  for each row when (new.is_purchased and not old.is_purchased)
  execute function public.activity_trigger('shopping_item.purchased', 'shopping_item', 'name');

-- ---------------------------------------------------------------------------
-- Storage: private buckets, access via signed URLs.
--   avatars/<user_id>/<file>         owner writes, family members read
--   family-images/<family_id>/<file> admins write, family members read
-- ---------------------------------------------------------------------------
create or replace function public.try_uuid(p text)
returns uuid
language plpgsql
immutable
set search_path = ''
as $$
begin
  return p::uuid;
exception when others then
  return null;
end;
$$;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('avatars', 'avatars', false, 5242880, array['image/jpeg', 'image/png', 'image/webp']),
  ('family-images', 'family-images', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy "avatars read" on storage.objects for select to authenticated
  using (
    bucket_id = 'avatars'
    and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or public.shares_family_with(public.try_uuid((storage.foldername(name))[1]))
    )
  );
create policy "avatars insert own" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "avatars update own" on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "avatars delete own" on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "family images read" on storage.objects for select to authenticated
  using (bucket_id = 'family-images' and public.is_family_member(public.try_uuid((storage.foldername(name))[1])));
create policy "family images insert admin" on storage.objects for insert to authenticated
  with check (bucket_id = 'family-images' and public.is_family_admin(public.try_uuid((storage.foldername(name))[1])));
create policy "family images update admin" on storage.objects for update to authenticated
  using (bucket_id = 'family-images' and public.is_family_admin(public.try_uuid((storage.foldername(name))[1])));
create policy "family images delete admin" on storage.objects for delete to authenticated
  using (bucket_id = 'family-images' and public.is_family_admin(public.try_uuid((storage.foldername(name))[1])));

-- ---------------------------------------------------------------------------
-- Realtime (postgres_changes respects RLS).
-- ---------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table
      public.expenses, public.expense_participants, public.expense_settlements,
      public.wallet_transactions, public.bills, public.bill_payments,
      public.shopping_lists, public.shopping_items,
      public.calendar_events, public.family_members, public.family_activity_logs;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Function privileges: deny by default, then allow the client-facing surface.
-- ---------------------------------------------------------------------------
revoke execute on all functions in schema public from public, anon, authenticated;

grant select on public.member_balances to authenticated;

-- Helpers referenced from RLS policies / invoker functions.
grant execute on function
  public.today_kl(),
  public.is_family_member(uuid),
  public.is_family_admin(uuid),
  public.family_role_of(uuid),
  public.shares_family_with(uuid),
  public.can_view_finance(uuid),
  public.history_cutoff(uuid),
  public.try_uuid(text)
to authenticated;

-- Client RPC surface.
grant execute on function
  public.create_family(text, text),
  public.create_invitation(uuid, int, int),
  public.revoke_invitation(uuid),
  public.preview_invitation(text),
  public.accept_invitation(text),
  public.leave_family(uuid),
  public.remove_family_member(uuid, uuid),
  public.set_member_role(uuid, uuid, public.family_role),
  public.request_ownership_transfer(uuid, uuid),
  public.respond_ownership_transfer(uuid, boolean),
  public.cancel_ownership_transfer(uuid),
  public.get_family_entitlements(uuid),
  public.dev_set_mock_subscription(uuid, public.billing_period),
  public.register_push_token(text, text),
  public.delete_my_account(),
  public.save_expense(uuid, uuid, text, bigint, text, date, text, uuid, public.split_type, jsonb, boolean),
  public.record_settlement(uuid, bigint, uuid, text),
  public.settle_all_between(uuid, uuid, uuid, uuid),
  public.delete_settlement(uuid),
  public.mark_bill_paid(uuid, bigint, date, text, boolean),
  public.undo_bill_payment(uuid),
  public.wallet_totals(uuid),
  public.wallet_monthly_summary(uuid, int),
  public.wallet_category_breakdown(uuid, date)
to authenticated;
