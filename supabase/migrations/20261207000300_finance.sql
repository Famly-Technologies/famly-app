-- =============================================================================
-- Famly :: 0300 finance — split expenses, settlements, wallet ledger, budgets,
-- recurring bills. All amounts are BIGINT sen (1 RM = 100 sen).
-- Max single amount: RM 10,000,000.00 (1e9 sen).
-- =============================================================================

-- Parents declare UNIQUE (id, family_id) so children can reference the pair and
-- are guaranteed to live in the same family as their parent.

-- ---------------------------------------------------------------------------
-- Split expenses
-- ---------------------------------------------------------------------------
create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 100),
  amount_sen bigint not null check (amount_sen > 0 and amount_sen <= 1000000000),
  category text not null check (category ~ '^[a-z_]{1,32}$'),
  expense_date date not null,
  notes text check (notes is null or char_length(notes) <= 1000),
  paid_by uuid references public.profiles (id) on delete set null,
  split_type public.split_type not null default 'EQUAL',
  is_settled boolean not null default false,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, family_id)
);
create index expenses_family_date_idx on public.expenses (family_id, expense_date desc);
create index expenses_family_paid_by_idx on public.expenses (family_id, paid_by);
create index expenses_family_unsettled_idx on public.expenses (family_id) where not is_settled;

create trigger expenses_updated_at
  before update on public.expenses
  for each row execute function public.set_updated_at();

create table public.expense_participants (
  id uuid primary key default gen_random_uuid(),
  expense_id uuid not null,
  family_id uuid not null,
  user_id uuid references public.profiles (id) on delete set null,
  share_sen bigint not null check (share_sen >= 0),
  settled_sen bigint not null default 0 check (settled_sen >= 0),
  position smallint not null default 0,
  foreign key (expense_id, family_id) references public.expenses (id, family_id) on delete cascade,
  unique (expense_id, user_id),
  check (settled_sen <= share_sen)
);
create index expense_participants_family_user_idx on public.expense_participants (family_id, user_id);

create table public.expense_settlements (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null,
  expense_id uuid not null,
  participant_id uuid not null references public.expense_participants (id) on delete cascade,
  from_user uuid references public.profiles (id) on delete set null,
  to_user uuid references public.profiles (id) on delete set null,
  amount_sen bigint not null check (amount_sen > 0 and amount_sen <= 1000000000),
  note text check (note is null or char_length(note) <= 300),
  client_ref uuid not null unique, -- idempotency key: prevents duplicate submissions
  recorded_by uuid references public.profiles (id) on delete set null,
  settled_at timestamptz not null default now(),
  foreign key (expense_id, family_id) references public.expenses (id, family_id) on delete cascade
);
create index expense_settlements_expense_idx on public.expense_settlements (expense_id);
create index expense_settlements_family_idx on public.expense_settlements (family_id, settled_at desc);

-- ---------------------------------------------------------------------------
-- Family Wallet: a shared LEDGER of recorded income/expenses. Famly does not
-- hold, move or safeguard money; these are records only.
-- ---------------------------------------------------------------------------
create table public.wallet_transactions (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id) on delete cascade,
  type public.wallet_tx_type not null,
  amount_sen bigint not null check (amount_sen > 0 and amount_sen <= 1000000000),
  category text not null check (category ~ '^[a-z_]{1,32}$'),
  description text not null check (char_length(btrim(description)) between 1 and 120),
  occurred_on date not null,
  member_id uuid references public.profiles (id) on delete set null,
  notes text check (notes is null or char_length(notes) <= 1000),
  expense_id uuid references public.expenses (id) on delete cascade,
  bill_payment_id uuid, -- FK added after bill_payments exists
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index wallet_transactions_family_date_idx on public.wallet_transactions (family_id, occurred_on desc);
create index wallet_transactions_family_cat_idx on public.wallet_transactions (family_id, type, category);
create unique index wallet_transactions_expense_unique on public.wallet_transactions (expense_id) where expense_id is not null;

create trigger wallet_transactions_updated_at
  before update on public.wallet_transactions
  for each row execute function public.set_updated_at();
create trigger wallet_transactions_created_by
  before insert on public.wallet_transactions
  for each row execute function public.stamp_created_by();
create trigger wallet_transactions_member_ref
  before insert or update on public.wallet_transactions
  for each row execute function public.ensure_family_member_ref('member_id');

create table public.budgets (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id) on delete cascade,
  category text not null check (category ~ '^[a-z_]{1,32}$'),
  monthly_limit_sen bigint not null check (monthly_limit_sen > 0 and monthly_limit_sen <= 1000000000),
  alert_threshold_pct smallint not null default 80 check (alert_threshold_pct between 1 and 100),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (family_id, category)
);

create trigger budgets_updated_at
  before update on public.budgets
  for each row execute function public.set_updated_at();
create trigger budgets_created_by
  before insert on public.budgets
  for each row execute function public.stamp_created_by();

create or replace function public.enforce_budget_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_max int := (public.family_entitlements(new.family_id) ->> 'max_budgets')::int;
begin
  if (select count(*) from public.budgets where family_id = new.family_id) >= v_max then
    perform public.raise_app_error('BUDGET_LIMIT_REACHED');
  end if;
  return new;
end;
$$;
create trigger budgets_limit
  before insert on public.budgets
  for each row execute function public.enforce_budget_limit();

-- ---------------------------------------------------------------------------
-- Recurring bills
-- ---------------------------------------------------------------------------
create table public.bills (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  provider text check (provider is null or char_length(provider) <= 80),
  amount_sen bigint not null check (amount_sen > 0 and amount_sen <= 1000000000),
  category text not null check (category ~ '^[a-z_]{1,32}$'),
  recurrence public.bill_recurrence not null default 'MONTHLY',
  interval_days smallint check (interval_days is null or interval_days between 1 and 365),
  next_due_date date not null,
  anchor_day smallint not null default 1 check (anchor_day between 1 and 31),
  assigned_to uuid references public.profiles (id) on delete set null,
  reminders_enabled boolean not null default true,
  reminder_days_before smallint not null default 2 check (reminder_days_before between 0 and 14),
  notes text check (notes is null or char_length(notes) <= 1000),
  is_active boolean not null default true,
  completed_at timestamptz,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((recurrence = 'CUSTOM') = (interval_days is not null)),
  unique (id, family_id)
);
create index bills_family_due_idx on public.bills (family_id, next_due_date) where is_active;
-- Prevent duplicate active recurring bills (same name + provider + recurrence).
create unique index bills_no_duplicates on public.bills
  (family_id, lower(btrim(name)), lower(coalesce(btrim(provider), '')), recurrence)
  where is_active;

create trigger bills_updated_at
  before update on public.bills
  for each row execute function public.set_updated_at();
create trigger bills_created_by
  before insert on public.bills
  for each row execute function public.stamp_created_by();
create trigger bills_assignee_ref
  before insert or update on public.bills
  for each row execute function public.ensure_family_member_ref('assigned_to');

-- Keep anchor_day (preferred day-of-month) in sync when the user edits the due
-- date directly. The RPC that advances cycles sets famly.advancing = on.
create or replace function public.bills_sync_anchor()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if coalesce(current_setting('famly.advancing', true), '') <> 'on'
     and (tg_op = 'INSERT' or new.next_due_date is distinct from old.next_due_date) then
    new.anchor_day := extract(day from new.next_due_date)::smallint;
  end if;
  return new;
end;
$$;
create trigger bills_anchor
  before insert or update on public.bills
  for each row execute function public.bills_sync_anchor();

-- Compute the next due date after p_due for a recurrence. Mirrors
-- src/features/bills/recurrence.ts (tested there).
create or replace function public.next_bill_due(
  p_due date,
  p_recurrence public.bill_recurrence,
  p_interval_days int,
  p_anchor_day int
)
returns date
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_month_start date;
  v_last_day int;
begin
  case p_recurrence
    when 'NONE' then return null;
    when 'WEEKLY' then return p_due + 7;
    when 'CUSTOM' then return p_due + greatest(coalesce(p_interval_days, 1), 1);
    when 'MONTHLY' then
      v_month_start := (date_trunc('month', p_due) + interval '1 month')::date;
    when 'YEARLY' then
      v_month_start := (date_trunc('month', p_due) + interval '1 year')::date;
  end case;
  v_last_day := extract(day from (v_month_start + interval '1 month' - interval '1 day'))::int;
  return v_month_start + (least(p_anchor_day, v_last_day) - 1);
end;
$$;

create table public.bill_payments (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null,
  bill_id uuid not null,
  due_date date not null,
  amount_sen bigint not null check (amount_sen > 0 and amount_sen <= 1000000000),
  paid_on date not null,
  paid_by uuid references public.profiles (id) on delete set null,
  note text check (note is null or char_length(note) <= 300),
  recorded_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (bill_id, family_id) references public.bills (id, family_id) on delete cascade,
  unique (bill_id, due_date) -- one payment per billing cycle
);
create index bill_payments_family_paid_idx on public.bill_payments (family_id, paid_on desc);

alter table public.wallet_transactions
  add constraint wallet_transactions_bill_payment_fk
  foreign key (bill_payment_id) references public.bill_payments (id) on delete cascade;
create unique index wallet_transactions_bill_payment_unique on public.wallet_transactions (bill_payment_id)
  where bill_payment_id is not null;
