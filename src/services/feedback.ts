import Constants from 'expo-constants';
import { Platform } from 'react-native';

import { unwrap } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import type { FeedbackCategory } from '@/types/database';

function platform(): 'ios' | 'android' | 'web' | null {
  return Platform.OS === 'ios' || Platform.OS === 'android' || Platform.OS === 'web' ? Platform.OS : null;
}

/**
 * Sends feedback to the team. The server attaches the user and family from the
 * session; only the app version and platform are added here to help reproduce bugs.
 */
export async function submitFeedback(input: { category: FeedbackCategory; message: string; rating: number | null }): Promise<void> {
  unwrap(
    await supabase.rpc('submit_feedback', {
      p_category: input.category,
      p_message: input.message,
      p_rating: input.rating,
      p_app_version: Constants.expoConfig?.version ?? null,
      p_platform: platform(),
    }),
  );
}
