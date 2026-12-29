# Database schema & row-level security

All business rules that matter for money, membership or plan limits are
enforced **in Postgres**. The app's own checks (Zod, `features/family/permissions.ts`,
`features/subscription/entitlements.ts`) only improve UX. A modified client
gains nothing.

## Principles

- **Money is `bigint` sen** (RM1.00 = 100) with `check (amount_sen > 0 and amount_sen <= 1e9)`. No floats anywhere.
- **Dates use the Malaysian calendar.** Due dates and expense dates are `date`.
  `public.today_kl()` gives "today" in Asia/Kuala_Lumpur. Event times are `timestamptz`.
- **Up to three families per user**, enforced by `enforce_member_limit()` (`FAMILY_LIMIT_REACHED`). Records, roles and subscriptions belong to a family, never to a user.
  Exactly one OWNER per family: partial unique index.
- **Same-family integrity**: child rows carry `family_id` and use composite
  foreign keys `(parent_id, family_id)`, so an item can never point into another
  family. Triggers (`ensure_family_member_ref`) check that referenced users
  (payer, assignee, participant) belong to the same family.
- **Errors**: functions raise `P0001` with a stable code, e.g. `OUTSTANDING_BALANCE`.
  The app maps these codes to translated messages (`errors.*`).

## Tables

| Table | Purpose / key constraints |
| --- | --- |
| `profiles` | 1:1 with `auth.users`, created by the `handle_new_user` trigger (name, language from sign-up metadata); `dismissed_tips` / `tips_disabled` store one-time tip state |
| `notification_preferences` | per-user toggles, default bill reminder days |
| `push_tokens` | Expo push tokens, written only via `register_push_token()` |
| `notification_log` | server dedupe ledger, `unique (user_id, kind, entity_id, ref_date)`, service role only |
| `app_config` | server flags; `allow_mock_billing` defaults to `'false'` |
| `families` | name, photo, `finance_visibility` (`ALL_MEMBERS` / `ADMINS_ONLY`) |
| `family_members` | role `OWNER` / `ADMIN` / `MEMBER`; member limit trigger (FREE 5, PLUS 15) |
| `subscriptions` | one row per family; **no client write grants** |
| `family_invitations` | 10-char code (no 0/O/1/I), expiry, `max_uses`, `use_count`, revocation |
| `ownership_transfers` | 72 h expiry, one pending per family |
| `family_activity_logs` | append-only feed written by triggers/RPCs |
| `expenses` | split expense header, `is_settled` maintained by RPCs |
| `expense_participants` | share per member, `settled_sen <= share_sen`, `unique (expense_id, user_id)` |
| `expense_settlements` | payments, idempotent via `unique client_ref` |
| `wallet_transactions` | ledger entries; optional unique link to an expense or bill payment |
| `budgets` | monthly limit per category; unique per family+category; plan limit trigger |
| `savings_goals` | Plus-only savings goals (ledger only): target sen, optional target date, `completed_at`; max 30 active per family |
| `savings_goal_entries` | signed amounts (+ saved / − taken out); trigger keeps each goal ≥ 0 and logs `goal.contributed/withdrawn/reached` |
| `bills` | recurrence (`NONE/WEEKLY/MONTHLY/YEARLY/CUSTOM`), `anchor_day` for month-end, duplicate guard `bills_no_duplicates` |
| `bill_payments` | `unique (bill_id, due_date)` prevents paying a cycle twice |
| `shopping_lists` | active-list limit trigger (FREE 1) |
| `shopping_items` | purchase stamping trigger (`purchased_by`, `purchased_at`) |
| `calendar_events` | `reminder_minutes int[]` restricted to a fixed set, at most 3, plan-limited by trigger |
| `event_participants` | members involved in an event |
| view `member_balances` | `security_invoker` view of outstanding debtor → creditor totals |

## Who can do what (RLS summary)

| Data | Read | Write |
| --- | --- | --- |
| Profiles | self + people who share a family | self (name, photo, language, tip state) |
| Family | members | admins (name, photo, visibility); owner deletes |
| Members / roles | members | RPCs only: owner changes roles; admins remove members (owner may remove admins) |
| Invitations | admins | RPCs only (admins) |
| Subscriptions / entitlements | members | **server only** (webhook / dev mock RPC guarded by `app_config`) |
| Expenses & settlements | members (settled history limited to 6 months on FREE) | RPCs only (`save_expense`, `record_settlement`, `settle_all_between`, `delete_settlement`); delete: creator, payer or admin |
| Wallet & budgets | `can_view_finance()`: everyone, or admins only when visibility is `ADMINS_ONLY` | wallet: creator or admin; linked entries are managed by their source; budgets: admins |
| Savings goals | `can_view_finance()` | Plus only for create/update/add entry (`PLUS_REQUIRED`); edit/delete goal: creator or admin; delete entry: creator or admin |
| Bills | members | insert any member; update creator/assignee/admin; delete creator/admin; payments via `mark_bill_paid` / `undo_bill_payment` |
| Shopping, calendar | members | members (with creator/admin rules for deletes) |
| Activity log | members | triggers/RPCs only |

Column-level `grant insert (…)`/`grant update (…)` stop clients from writing
server-managed columns (`created_by`, `is_settled`, `settled_sen`, `use_count`,
`purchased_by`, subscription fields …) even when a row policy would allow the update.

## Functions (RPC)

All `SECURITY DEFINER` with `set search_path = ''`. `EXECUTE` is revoked from
`public`/`anon` and granted to `authenticated` explicitly, function by function
(migration 0800).

- Family: `create_family`, `create_invitation`, `revoke_invitation`, `preview_invitation`,
  `accept_invitation`, `leave_family` (blocks owners while others remain, and anyone with
  outstanding split balances; the last member leaving deletes the family),
  `remove_member`, `set_member_role`, `request_/respond_/cancel_ownership_transfer`,
  `get_family_entitlements`, `register_push_token`, `delete_my_account`,
  `dev_set_mock_subscription` (refuses unless `allow_mock_billing`).
- Finance: `save_expense` (validates participants, equal split with deterministic
  remainder, custom split sum; locks amount/payer/split once payments exist; optional
  wallet mirror that members without wallet visibility cannot remove), `record_settlement`,
  `settle_all_between` (settles both directions between two people), `delete_settlement`,
  `mark_bill_paid` (rejects duplicate cycles, advances recurrence, optional wallet entry),
  `undo_bill_payment` (latest only), `wallet_totals`, `wallet_monthly_summary`
  (clamped to the plan's insight window), `wallet_category_breakdown`.

## Adding migrations

- Never edit an applied migration on a live project; add a new timestamped file.
- **Any new function must** `revoke execute … from public, anon` and grant explicitly.
  Migration 0100 revokes default privileges, but re-check grants on every new function.
- Enable RLS on every new table in the same migration that creates it.
- Run `bash scripts/verify-db.sh` and extend `supabase/tests/smoke.sql`.
- Keep `src/types/database.ts` in sync (or regenerate with `npx supabase gen types typescript`).
