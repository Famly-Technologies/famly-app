import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Session } from '@supabase/supabase-js';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { isSupabaseConfigured } from '@/lib/env';
import { queryClient } from '@/lib/query';
import { supabase } from '@/lib/supabase';
import { clearPhotos } from '@/services/photos';

interface AuthContextValue {
  session: Session | null;
  userId: string | null;
  email: string | null;
  initializing: boolean;
  /**
   * True after a password-recovery link until a new password is set (or the
   * user cancels / signs out). Persisted, so a reload cannot skip the step.
   */
  recovering: boolean;
  setRecovering: (v: boolean) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

/**
 * Remembers, across reloads and app restarts, that the signed-in user opened a
 * password-reset link but has not set a new password yet. Stores only the
 * user id, so it never applies to another account on the same device.
 */
const RECOVERY_KEY = 'famly.recoveringUserId';

async function readRecoveryUserId(): Promise<string | null> {
  try {
    return await AsyncStorage.getItem(RECOVERY_KEY);
  } catch {
    return null;
  }
}

function writeRecoveryUserId(userId: string | null) {
  const op = userId ? AsyncStorage.setItem(RECOVERY_KEY, userId) : AsyncStorage.removeItem(RECOVERY_KEY);
  void op.catch(() => undefined);
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [initializing, setInitializing] = useState(isSupabaseConfigured);
  const [recovering, setRecoveringState] = useState(false);

  const setRecovering = useCallback((value: boolean) => {
    setRecoveringState(value);
    if (!value) {
      writeRecoveryUserId(null);
      return;
    }
    void supabase.auth.getSession().then(({ data }) => writeRecoveryUserId(data.session?.user.id ?? null));
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    let mounted = true;
    Promise.all([supabase.auth.getSession(), readRecoveryUserId()])
      .then(([{ data }, recoveringUserId]) => {
        if (!mounted) return;
        setSession(data.session);
        const userId = data.session?.user.id ?? null;
        if (userId && recoveringUserId === userId) setRecoveringState(true);
        else if (recoveringUserId) writeRecoveryUserId(null); // stale: other account or signed out
      })
      .finally(() => {
        if (mounted) setInitializing(false);
      });

    const { data: sub } = supabase.auth.onAuthStateChange((event, next) => {
      setSession(next);
      if (event === 'PASSWORD_RECOVERY') {
        setRecoveringState(true);
        writeRecoveryUserId(next?.user.id ?? null);
      }
      if (event === 'SIGNED_OUT') {
        setRecoveringState(false);
        writeRecoveryUserId(null);
        // Drop every cached query so no data leaks between accounts.
        queryClient.clear();
        void clearPhotos();
      }
    });
    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      userId: session?.user.id ?? null,
      email: session?.user.email ?? null,
      initializing,
      recovering,
      setRecovering,
    }),
    [session, initializing, recovering, setRecovering],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
