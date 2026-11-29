import type { Session } from '@supabase/supabase-js';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { supabase } from '../data/supabase/client';
import { saveQueue } from '../store/boardStore';

interface AuthValue {
  status: 'loading' | 'signedOut' | 'signedIn';
  email: string | null;
  /** True when Supabase is not configured and data stays in this browser. */
  local: boolean;
}

const AuthContext = createContext<AuthValue>({ status: 'loading', email: null, local: false });
export const useAuth = () => useContext(AuthContext);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(supabase !== null);

  useEffect(() => {
    if (!supabase) return;
    let alive = true;
    void supabase.auth.getSession().then(({ data }) => {
      if (!alive) return;
      setSession(data.session);
      setLoading(false);
    });
    const { data } = supabase.auth.onAuthStateChange((_event, s) => setSession(s));
    return () => {
      alive = false;
      data.subscription.unsubscribe();
    };
  }, []);

  const value: AuthValue = !supabase
    ? { status: 'signedIn', email: null, local: true }
    : loading
      ? { status: 'loading', email: null, local: false }
      : session
        ? { status: 'signedIn', email: session.user.email ?? null, local: false }
        : { status: 'signedOut', email: null, local: false };

  // Changes left unsent by an earlier session are sent as soon as we are signed in.
  const signedIn = value.status === 'signedIn';
  useEffect(() => {
    if (signedIn) void saveQueue.restore();
  }, [signedIn]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export async function signIn(email: string, password: string): Promise<string | null> {
  if (!supabase) return null;
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  return error ? error.message : null;
}

export async function signOut(): Promise<void> {
  await supabase?.auth.signOut();
}
