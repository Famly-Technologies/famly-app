# Build & deployment (EAS)

Hubna uses Continuous Native Generation: `ios/` and `android/` are generated
from `app.json`. Do not create or edit them by hand.

## One-time setup

```bash
npx eas-cli@latest login
npx eas-cli@latest init            # creates the EAS project and writes extra.eas.projectId to app.json
npx eas-cli@latest build:configure # creates eas.json with development/preview/production profiles
```

Review `app.json` before the first store build:
- `ios.bundleIdentifier` / `android.package` are set to `com.famlytechnologies.hubna`.
- Replace the placeholder icons and splash images in `assets/images/` with Hubna brand assets.
- `scheme: "hubna"` must match the Supabase redirect URLs.

## Environment variables in builds

`EXPO_PUBLIC_*` values are inlined at build time. Add them as **EAS environment
variables** (Expo dashboard → Project → Environment variables, or
`eas env:create`) for each environment (development / preview / production).
They are public by design. Never add the Supabase service-role key or webhook
secrets there.

Production must **not** set `EXPO_PUBLIC_ENABLE_MOCK_BILLING`. Even if it did,
the mock is compiled out of release builds (`__DEV__` is false) and the server
refuses because `app_config.allow_mock_billing` is `'false'`.

## Builds

```bash
npx eas-cli@latest build --profile development --platform all   # dev client (needed for push + native modules)
npx eas-cli@latest build --profile preview --platform android   # internal testing APK/AAB
npx eas-cli@latest build --profile production --platform all
```

## Submitting

```bash
npx eas-cli@latest submit --platform ios
npx eas-cli@latest submit --platform android
```

Store listings need a privacy policy URL, data-safety / privacy nutrition labels
(email, name, photos, financial records the user enters), and subscription
metadata (see [SUBSCRIPTIONS.md](SUBSCRIPTIONS.md)).

## Over-the-air updates

```bash
npx eas-cli@latest update --branch production --message "Fix …"
```

OTA updates can only change JS/assets. Adding a native module (for example
`react-native-purchases`) needs a new store build.

## Web app (Cloudflare) — app.famlytechnologies.com

The web PWA is a static Expo export served by Cloudflare Workers static assets
(`wrangler.jsonc`, no Worker script). Unknown paths return `index.html`
(`not_found_handling: single-page-application`) so `/home`, `/invite/<code>`
and `/reset-password` work on reload. `public/_headers` adds security headers and
long caching for content-hashed files in `/_expo/static/`.

### One-time setup

1. `famlytechnologies.com` must be an active zone in the same Cloudflare account,
   and `app.famlytechnologies.com` must **not** already have a DNS record
   (Wrangler creates it as a custom domain).
2. `npx wrangler login` (opens the browser; sign in to the Cloudflare account yourself).
3. Copy `.env.production.example` to `.env.production` and fill in the anon key.
   `.env.production` is git-ignored. Keep `EXPO_PUBLIC_REVENUECAT_WEB_KEY` **empty**
   until RevenueCat issues the production Web Billing key. Never put the sandbox
   key (`rcb_sb_…`) there.
4. Supabase → Authentication → URL Configuration: Site URL
   `https://app.famlytechnologies.com`, and add
   `https://app.famlytechnologies.com/**` to Redirect URLs.

### Build and deploy

```bash
npm run build:web   # builds dist/ from .env.production only and checks it
npx wrangler deploy # uploads dist/ and attaches app.famlytechnologies.com
```

`build:web` (`scripts/build-web.mjs`) ignores `.env`, refuses a sandbox web key,
mock billing, a Test Store key or a non-anon Supabase key, and fails if a
development billing key is found in `dist/`. Do not deploy if it fails.

### After deploying

- Open `https://app.famlytechnologies.com/invite/TEST` and reload: the app must load, not a 404.
- Sign up with a new email, confirm, reset the password, sign in.
- The subscription screen must show **Subscribe** with RM12.90 / RM99.90. Without a web key it shows "coming soon" instead.
- Run [MANUAL_TEST_PLAN.md](MANUAL_TEST_PLAN.md) on the live URL.
- Rollback: `npx wrangler rollback` restores the previous version.

## Backend deployment checklist

1. `npx supabase db push` against the production project (migrations only, **never** `supabase/tests/*`).
2. Deploy Edge Functions and set secrets (SUPABASE_SETUP §6).
3. Configure Auth redirect URLs, SMTP and rate limits.
4. Confirm `select value from app_config where key = 'allow_mock_billing'` returns `false`.
5. Schedule `send-reminders` (PUSH_NOTIFICATIONS.md).
6. Work through [SECURITY_PRIVACY.md](SECURITY_PRIVACY.md).

## RevenueCat SDK version

Keep `react-native-purchases` on version 11. Version 12 installs on iOS only through
Swift Package Manager, while EAS builds this app with CocoaPods, so `pod install` fails.
RevenueCat recommends version 11 for Expo apps that still use CocoaPods.
