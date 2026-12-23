/**
 * After data changes (a local edit, a pull from the server, the app coming back, the time zone
 * changing) re-derive what depends on it: stock alerts, local reminders, push occurrences,
 * widgets and pending photo uploads. Debounced, single-flight, never throws.
 */
import { AppState } from 'react-native';

import { onCommit } from '@/db/mutate';
import { onSynced, readMeta, writeMeta } from '@/db/sync';
import { evaluateAlerts } from '@/features/alerts/repo';
import { uploadPendingCarPhotos } from '@/features/car/photos';
import { refreshCarDeadlines } from '@/features/car/repo';
import { materialiseForPush } from '@/features/chores/repo';
import { readPrefs, readSettings } from '@/features/household/context';
import { updateSettings } from '@/features/household/repo';
import { registerPushToken } from '@/features/notifications/push';
import { presentStockAlerts, rescheduleLocal } from '@/features/notifications/schedule';
import { queryProducts } from '@/features/inventory/repo';
import { uploadPendingLabels, uploadPendingPhotos } from '@/features/receipts/images';
import { deviceTimeZone } from '@/lib/timezone';
import { currentUserId } from '@/lib/user';
import { updateWidgets } from '@/widgets/update';

let timer: ReturnType<typeof setTimeout> | null = null;
let running: Promise<void> | null = null;
let again = false;

export function scheduleRefresh(delay = 700): void {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    void refreshNow();
  }, delay);
}

async function step(name: string, work: () => unknown | Promise<unknown>): Promise<void> {
  try {
    await work();
  } catch (error) {
    if (__DEV__) console.warn(`refresh: ${name} failed`, error);
  }
}

export function refreshNow(): Promise<void> {
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    do {
      again = false;
      await step('time zone', () => {
        // The server needs it for push delivery (quiet hours, digest, collection mornings).
        const tz = deviceTimeZone();
        if (readSettings(currentUserId()).time_zone !== tz) updateSettings({ time_zone: tz });
      });
      await step('alerts', async () => presentStockAlerts(evaluateAlerts()));
      await step('car deadlines', () => refreshCarDeadlines());
      await step('push occurrences', () => materialiseForPush());
      await step('reminders', () => rescheduleLocal());
      await step('widgets', () => updateWidgets());
      await step('push token', async () => {
        if (readPrefs(currentUserId()).delivery === 'push') await registerPushToken();
      });
      await step('photos', async () => {
        await uploadPendingPhotos();
        await uploadPendingCarPhotos();
        await uploadPendingLabels(
          queryProducts()
            .flatMap((p) => [p.label_image_path, p.front_image_path, p.back_image_path])
            // Open Food Facts pictures are links, not files of ours.
            .filter((p): p is string => !!p && !/^https?:/.test(p)),
        );
      });
    } while (again);
  })().finally(() => {
    running = null;
  });
  return running;
}

let started = false;

export function startRefreshLoop(): () => void {
  if (started) return () => undefined;
  started = true;
  const offCommit = onCommit((source) => {
    if (source === 'user') scheduleRefresh();
  });
  const offSync = onSynced(() => scheduleRefresh(200));
  const appState = AppState.addEventListener('change', (state) => {
    if (state !== 'active') return;
    const tz = deviceTimeZone();
    if (readMeta('time_zone') !== tz) writeMeta('time_zone', tz);
    scheduleRefresh(300);
  });
  // Reminders and "today" roll over at midnight and as tasks pass.
  const tick = setInterval(() => scheduleRefresh(0), 15 * 60_000);
  writeMeta('time_zone', deviceTimeZone());
  scheduleRefresh(0);
  return () => {
    started = false;
    offCommit();
    offSync();
    appState.remove();
    clearInterval(tick);
  };
}
