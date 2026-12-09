import { useQueryClient } from '@tanstack/react-query';
import { useEffect, type ReactNode } from 'react';

import { qk } from '@/lib/query';
import { supabase } from '@/lib/supabase';

import { useFamily } from './FamilyProvider';

/**
 * Subscribes to Postgres changes for the current family and invalidates the
 * affected TanStack Query caches. Realtime respects RLS, so only rows the user
 * can read are delivered. Payloads are never logged.
 */
const TABLE_SCOPES: Record<string, string[]> = {
  expenses: ['expenses'],
  expense_participants: ['expenses'],
  expense_settlements: ['expenses'],
  wallet_transactions: ['wallet'],
  savings_goals: ['goals'],
  savings_goal_entries: ['goals'],
  bills: ['bills'],
  bill_payments: ['bills'],
  shopping_lists: ['shopping'],
  shopping_items: ['shopping'],
  calendar_events: ['events'],
  family_members: ['members'],
  family_activity_logs: ['activity'],
};

export function RealtimeProvider({ children }: { children: ReactNode }) {
  const { family, userId } = useFamily();
  const client = useQueryClient();
  const familyId = family?.id;

  useEffect(() => {
    if (!familyId) return;
    const pending = new Set<string>();
    let timer: ReturnType<typeof setTimeout> | null = null;

    const flush = () => {
      timer = null;
      for (const scope of pending) {
        void client.invalidateQueries({ queryKey: [familyId, scope] });
        if (scope === 'members' && userId) {
          void client.invalidateQueries({ queryKey: qk.membership(userId) });
        }
        if (scope === 'expenses') void client.invalidateQueries({ queryKey: [familyId, 'wallet'] });
      }
      pending.clear();
    };

    const channel = supabase.channel(`family:${familyId}`);
    for (const table of Object.keys(TABLE_SCOPES)) {
      channel.on('postgres_changes', { event: '*', schema: 'public', table, filter: `family_id=eq.${familyId}` }, () => {
        for (const scope of TABLE_SCOPES[table]) pending.add(scope);
        if (!timer) timer = setTimeout(flush, 400);
      });
    }
    channel.subscribe();

    return () => {
      if (timer) clearTimeout(timer);
      void supabase.removeChannel(channel);
    };
  }, [client, familyId, userId]);

  return <>{children}</>;
}
