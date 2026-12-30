# Supabase setup

Hubna needs one Supabase project. Nothing here requires the service-role key on
a device: the app uses the **anon key** only, and every rule is enforced by
Postgres (RLS + `SECURITY DEFINER` functions).

## 1. Create the project

1. Create a project at supabase.com. A Singapore region keeps latency low for Malaysia.
2. Copy **Project URL** and **anon public key** from *Project Settings → API*
   into `.env`:
   ```
   EXPO_PUBLIC_SUPABASE_URL=https://<ref>.supabase.co
   EXPO_PUBLIC_SUPABASE_ANON_KEY=<anon key>
   ```
   Never copy the `service_role` key into `.env` or the app.

## 2. Apply the migrations

With the Supabase CLI:

```bash
npx supabase login
npx supabase link --project-ref <ref>
npx supabase db push          # applies supabase/migrations/* in order
```

Or paste each file from `supabase/migrations/` into the SQL editor **in order**:

| File | Contents |
| --- | --- |
| `20261207000100_foundation.sql` | extensions, enums, helpers, `app_config`, profiles, notification preferences, push tokens, notification log |
| `20261207000200_families.sql` | families, members, subscriptions, entitlement functions, invitations, ownership transfers, activity log |
| `20261207000300_finance.sql` | expenses, participants, settlements, wallet, budgets, bills, bill payments |
| `20261207000400_shopping_calendar.sql` | shopping lists/items, calendar events/participants, plan-limit triggers |
| `20261207000500_rls.sql` | RLS on every table, column-level grants, policies |
| `20261207000600_family_rpc.sql` | family/invite/ownership/account RPCs |
| `20261207000700_finance_rpc.sql` | expense, settlement, bill payment and wallet summary RPCs, `member_balances` view |
| `20261207000800_activity_storage_realtime_grants.sql` | activity triggers, private storage buckets + policies, realtime publication, function grants |

## 3. Auth settings

*Authentication → Providers → Email*: enable email sign-up and **Confirm email**.

*Authentication → URL Configuration → Redirect URLs*: add the deep links the
app sends (it uses `Linking.createURL('auth-callback')`):

- `https://app.famlytechnologies.com/**` (web app and iOS/Android store builds)
- `hubna://auth-callback` (development builds)
- For Expo Go during development: `exp://**` (or the exact `exp://<lan-ip>:8081/--/auth-callback` printed by Expo)

Set the **Site URL** to your website if you have one, or to `hubna://auth-callback`.

Recommended: set a minimum password length of 8 to match the app. Enable
leaked-password protection and CAPTCHA if available on your plan. For
production, configure custom SMTP so email deliverability does not depend on
the default rate-limited sender.

## 4. Storage

Migration 0800 creates two **private** buckets, `avatars` and `family-images`
(5 MB, jpeg/png/webp), with policies:
- `avatars/<user-id>/…`: owner writes; anyone who shares a family can read.
- `family-images/<family-id>/…`: members read; admins write.

The app reads images through short-lived signed URLs.

## 5. Realtime

Migration 0800 adds the family tables to the `supabase_realtime` publication.
Realtime respects RLS, so clients only receive rows from their own family.

## 6. Edge Functions (optional for local MVP testing)

```bash
npx supabase functions deploy revenuecat-webhook --no-verify-jwt
npx supabase functions deploy send-reminders --no-verify-jwt
npx supabase functions deploy revenuecat-sync      # keeps JWT verification
npx supabase secrets set REVENUECAT_WEBHOOK_AUTH=<long random string>
npx supabase secrets set REVENUECAT_SECRET_KEY=<RevenueCat secret API key>
npx supabase secrets set CRON_SECRET=<long random string>
# optional, only if Expo push security is enabled:
npx supabase secrets set EXPO_ACCESS_TOKEN=<expo access token>
```

`revenuecat-sync` is called by the signed-in app, so it keeps JWT verification.
`--no-verify-jwt` is required for the other two because RevenueCat and the scheduler call these
functions without a Supabase JWT; each function checks its own shared secret
instead. See [SUBSCRIPTIONS.md](SUBSCRIPTIONS.md) and
[PUSH_NOTIFICATIONS.md](PUSH_NOTIFICATIONS.md).

## 7. Development-only mock billing

`app_config.allow_mock_billing` is `'false'` by default. Only on a **development**
project may you enable test subscriptions:

```sql
update public.app_config set value = 'true' where key = 'allow_mock_billing';
```

and set `EXPO_PUBLIC_ENABLE_MOCK_BILLING=true` in a dev build. Never do either
on production: the server flag is the real guard.

## 8. Verify

`bash scripts/verify-db.sh` applies all migrations to a local Postgres container
and runs the smoke tests. It uses a small shim (`supabase/tests/shim.sql`) in
place of the Supabase platform. **Do not** apply the shim to a real project.
