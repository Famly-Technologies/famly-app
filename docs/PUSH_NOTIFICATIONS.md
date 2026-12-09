# Notifications

Famly uses two channels, each owning different reminders so users never get
the same reminder twice.

| Reminder | Channel | Where |
| --- | --- | --- |
| Bill due soon (N days before, 09:00 KL) | local | `features/notifications/planner.ts` |
| Bill overdue (day after due, 09:00 KL) | local | planner |
| Event reminders (0 min – 1 week before) | local | planner |
| Weekly "you still owe RM x" | remote push | `supabase/functions/send-reminders` |

## Local reminders

- `useNotificationScheduler` (mounted in the signed-in app shell) reads bills,
  events and preferences. It plans reminders with a **pure, tested planner** and
  reschedules them whenever that data changes (including realtime updates from
  other family members).
- Identifiers are deterministic (`famly-bill-<id>-<due>`, `famly-event-<id>-<date>-<min>`),
  so rescheduling replaces rather than duplicates. Stale `famly-*` notifications
  are cancelled when a bill is paid or an event is removed.
- The schedule is capped at 60 (iOS keeps at most 64) with a 45-day horizon.
- Android uses the `reminders` channel, created when permission is requested.
- Tapping a reminder opens the bill or event.
- Preferences: Settings → Notifications (per-type toggles, default bill reminder days).

## Remote push (server)

1. Create an EAS project (`npx eas-cli init`) and set `EXPO_PUBLIC_EAS_PROJECT_ID`
   (or rely on `extra.eas.projectId` in `app.json`).
2. Credentials:
   - Android: upload an FCM V1 service-account key in EAS (`eas credentials`).
   - iOS: let EAS create an APNs key (`eas credentials`).
3. Install a development or store build on a **physical device** and grant
   permission. The app registers the Expo push token via `register_push_token`.
4. Deploy `send-reminders` and set `CRON_SECRET` (and `EXPO_ACCESS_TOKEN` if you
   enable enhanced push security in Expo).
5. Schedule it, e.g. with Supabase Cron + `pg_net`, every Monday 09:00 KL (01:00 UTC):

   ```sql
   select cron.schedule('famly-weekly-settlements', '0 1 * * 1', $$
     select net.http_post(
       url := 'https://<ref>.functions.supabase.co/send-reminders',
       headers := jsonb_build_object('Authorization', 'Bearer ' || '<CRON_SECRET>')
     );
   $$);
   ```
   Store the secret in Supabase Vault rather than inline if possible.

Dedupe: the function inserts into `notification_log` (unique per user, kind,
family and week) **before** sending. A retry or double invocation cannot send twice.

## Not yet implemented

- Expo push receipts: read the receipts and delete `DeviceNotRegistered` tokens.
- Invitation and shopping-update pushes. The preference toggles exist, but no
  server sender has been built yet. They are listed in KNOWN_LIMITATIONS.md.
