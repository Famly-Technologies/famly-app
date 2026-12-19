# Security & privacy checklist

Status key: ✅ implemented in this repo · ⚠️ needs configuration or review before launch.

## Secrets & configuration
- ✅ App bundles only `EXPO_PUBLIC_*` values (Supabase URL + anon key, public SDK keys). `lib/env.ts` documents this.
- ✅ No service-role key, webhook secret or store credential in the repo. `.env` is git-ignored and `.env.example` holds placeholders only.
- ✅ Edge Functions read secrets from Supabase secrets and authenticate callers with shared secrets (timing-safe compare for the webhook).
- ⚠️ Rotate any key that was ever pasted into chat, tickets or commits.

## Authorization
- ✅ RLS enabled on every table. Access is derived from family membership via `SECURITY DEFINER` helpers with an empty `search_path`.
- ✅ Column-level grants block writes to server-managed columns.
- ✅ Multi-step and money-moving writes go only through RPCs with validation and row locks.
- ✅ Roles (OWNER/ADMIN/MEMBER) are checked server-side. The UI only hides actions.
- ✅ Cross-family isolation, finance visibility and plan limits are covered by `supabase/tests/smoke.sql`.
- ✅ `EXECUTE` on functions is revoked from `public`/`anon` and granted explicitly.
- ⚠️ Independent security review / penetration test of the RLS policies and RPCs.

## Subscriptions
- ✅ Clients cannot write `subscriptions`. Entitlements are computed in SQL.
- ✅ The mock provider needs a `__DEV__` build, an env flag **and** a server flag (default off).
- ✅ Webhook events go to an idempotent, append-only ledger (`company.billing_events`). State is re-read from RevenueCat's REST API, so out-of-order events cannot regress a plan.
- ✅ Web Billing (RevenueCat + Stripe) is live on app.famlytechnologies.com since 2026-12-20.
- ⚠️ App Store and Google Play billing are not live yet. See SUBSCRIPTIONS.md.

## Data handling
- ✅ Storage buckets are private. Images are served by short-lived signed URLs. Size and MIME limits are enforced by the bucket.
- ✅ No sensitive data in logs: services do not log amounts, names, emails or tokens, and Edge Functions log only counts and error codes.
- ✅ Password reset does not reveal whether an email exists.
- ✅ Account deletion removes the user's photos, profile and auth user. Shared records stay with the family without the person's name (FKs set null).
- ✅ Sessions are stored with AsyncStorage (Supabase default for RN). The refresh token is long-lived.
- ⚠️ Consider moving the session to `expo-secure-store` (encrypted) via a chunked storage adapter. Secure Store values are size-limited.
- ⚠️ Privacy Policy and Terms of Service pages. The sign-up checkbox references them, but no URLs are linked yet.
- ⚠️ PDPA (Malaysia Personal Data Protection Act 2010) review: purpose notice, retention, data access/correction requests.

## Money wording
- ✅ The wallet is described as a ledger ("Famly does not hold, transfer or store money") on the wallet screen and in Settings → Privacy.
- ✅ "Settle up" only *records* that a payment happened outside Famly.

## Abuse & limits
- ✅ Invitation codes: 10 chars from a 32-symbol alphabet, expiry, max uses, revocation, admin-only creation.
- ✅ Idempotent settlements (`client_ref`) and unique bill-cycle payments prevent double submission. The UI also guards re-entrancy.
- ⚠️ Configure Supabase Auth rate limits, CAPTCHA and leaked-password protection.
- ⚠️ Add rate limiting for `preview_invitation` / `accept_invitation` brute force (e.g. a Supabase Edge rate limiter or a pg-based counter).

## Transport & platform
- ✅ HTTPS only (Supabase). PKCE auth flow for email links.
- ⚠️ Universal links / App Links (optional) if you set `EXPO_PUBLIC_INVITE_BASE_URL`.
- ⚠️ Store privacy disclosures (App Privacy, Google Data safety).
