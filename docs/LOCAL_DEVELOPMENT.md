# Local development

## Prerequisites

- Node.js 20+ and npm
- A Supabase project (cloud or `npx supabase start` with Docker), see [SUPABASE_SETUP.md](SUPABASE_SETUP.md)
- Expo Go or a development build on a device/simulator
- Docker (optional) for `scripts/verify-db.sh`

## First run

```bash
npm install
cp .env.example .env       # set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY
npx expo start
```

Press `i` / `a` for a simulator or scan the QR code with Expo Go.

### Using a local Supabase stack

```bash
npx supabase init          # once, if supabase/config.toml does not exist yet
npx supabase start         # prints a local API URL and anon key
npx supabase db reset      # applies supabase/migrations
```

Put the printed URL and anon key into `.env`. On a physical device, replace
`127.0.0.1` with your computer's LAN IP. Local email confirmations are visible in
the Inbucket/Mailpit UI that `supabase start` prints.

## Everyday commands

```bash
npm run typecheck          # strict TypeScript
npm run lint               # ESLint + React Compiler rules
npm test                   # Jest unit tests
npm run doctor             # expo-doctor
bash scripts/verify-db.sh  # migrations + SQL smoke tests in Docker (PG_IMAGE=postgres:17 by default)
```

On Windows Git Bash, use `MSYS_NO_PATHCONV=1 bash scripts/verify-db.sh` to stop
path mangling in `docker exec`.

## Testing flows end to end

1. Sign up with two email addresses (two simulators, or sign out and in again).
2. User A creates a family and shares an invitation code (Family → Invite).
3. User B joins with the code. Realtime updates appear on both devices.
4. Add an expense split equally, record a partial payment, then settle up from Balances.
5. Add a monthly bill due on the 31st and mark it paid. The next due date clamps to the month end.
6. For Famly Plus testing, enable mock billing on a **development** project only (see SUPABASE_SETUP §7).

## Notifications in development

Local reminders work in Expo Go on a physical device after you grant permission.
Remote push tokens need a development build plus an EAS project id. See
[PUSH_NOTIFICATIONS.md](PUSH_NOTIFICATIONS.md).

## Conventions

- Routes live only in `src/app`. Logic goes in `features/` (pure and unit-tested) or `services/` (Supabase).
- Money: always integer sen (`lib/money.ts`). Never `parseFloat` user input.
- Dates: use `lib/dates.ts` (Asia/Kuala_Lumpur, fixed UTC+8, no DST).
- Every user-facing string goes in `src/locales/en.ts` **and** `ms.ts`. TypeScript fails if the Malay dictionary is missing a key.
- No `any`. Prefer domain types from `src/types/database.ts`.
- Never log amounts, names, tokens or emails.
