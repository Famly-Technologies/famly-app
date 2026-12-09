-- =============================================================================
-- Famly :: 1100 in-app tips. Stores which one-time tips a user has dismissed,
-- per account, so they do not reappear on another device.
-- =============================================================================

alter table public.profiles
  add column dismissed_tips text[] not null default '{}'
    check (cardinality(dismissed_tips) <= 100
           and array_to_string(dismissed_tips, ',') ~ '^([a-z][a-zA-Z0-9_.]{0,47}(,|$))*$'),
  add column tips_disabled boolean not null default false;

-- Users update only their own row (existing profiles_update policy).
grant update (dismissed_tips, tips_disabled) on public.profiles to authenticated;
