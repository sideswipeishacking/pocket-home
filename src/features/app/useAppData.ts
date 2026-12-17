/**
 * Starts the local-first data layer for the signed-in household: binds the local database to the
 * account, starts sync and the refresh loop, and routes notification taps.
 */
import * as Notifications from 'expo-notifications';
import { router, type Href } from 'expo-router';
import { useEffect, useSyncExternalStore } from 'react';
import { Platform } from 'react-native';

import { getSqlite, prepareDatabase } from '@/db/client';
import { bindLocalDataTo, startSync, writeMeta } from '@/db/sync';
import { useAuthStore } from '@/features/auth/session-store';
import { handleNotificationResponse } from '@/features/notifications/actions';
import { setupNotifications } from '@/features/notifications/setup';
import { startRefreshLoop } from '@/features/refresh';
import { updateWidgets } from '@/widgets/update';

// Which account the local database currently belongs to (an external store, so screens wait
// until the switch has happened before they read anything).
let boundUser: string | null = null;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
const getBoundUser = () => boundUser;

function bind(userId: string | null) {
  if (userId) {
    getSqlite();
    bindLocalDataTo(userId);
    writeMeta('signed_in', '1');
  }
  boundUser = userId;
  listeners.forEach((l) => l());
}

export function useAppData(): { ready: boolean } {
  const userId = useAuthStore((s) => s.session?.user.id ?? null);
  const status = useAuthStore((s) => s.status);
  const bound = useSyncExternalStore(subscribe, getBoundUser, getBoundUser);

  useEffect(() => {
    if (!userId) return;
    let live = true;
    let stopSync = () => {};
    let stopRefresh = () => {};
    void prepareDatabase().then(() => {
      if (!live) return;
      bind(userId);
      stopSync = startSync();
      stopRefresh = startRefreshLoop();
      void setupNotifications();
    });
    return () => {
      live = false;
      stopSync();
      stopRefresh();
      bind(null);
    };
  }, [userId]);

  // Signed out: the local copy stays (for the same account offline) but nothing keeps
  // reminding, and widgets stop showing household data.
  useEffect(() => {
    if (status !== 'signedOut') return;
    void prepareDatabase().then(() => {
      try {
        getSqlite();
        writeMeta('signed_in', '0');
      } catch {
        return;
      }
      if (Platform.OS !== 'web')
        void Notifications.cancelAllScheduledNotificationsAsync().catch(() => undefined);
      void updateWidgets();
    });
  }, [status]);

  useEffect(() => {
    if (!userId || Platform.OS === 'web') return;
    const open = async (response: Notifications.NotificationResponse) => {
      const path = await handleNotificationResponse(response);
      if (path) router.push(path as Href);
    };
    const subscription = Notifications.addNotificationResponseReceivedListener((r) => void open(r));
    // A tap that started the app (or arrived while the JS wasn't running).
    void Notifications.getLastNotificationResponseAsync().then((r) => {
      if (r) {
        void open(r);
        void Notifications.clearLastNotificationResponseAsync();
      }
    });
    return () => subscription.remove();
  }, [userId]);

  return { ready: !!userId && bound === userId };
}
