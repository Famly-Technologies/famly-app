import { Redirect, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';

import { LoadingState } from '@/components/ui';
import { clearPendingInvite, takePendingInvite } from '@/features/family/pendingInvite';
import { useAuth } from '@/providers/AuthProvider';
import { useFamily } from '@/providers/FamilyProvider';

/** Entry gate: sends the user to the right place for their auth/setup state. */
export default function Index() {
  const { session, recovering } = useAuth();
  const { profile, family } = useFamily();
  const { token_hash, type, code } = useLocalSearchParams<{ token_hash?: string; type?: string; code?: string }>();

  // An auth email link that fell back to the Site URL root (redirect URL not
  // allowed) still carries its token: hand it to the callback screen.
  if (typeof token_hash === 'string' && typeof type === 'string') {
    return <Redirect href={{ pathname: '/auth-callback', params: { token_hash, type } }} />;
  }
  if (typeof code === 'string') {
    return <Redirect href={{ pathname: '/auth-callback', params: { code } }} />;
  }

  if (!session) return <Redirect href="/welcome" />;
  if (recovering) return <Redirect href="/reset-password" />;
  if (!profile?.onboarded_at) return <Redirect href="/profile-setup" />;
  if (!family) return <Redirect href="/family-setup" />;
  return <EnterApp />;
}

/** Someone who already has a family and opened an invitation link goes to the join screen, once. */
function EnterApp() {
  const [invite, setInvite] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    let active = true;
    void takePendingInvite().then(async (code) => {
      if (code) await clearPendingInvite();
      if (active) setInvite(code);
    });
    return () => {
      active = false;
    };
  }, []);
  if (invite === undefined) return <LoadingState />;
  if (invite) return <Redirect href={{ pathname: '/family/join', params: { code: invite } }} />;
  return <Redirect href="/home" />;
}
