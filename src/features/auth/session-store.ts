import type { Session } from '@supabase/supabase-js';
import { create } from 'zustand';

import { supabase } from '@/lib/supabase';

type AuthStatus = 'loading' | 'signedOut' | 'signedIn';

type AuthState = {
  status: AuthStatus;
  session: Session | null;
  /**
   * Recovery email typed during sign-up. The signed-in area picks it up and opens the
   * confirm-code screen, because the sign-up screen unmounts as soon as the session arrives.
   */
  pendingRecoveryEmail: string | null;
};

export const useAuthStore = create<AuthState>(() => ({
  status: 'loading',
  session: null,
  pendingRecoveryEmail: null,
}));

/**
 * The recovery email typed at sign-up, handed to the confirm screen in memory: never in a route
 * param, which would put the address into URLs and web history.
 */
export function setPendingRecoveryEmail(email: string | null): void {
  useAuthStore.setState({ pendingRecoveryEmail: email });
}

function apply(session: Session | null) {
  useAuthStore.setState({ status: session ? 'signedIn' : 'signedOut', session });
}

let started = false;

/**
 * Follow Supabase's session. A stored session counts as signed in even when its access token has
 * expired and the device is offline: supabase-js keeps it and refreshes when the network returns,
 * and the app's local data stays usable meanwhile (offline-first).
 */
export function startAuthListener(): void {
  if (started) return;
  started = true;
  if (!supabase) {
    apply(null);
    return;
  }
  supabase.auth.onAuthStateChange((_event, session) => apply(session));
  supabase.auth
    .getSession()
    .then(({ data }) => apply(data.session))
    .catch(() => apply(null));
}

export function useSession(): Session | null {
  return useAuthStore((state) => state.session);
}

export function useUsername(): string | null {
  const session = useSession();
  const value: unknown = session?.user.user_metadata?.username;
  return typeof value === 'string' ? value : null;
}
