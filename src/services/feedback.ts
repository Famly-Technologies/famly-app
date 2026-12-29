import Constants from 'expo-constants';
import { Platform } from 'react-native';

import { unwrap } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import type { FeedbackCategory } from '@/types/database';

function platform(): 'ios' | 'android' | 'web' | null {
  return Platform.OS === 'ios' || Platform.OS === 'android' || Platform.OS === 'web' ? Platform.OS : null;
}

/**
 * Sends feedback to the team. The server takes the user from the session and
 * keeps the family only if they belong to it; the app version and platform help
 * reproduce bugs.
 */
export async function submitFeedback(input: { familyId: string; category: FeedbackCategory; message: string; rating: number | null }): Promise<void> {
  unwrap(
    await supabase.rpc('submit_feedback', {
      p_category: input.category,
      p_message: input.message,
      p_rating: input.rating,
      p_app_version: Constants.expoConfig?.version ?? null,
      p_platform: platform(),
      p_family_id: input.familyId,
    }),
  );
}
