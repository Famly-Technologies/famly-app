# Famly — *Your Family, One Space.*

Famly is a mobile app for Malaysian families: split expenses, a family wallet
**ledger**, monthly bills, shared shopping lists, a family calendar and
savings goals (Famly Plus), in English and Bahasa Melayu, with amounts in MYR (RM).

> Famly records money; it never holds, transfers or safeguards money. The
> Family Wallet is a shared ledger only.

**Status: MVP, not production-ready.** The core app, database, security model
and tests are implemented and verified locally. Store billing, push delivery,
brand assets, legal pages and a security review still need to be done. See
[docs/KNOWN_LIMITATIONS.md](docs/KNOWN_LIMITATIONS.md).

## Stack

| Area | Choice |
| --- | --- |
| App | Expo SDK 58, React Native 0.88, React 19, TypeScript (strict) |
| Navigation | Expo Router (typed routes, `Stack.Protected` guards) |
| Backend | Supabase: Auth (PKCE), Postgres + RLS, Realtime, Storage |
| Server state | TanStack Query (family-scoped keys, realtime invalidation) |
| Forms | React Hook Form + Zod 4 |
| Notifications | expo-notifications (local reminders) + Expo Push (server) |
| i18n | Built-in typed dictionaries (`src/locales/en.ts`, `ms.ts`) |

## Quick start

```bash
npm install
cp .env.example .env          # then fill in the Supabase URL and anon key
npx expo start
```

You need a Supabase project with the migrations applied first. Follow
[docs/SUPABASE_SETUP.md](docs/SUPABASE_SETUP.md). Without a configured `.env`,
the app shows a "Setup required" screen instead of crashing.

## Scripts

| Command | What it does |
| --- | --- |
| `npm start` | Expo dev server |
| `npm run typecheck` | `tsc --noEmit` (strict) |
| `npm run lint` | `expo lint` (includes React Compiler rules) |
| `npm test` | Jest unit tests (money, splits, settlements, budgets, recurrence, planner, savings goals, permissions, entitlements, validation) |
| `npm run doctor` | `expo-doctor` |
| `bash scripts/verify-db.sh` | Applies every migration to a throwaway Postgres in Docker and runs SQL smoke tests (RLS, RPCs, limits) |

## Project structure

```
src/
  app/                     Expo Router routes (screens only)
    (auth)/                welcome, sign-in, sign-up, forgot-password, check-email
    (setup)/               profile-setup, family-setup, create-family, join-family
    (app)/(tabs)/          home, expenses, bills, shopping, calendar
    (app)/expenses|bills|calendar|wallet|family|settings|shopping/   stack screens
    auth-callback.tsx      PKCE email-link handler
    invite/[code].tsx      invitation deep link
  components/ui/           design system (Text, Button, Card, Sheet, charts…)
  components/app|form|expenses|bills|shopping|calendar|wallet/   feature components
  features/                pure domain logic (+ unit tests) and hooks
  services/                Supabase data access (one file per module)
  providers/               Auth, Family, I18n, Theme, Realtime
  hooks/                   TanStack Query hooks, useAction
  lib/                     money, dates (Asia/Kuala_Lumpur), errors, validation, env
  locales/                 en + ms dictionaries (type-checked for parity)
  theme/                   tokens (indigo/lavender, light + dark)
supabase/
  migrations/              schema, RLS, RPCs, storage, realtime
  functions/               Edge Functions (RevenueCat webhook, push reminders)
  tests/                   shim + smoke tests used by scripts/verify-db.sh
docs/                      setup, architecture and operations guides
```

## Documentation

- [Supabase setup](docs/SUPABASE_SETUP.md)
- [Database schema & RLS](docs/DATABASE.md)
- [Local development](docs/LOCAL_DEVELOPMENT.md)
- [Build & deployment (EAS)](docs/BUILD_DEPLOY.md)
- [Subscriptions (Famly Plus)](docs/SUBSCRIPTIONS.md)
- [Push notifications](docs/PUSH_NOTIFICATIONS.md)
- [Security & privacy checklist](docs/SECURITY_PRIVACY.md)
- [Known limitations](docs/KNOWN_LIMITATIONS.md)
