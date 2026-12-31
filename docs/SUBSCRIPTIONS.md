# Subscriptions: Hubna Plus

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

## RevenueCat integration

### How it fits together

- The app uses `react-native-purchases` (`revenuecat` provider in
  `src/features/subscription/provider.ts`). It is active on iOS/Android when a
  RevenueCat key is set, and never on web or in Expo Go (which only has
  RevenueCat's mock "preview" mode).
- The RevenueCat customer is the **family id** (`appUserID` / `Purchases.logIn`),
  because Plus is per family.
- After a purchase or restore, the app calls the `revenuecat-sync` Edge
  Function. It checks the caller belongs to the family, reads the customer from
  the RevenueCat REST API (v1, secret key) and writes `public.subscriptions`.
  Plus is never granted from `customerInfo` on the device.
- The `revenuecat-webhook` function keeps the row current for renewals,
  cancellations and expiry. Webhooks need a paid RevenueCat plan; without them
  the plan only updates when the app syncs (purchase or Restore purchases).

### Test payments with the RevenueCat Test Store (no App Store / Play setup)

1. RevenueCat dashboard: create a project, then **Apps and providers → Test
   configuration → Test Store**. Copy its API key.
2. **Product catalog → Products** (Test Store): `famly_plus_monthly` (1 month,
   RM12.90) and `famly_plus_yearly` (1 year, RM99.90). Test Store products cannot
   be edited after saving.
3. An entitlement with both products (the Famly App project uses `famly_plus`; set
   `npx supabase secrets set REVENUECAT_ENTITLEMENT_ID=<identifier>`, default `plus`); offering `default` (set as current)
   with a monthly and an annual package.
4. **Project settings → API keys**: create a **secret** key (v1). Store it only
   on the server: `npx supabase secrets set REVENUECAT_SECRET_KEY=...`, then
   `npx supabase functions deploy revenuecat-sync`. While testing, also set
   `REVENUECAT_ALLOW_TEST_STORE=true`: without it the server ignores Test Store
   purchases, so a leaked Test Store key cannot unlock Plus.
5. Put the Test Store key in `.env` as `EXPO_PUBLIC_REVENUECAT_TEST_STORE_KEY`.
   It is a public SDK key, but must never ship: the SDK crashes on purpose if a
   Test Store key runs in a release build, and `env.ts` ignores it outside `__DEV__`.
6. Build a development client once (native code changed):
   `npx eas-cli@latest build --profile development --platform android`
   (or `development-simulator` for the iOS simulator). Install it, then run
   `npx expo start`; the dev client loads JS (and the `.env` values) from Metro.
7. In the app: **Settings → Hubna Plus → Subscribe**. The Test Store shows a
   dialog to simulate success, failure or cancel. Test subscriptions renew fast
   (monthly every 5 minutes, at most 5 renewals). To buy again with the same
   family, delete the customer in RevenueCat.

The dev-only `mock` provider is only used when no RevenueCat key is set.

### Before a real store release

1. **Stores**
   - App Store Connect: create an auto-renewable subscription group "Hubna Plus"
     with products `famly_plus_monthly` and `famly_plus_yearly` (Malaysia pricing
     RM12.90 / RM99.90). Complete the Paid Apps agreement, tax and banking.
   - Google Play Console: create subscriptions with the same ids and base plans
     (monthly / yearly, auto-renewing). Set up a merchant account. Play reports
     them as `<id>:<base plan>`; both functions strip the base plan.
2. **RevenueCat**: add the iOS and Android apps, import the store products into
   the same entitlement and offering, and set `EXPO_PUBLIC_REVENUECAT_IOS_KEY` /
   `_ANDROID_KEY` as EAS environment variables for store builds (local `.env` is
   not uploaded to EAS). Remove the Test Store key from release configuration
   and run `npx supabase secrets unset REVENUECAT_ALLOW_TEST_STORE`; the next sync
   then returns Test Store families to Free.
3. **Webhook**: deploy `supabase/functions/revenuecat-webhook`
   (`--no-verify-jwt`). In RevenueCat → Integrations → Webhooks, set the URL to
   `https://<ref>.functions.supabase.co/revenuecat-webhook` and an Authorization
   header value equal to the `REVENUECAT_WEBHOOK_AUTH` secret.
   - Handled events: INITIAL_PURCHASE, RENEWAL, PRODUCT_CHANGE, UNCANCELLATION,
     SUBSCRIPTION_EXTENDED, CANCELLATION, BILLING_ISSUE, EXPIRATION.
4. **How the webhook processes events**
   - **Ledger first.** Every event is first recorded in `company.billing_events` through `public.record_billing_event`, which is executable by service_role only.
     - The ledger is idempotent by RevenueCat's event `id`. A duplicate delivery only bumps `attempts`.
     - The ledger is append-only.
     - Sandbox and Test Store events are stored with `environment = 'SANDBOX'`, so they never count as revenue.
     - No subscriber attributes, aliases or anonymous ids are stored.
   - **State comes from REST, not the payload.** The webhook then re-reads each affected family from the RevenueCat REST API, using the same code as `revenuecat-sync` (`_shared/revenuecat.ts`).
     - Late, duplicated or out-of-order events therefore cannot regress the plan.
     - `TRANSFER` re-syncs both the old and the new family.
     - This step needs `REVENUECAT_SECRET_KEY` on the webhook too, which is the same project secret.
   - **Retries.** On a database or RevenueCat failure the webhook returns 500, and RevenueCat retries about 5 times over about 80 minutes.
   - **Optional HMAC signature.** Set `REVENUECAT_WEBHOOK_SIGNING_SECRET` to the webhook signing secret from RevenueCat. Once it is set, the `X-RevenueCat-Webhook-Signature` header is required.
   - **Plan requirement.** RevenueCat webhooks require the RevenueCat **Pro** plan.

### Web / PWA: RevenueCat Web Billing (Stripe)

The web build sells Plus through RevenueCat Web Billing. RevenueCat hosts the
Stripe checkout. The app holds only a **public** Web Billing key and never a
Stripe key. The RevenueCat customer is still the family id, so one
subscription covers the family on every platform, and the same server sync
and webhook record it. `supabase/functions` does not need any changes.

Code: `src/features/subscription/webBilling.web.ts` (web only) and
`webBilling.ts` (native stand-in), wired in `provider.ts`.

Setup:

1. Create a Stripe account (Malaysia) and complete activation: business
   details, bank account and statement descriptor.
2. RevenueCat → *Apps and providers* → add a **Web Billing** app. Connect Stripe
   through the RevenueCat Stripe App. Only the RevenueCat project owner can do
   this. Set the default currency to MYR.
3. Create Web Billing products with the **same identifiers**:
   - `famly_plus_monthly`: 1 month, RM12.90
   - `famly_plus_yearly`: 1 year, RM99.90

   Prices cannot be edited once they are created.
4. Attach both products to the `famly_plus` entitlement. Add them as packages
   in the **current** offering.
5. Put the Web Billing **public** API key in `EXPO_PUBLIC_REVENUECAT_WEB_KEY`
   for the web build.
   - Use the sandbox key with Stripe test cards while testing.
   - Use the production key for the live site.
   - Never deploy the sandbox key to the live site.
   - The server ignores sandbox purchases (REST `is_sandbox`, webhook
     `environment: SANDBOX`) unless `REVENUECAT_ALLOW_SANDBOX=true` is set.
     Set it only while testing with Stripe test cards, then
     `npx supabase secrets unset REVENUECAT_ALLOW_SANDBOX`; the next sync
     returns sandbox families to Free.
   - Production keeps `REVENUECAT_ALLOW_SANDBOX=app_store`: App Review and TestFlight
     buy in Apple's sandbox, and Apple rejects the app if Plus does not unlock.
     Sandbox events still never count as revenue.
6. Taxes: decide on SST registration and configure tax collection in the
   RevenueCat/Stripe tax settings with your accountant.

Behaviour:

- **Restore** on web only asks the server to re-read RevenueCat. Nothing is
  stored on the device.
- **Manage subscription** opens RevenueCat's customer portal. Customers can
  cancel there, update their card and download receipts. If the family
  subscribed through the App Store or Google Play, it opens that store's page
  instead.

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
  family group inside Hubna. It is **not** Apple Family Sharing. Make this clear
  in the store description.
- Malaysia applies Sales and Service Tax (SST) on digital services. Store prices
  are tax-inclusive per store settings.
