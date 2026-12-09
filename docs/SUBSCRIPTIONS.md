# Subscriptions: Famly Plus

| Plan | Price | Scope |
| --- | --- | --- |
| Free | RM0 | default for every family |
| Plus monthly | RM12.90 / month (`famly_plus_monthly`) | whole family |
| Plus yearly | RM99.90 / year (`famly_plus_yearly`, 35% saving) | whole family |

| Entitlement | Free | Plus |
| --- | --- | --- |
| Members | 5 | 15 |
| Active shopping lists | 1 | 50 |
| Expense & bill history | 6 months | full |
| Budgets | 3 | 50 |
| Insights | 3-month summary | 12-month trends |
| Reminders per event | 1 | 3 |
| Savings Goals (Tabung Matlamat) | not available (read-only after a downgrade) | included (up to 30 active goals) |

Limits live in `public.family_entitlements()` (SQL) and are mirrored in
`src/features/subscription/entitlements.ts` for display. Keep both in sync.

## How enforcement works

- **The server decides.** `family_has_plus()` reads `public.subscriptions`, which
  clients cannot write. Triggers enforce member, list, budget and reminder limits.
  RLS (`history_cutoff`) limits history, and `wallet_monthly_summary` clamps
  insight months. Savings goal writes raise `PLUS_REQUIRED` without an active
  Plus plan; existing goals stay readable and deletable after a downgrade.
- The app reads entitlements via `get_family_entitlements` and refreshes them
  after any billing action. It never flips to Plus from local state.
- `src/features/subscription/provider.ts` is the billing abstraction:
  - `unavailable` (default): Subscribe/Restore are disabled with an explanation.
  - `mock` (dev only): calls `dev_set_mock_subscription`, which raises
    `MOCK_BILLING_DISABLED` unless `app_config.allow_mock_billing = 'true'`.

## Production integration (RevenueCat): not yet wired

1. **Stores**
   - App Store Connect: create an auto-renewable subscription group "Famly Plus"
     with products `famly_plus_monthly` and `famly_plus_yearly` (Malaysia pricing
     RM12.90 / RM99.90). Complete the Paid Apps agreement, tax and banking.
   - Google Play Console: create subscriptions with the same ids and base plans
     (monthly / yearly, auto-renewing). Set up a merchant account.
2. **RevenueCat**: create a project, add both apps, import the products, create
   an entitlement `plus` and an offering with both packages.
3. **App**
   - `npx expo install react-native-purchases`. This is a native module, so it needs a development/store build, not Expo Go.
   - Configure with the **public** SDK keys `EXPO_PUBLIC_REVENUECAT_IOS_KEY` / `_ANDROID_KEY`.
   - Call `Purchases.logIn(familyId)` before purchasing. Plus is per family, and
     the webhook maps `app_user_id` to `family_id`.
   - Add a `revenuecat` implementation of `BillingProvider` (`purchase` →
     `Purchases.purchasePackage`, `restore` → `Purchases.restorePurchases`). Then
     refresh entitlements from the server. Do not trust `customerInfo` for gating.
   - Only owners/admins can purchase (the UI already restricts this).
4. **Webhook**: deploy `supabase/functions/revenuecat-webhook`. In RevenueCat
   → Integrations → Webhooks, set the URL to
   `https://<ref>.functions.supabase.co/revenuecat-webhook` and an Authorization
   header value equal to the `REVENUECAT_WEBHOOK_AUTH` secret.
   - Handled events: INITIAL_PURCHASE, RENEWAL, PRODUCT_CHANGE, UNCANCELLATION,
     SUBSCRIPTION_EXTENDED, CANCELLATION, BILLING_ISSUE, EXPIRATION.
   - Hardening to do before launch: ignore out-of-order events by storing the
     last `event_timestamp_ms`, and optionally re-fetch the subscriber from the
     RevenueCat REST API instead of trusting the payload.

## Store policy requirements (iOS & Android)

- Digital features unlocked in-app **must** use Apple IAP / Google Play Billing.
  Do not link to external payment for Plus.
- The paywall must show price, period, auto-renewal terms, and links to Terms of
  Use (EULA) and the Privacy Policy. The current screen shows price and renewal
  terms; **add the legal links** before submission.
- Provide **Restore Purchases** (iOS requirement). The button exists and is
  wired to the provider.
- Provide a way to manage/cancel. The app links to the App Store / Play
  subscription management pages.
- Family sharing: the subscription is bought by one admin and applies to the
  family group inside Famly. It is **not** Apple Family Sharing. Make this clear
  in the store description.
- Malaysia applies Sales and Service Tax (SST) on digital services. Store prices
  are tax-inclusive per store settings.
