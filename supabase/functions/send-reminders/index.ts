// Supabase Edge Function (Deno): weekly split-bill reminders via Expo Push.
//
// Bill and event reminders are scheduled as LOCAL notifications on each device
// (src/features/notifications), so this function only sends what a device
// cannot compute on its own: "you still owe RM x" settlement reminders. That
// split avoids duplicate reminders between local and remote channels.
//
// Dedupe: one row per (user, kind, family, week) in public.notification_log is
// inserted BEFORE sending; a conflict means it was already sent.
//
// Invoke on a schedule (e.g. Supabase Cron, Mondays 09:00 Asia/Kuala_Lumpur)
// with header  Authorization: Bearer <CRON_SECRET>.
//
// Secrets: CRON_SECRET (required), EXPO_ACCESS_TOKEN (optional, if push
// security is enabled in your Expo account). SUPABASE_URL and
// SUPABASE_SERVICE_ROLE_KEY are provided by Supabase.

import { createClient } from 'jsr:@supabase/supabase-js@2';

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';

const COPY = {
  en: { title: 'You have unsettled split bills', body: (family: string, amount: string) => `${family}: you owe ${amount} in total.` },
  ms: { title: 'Anda ada bil kongsi yang belum selesai', body: (family: string, amount: string) => `${family}: jumlah hutang anda ${amount}.` },
} as const;

function formatSen(sen: number): string {
  return `RM${(sen / 100).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** Monday (KL time) of the current week, YYYY-MM-DD. */
function weekStartKL(now = new Date()): string {
  const kl = new Date(now.getTime() + 8 * 3600_000);
  const dow = (kl.getUTCDay() + 6) % 7;
  kl.setUTCDate(kl.getUTCDate() - dow);
  return kl.toISOString().slice(0, 10);
}

Deno.serve(async (req) => {
  const secret = Deno.env.get('CRON_SECRET') ?? '';
  if (!secret || req.headers.get('Authorization') !== `Bearer ${secret}`) {
    return new Response('unauthorized', { status: 401 });
  }

  const supabase = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', {
    auth: { persistSession: false },
  });

  const { data: balances, error } = await supabase.from('member_balances').select('family_id, debtor_id, outstanding_sen');
  if (error) return new Response('db_error', { status: 500 });

  const owed = new Map<string, { familyId: string; sen: number }>();
  for (const row of balances ?? []) {
    const key = `${row.debtor_id}|${row.family_id}`;
    const cur = owed.get(key) ?? { familyId: row.family_id as string, sen: 0 };
    cur.sen += Number(row.outstanding_sen);
    owed.set(key, cur);
  }

  const refDate = weekStartKL();
  const messages: Record<string, unknown>[] = [];

  for (const [key, { familyId, sen }] of owed) {
    if (sen <= 0) continue;
    const userId = key.split('|')[0];

    const { data: prefs } = await supabase.from('notification_preferences').select('settlements').eq('user_id', userId).maybeSingle();
    if (prefs && prefs.settlements === false) continue;

    // Claim the (user, kind, family, week) slot first; a conflict means already sent.
    const { error: logError } = await supabase
      .from('notification_log')
      .insert({ user_id: userId, kind: 'settlement_weekly', entity_id: familyId, ref_date: refDate });
    if (logError) continue;

    const [{ data: tokens }, { data: profile }, { data: family }] = await Promise.all([
      supabase.from('push_tokens').select('token').eq('user_id', userId),
      supabase.from('profiles').select('preferred_language').eq('id', userId).maybeSingle(),
      supabase.from('families').select('name').eq('id', familyId).maybeSingle(),
    ]);
    const copy = profile?.preferred_language === 'ms' ? COPY.ms : COPY.en;
    for (const t of tokens ?? []) {
      messages.push({ to: t.token, title: copy.title, body: copy.body(family?.name ?? 'Famly', formatSen(sen)), data: { url: '/expenses/balances', familyId }, sound: 'default' });
    }
  }

  const headers: Record<string, string> = { 'Content-Type': 'application/json', Accept: 'application/json' };
  const expoToken = Deno.env.get('EXPO_ACCESS_TOKEN');
  if (expoToken) headers.Authorization = `Bearer ${expoToken}`;

  let sent = 0;
  for (let i = 0; i < messages.length; i += 100) {
    const chunk = messages.slice(i, i + 100);
    const res = await fetch(EXPO_PUSH_URL, { method: 'POST', headers, body: JSON.stringify(chunk) });
    if (res.ok) sent += chunk.length;
    else console.error('expo push failed', res.status);
  }

  // Counts only: never log tokens, names or amounts.
  return new Response(JSON.stringify({ queued: messages.length, sent }), { headers: { 'Content-Type': 'application/json' } });
});
