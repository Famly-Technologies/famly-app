import { Redirect } from 'expo-router';

import { useAuth } from '@/providers/AuthProvider';
import { useFamily } from '@/providers/FamilyProvider';

/** Entry gate: sends the user to the right place for their auth/setup state. */
export default function Index() {
  const { session, recovering } = useAuth();
  const { profile, family } = useFamily();

  if (!session) return <Redirect href="/welcome" />;
  if (recovering) return <Redirect href="/reset-password" />;
  if (!profile?.onboarded_at) return <Redirect href="/profile-setup" />;
  if (!family) return <Redirect href="/family-setup" />;
  return <Redirect href="/home" />;
}
