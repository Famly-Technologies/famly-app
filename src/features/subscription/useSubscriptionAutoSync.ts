import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';

import { qk } from '@/lib/query';
import type { SubscriptionProvider } from '@/types/database';

import { canSyncSubscription, syncSubscription } from './provider';

/** Minimum gap between automatic syncs, so quick app switches do not call the server each time. */
const MIN_INTERVAL_MS = 10 * 60 * 1000;

/**
 * Keeps the family's plan current without webhooks: asks the server to re-read
 * RevenueCat when a family is loaded and whenever the app comes back to the
 * foreground (at most every 10 minutes). Failures are silent; the next open retries.
 *
 * Only families whose plan came from RevenueCat are synced: a family that never
 * bought is synced by the purchase / Restore flow itself, so app opens do not
 * call the server (or create RevenueCat customers) for every free family.
 */
export function useSubscriptionAutoSync(familyId: string | null, provider: SubscriptionProvider | null | undefined): void {
  const client = useQueryClient();
  const lastSync = useRef<{ familyId: string; at: number } | null>(null);
  const running = useRef(false);

  useEffect(() => {
    if (!familyId || provider !== 'REVENUECAT' || !canSyncSubscription()) return;

    const sync = async () => {
      const last = lastSync.current;
      if (running.current || (last && last.familyId === familyId && Date.now() - last.at < MIN_INTERVAL_MS)) return;
      running.current = true;
      try {
        await syncSubscription(familyId);
        lastSync.current = { familyId, at: Date.now() };
        await Promise.all([
          client.invalidateQueries({ queryKey: qk.subscription(familyId) }),
          client.invalidateQueries({ queryKey: qk.entitlements(familyId) }),
        ]);
      } catch {
        // Silent: the plan on the server stays as it was and the next open retries.
      } finally {
        running.current = false;
      }
    };

    void sync();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void sync();
    });
    return () => sub.remove();
  }, [client, familyId, provider]);
}
