import AsyncStorage from '@react-native-async-storage/async-storage';
import { Redirect, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';

import { LoadingState } from '@/components/ui';
import { PENDING_INVITE_KEY } from '@/features/family/pendingInvite';

/**
 * famly://invite/<CODE> — stores the code so it survives sign-up/sign-in, then
 * continues to the normal entry flow; the join screen pre-fills it.
 */
export default function InviteLink() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const [done, setDone] = useState(false);

  useEffect(() => {
    const normalized = (code ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    const save = normalized.length === 10 ? AsyncStorage.setItem(PENDING_INVITE_KEY, normalized) : Promise.resolve();
    save.catch(() => undefined).finally(() => setDone(true));
  }, [code]);

  if (!done) return <LoadingState />;
  return <Redirect href="/" />;
}
