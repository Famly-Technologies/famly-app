import { useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';

import { qk } from '@/lib/query';
import { useFamily } from '@/providers/FamilyProvider';
import { updateProfile } from '@/services/profile';
import type { ProfileRow } from '@/types/database';

import { isTipVisible, withDismissed, type TipId } from './tips';

/**
 * Tip visibility with optimistic updates. Writes are best-effort: if saving
 * fails the tip stays hidden for this session and the cached profile is
 * refreshed from the server.
 */
export function useTips() {
  const { profile, userId } = useFamily();
  const client = useQueryClient();

  const save = useCallback(
    async (patch: Pick<Partial<ProfileRow>, 'dismissed_tips' | 'tips_disabled'>) => {
      if (!userId) return;
      const key = qk.profile(userId);
      client.setQueryData<ProfileRow | null>(key, (old) => (old ? { ...old, ...patch } : old));
      try {
        const updated = await updateProfile(userId, patch);
        client.setQueryData(key, updated);
      } catch {
        // Keep the optimistic state locally; the next refetch reconciles it.
      }
    },
    [client, userId],
  );

  return {
    isVisible: (id: TipId) => isTipVisible(profile, id),
    dismiss: (id: TipId) => save({ dismissed_tips: withDismissed(profile?.dismissed_tips, id) }),
    disableAll: () => save({ tips_disabled: true }),
    resetAll: () => save({ dismissed_tips: [], tips_disabled: false }),
  };
}
