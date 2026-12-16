import { readMeta } from '@/db/sync';
import { useAuthStore } from '@/features/auth/session-store';

/**
 * The signed-in user's id. Background work (widgets, notification actions) runs without a
 * session in memory, so it falls back to the owner recorded with the local data.
 */
export function currentUserId(): string {
  const session = useAuthStore.getState().session;
  if (session) return session.user.id;
  const owner = readMeta('user_id');
  if (owner) return owner;
  throw new Error('No signed-in user');
}
