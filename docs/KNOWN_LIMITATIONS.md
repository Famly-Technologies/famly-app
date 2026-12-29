# Known limitations

Famly is an MVP. It is **not production-ready** until the items marked
"before launch" are addressed.

## Before launch
- **Store billing is not integrated.** Subscribe/Restore are disabled with an explanation. Plus can only be granted by the RevenueCat webhook (implemented, untested against live RevenueCat) or the dev-only mock. See SUBSCRIPTIONS.md.
- **Brand assets**: icons and splash images are Expo template placeholders.
- **Legal**: no Privacy Policy / Terms URLs yet. Paywalls need EULA and privacy links.
- **Security review** of RLS/RPCs and a PDPA review have not been done.
- **Not tested on devices in this environment.** TypeScript, lint, unit tests, expo-doctor and the SQL smoke tests pass, but no simulator/device run, E2E test or real Supabase project was exercised.
- **Push delivery** is untested end to end (needs EAS credentials and a physical device). Push receipts are not processed.

## Product scope
- A user can belong to at most **three families**. There is no combined view across families, records cannot be moved between them, and Plus is bought per family.
- Currency is MYR only. The timezone is fixed to Asia/Kuala_Lumpur (UTC+8, no DST) for all users.
- Recurring calendar events are edited/deleted as a whole series (no per-occurrence exceptions).
- Calendar loads one-off events from 60 days ago or from the start of the viewed range, whichever is earlier.
- Expense list loads up to 200 items per filter and wallet up to 300 (no infinite scroll yet).
- Editing an expense that includes a former member re-splits it among the current members you select (the former member cannot be re-selected).
- Wallet "remaining this month" for bills counts unpaid cycles up to month end. It does not forecast amounts that vary per cycle.
- Invitation and shopping-update notifications: preferences exist, but no server sender has been built yet.
- Expo Go: remote push tokens and future native modules (RevenueCat) require a development build.

## Technical notes
- Sessions are stored in AsyncStorage (unencrypted at rest on the device). See SECURITY_PRIVACY.md.
- `src/types/database.ts` is hand-maintained. Regenerate with the Supabase CLI after schema changes and keep the exported aliases.
- `scripts/verify-db.sh` validates migrations against vanilla Postgres plus a shim, not the full Supabase platform (no GoTrue/Storage API). Also run `supabase db reset` locally.
- Realtime uses one channel per family and invalidates queries. It does not merge payloads, which favours correctness over bandwidth.
