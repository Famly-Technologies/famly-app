-- Famly :: service_role table privileges for Edge Functions
--
-- Newer Supabase projects no longer grant table privileges to service_role
-- automatically, so the server-side functions (revenuecat-sync,
-- revenuecat-webhook, send-reminders) failed with 42501. service_role
-- already bypasses RLS; this only restores its table privileges.
-- It is never available to the app: only the anon key ships in the client.

grant usage on schema public to service_role;
grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;

-- Tables, sequences and functions added by later migrations.
alter default privileges in schema public grant select, insert, update, delete on tables to service_role;
alter default privileges in schema public grant usage, select on sequences to service_role;
alter default privileges in schema public grant execute on functions to service_role;
