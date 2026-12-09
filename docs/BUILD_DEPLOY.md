# Build & deployment (EAS)

Famly uses Continuous Native Generation: `ios/` and `android/` are generated
from `app.json`. Do not create or edit them by hand.

## One-time setup

```bash
npx eas-cli@latest login
npx eas-cli@latest init            # creates the EAS project and writes extra.eas.projectId to app.json
npx eas-cli@latest build:configure # creates eas.json with development/preview/production profiles
```

Review `app.json` before the first store build:
- `ios.bundleIdentifier` / `android.package` are set to `com.famly.app`. Change them to identifiers you own.
- Replace the placeholder icons and splash images in `assets/images/` with Famly brand assets.
- `scheme: "famly"` must match the Supabase redirect URLs.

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

## Backend deployment checklist

1. `npx supabase db push` against the production project (migrations only, **never** `supabase/tests/*`).
2. Deploy Edge Functions and set secrets (SUPABASE_SETUP §6).
3. Configure Auth redirect URLs, SMTP and rate limits.
4. Confirm `select value from app_config where key = 'allow_mock_billing'` returns `false`.
5. Schedule `send-reminders` (PUSH_NOTIFICATIONS.md).
6. Work through [SECURITY_PRIVACY.md](SECURITY_PRIVACY.md).
