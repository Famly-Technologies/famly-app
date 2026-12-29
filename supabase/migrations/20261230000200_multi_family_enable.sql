-- =============================================================================
-- Famly :: several families per user, part 2 of 2 (switch on)
--
-- Apply only after the app version that reads several memberships is live:
-- older versions expect one membership row per user.
-- The limit of three is enforced by enforce_member_limit() (part 1).
-- =============================================================================

-- Also serves lookups by user (the primary key starts with family_id).
create index family_members_user_idx on public.family_members (user_id);
drop index public.family_members_one_family_per_user;
