/**
 * Local reminders. Every time data or settings change, the next two weeks are computed from the
 * schedule rules and handed to the OS as exact date triggers (calendar triggers are iOS-only, and
 * iOS keeps at most 64 pending notifications, so we schedule the next 60 at most).
 */
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { openAlerts, forecastsByProduct } from '@/features/alerts/repo';
import { reminderDates } from '@/features/car/deadlines';
import { queryDeadlines } from '@/features/car/repo';
import { reminderText } from '@/features/car/status';
import type { AlertToSend } from '@/features/alerts/repo';
import { NAG_HORIZON_MS, dueWhen, nagTimes, reminderOffsets } from '@/features/chores/reminders';
import { querySchedule, weekendPrep } from '@/features/chores/repo';
import {
  missingSupplies,
  missingText,
  supplyStatus,
  type SupplyStatus,
} from '@/features/chores/supplies';
import { afterWork, atLocal, addDays, hhmm, localDate, localTime } from '@/features/chores/rules';
import { readPrefs, readScheduleContext } from '@/features/household/context';
import { featureOn } from '@/features/modules/useFeatures';
import { currentUserId } from '@/lib/user';

import { afterQuietHours } from './quiet';
import {
  CATEGORIES,
  CHANNELS,
  permissionStatus,
  setupNotifications,
  type ChannelId,
} from './setup';

const HORIZON_DAYS = 14;
const MAX_PENDING = 60;
const CAR_REMINDER_TIME = '09:00';

export type PlannedNotification = {
  identifier: string;
  at: Date;
  channel: ChannelId;
  category?: string;
  title: string;
  body: string;
  data: Record<string, string | string[] | null>;
};

function windowText(at: Date, minutes: number, tz: string): string {
  const end = new Date(at.getTime() + minutes * 60_000);
  return `${localTime(at, tz)}–${localTime(end, tz)}`;
}

/** What would be scheduled now. Pure apart from reading local data; used by Settings to preview. */
export function planNotifications(now = new Date()): PlannedNotification[] {
  const userId = currentUserId();
  const prefs = readPrefs(userId);
  const ctx = readScheduleContext(userId);
  const tz = ctx.timeZone;
  const planned: PlannedNotification[] = [];
  const until = new Date(now.getTime() + HORIZON_DAYS * 86_400_000);
  const schedule = querySchedule(now, until);
  const prep = weekendPrep(now);
  // What each task is missing from the inventory (the same for all its occurrences).
  const missingByChore = new Map<string, SupplyStatus[]>();
  const missingFor = (occ: (typeof schedule)[number]) => {
    if (occ.supplies.length === 0) return [];
    let missing = missingByChore.get(occ.choreId);
    if (!missing) {
      missing = missingSupplies(supplyStatus(occ.supplies));
      missingByChore.set(occ.choreId, missing);
    }
    return missing;
  };

  for (const occ of schedule) {
    if (occ.status === 'done' || occ.status === 'skipped') continue;
    const at =
      occ.status === 'snoozed' && occ.record?.snoozed_until
        ? new Date(occ.record.snoozed_until)
        : occ.dueAt;
    const base = { choreId: occ.choreId, dueAt: occ.dueAt.toISOString() };
    if (occ.kind === 'collection') {
      if (!prefs.collection_reminder_enabled || !occ.collection) continue;
      const names = occ.collection.names.join(', ');
      planned.push({
        identifier: `collection:${occ.collection.phase}:${occ.date}`,
        at,
        channel: 'collections',
        category: CATEGORIES.collection,
        title:
          occ.collection.phase === 'evening'
            ? `Bins out tonight: ${names}`
            : `Collection today: ${names}`,
        body:
          occ.collection.phase === 'evening'
            ? `Collection tomorrow (${addDays(occ.date, 1)}). Mark the bins as out when done.`
            : 'Not marked as out yet. This is the only morning reminder.',
        data: {
          kind: 'collection',
          ...base,
          collectionIds: occ.collection.collectionIds,
          path: '/tasks',
        },
      });
      continue;
    }
    if (!prefs.chores_enabled) continue;
    let body = `${windowText(occ.dueAt, occ.windowMinutes, tz)}. ${occ.reason}.`;
    if (occ.kind === 'weekend_prep_preview') {
      if (prep.items.length === 0) continue;
      body = `This weekend: ${prep.items.slice(0, 6).join('; ')}${prep.items.length > 6 ? '…' : ''}`;
    }
    if (occ.kind === 'weekend_prep_followup') {
      // Only unfinished items; nothing to send if the checklist is done.
      if (prep.unfinished.length === 0 || occ.date < addDays(prep.saturday, -2)) continue;
      body = `Still open: ${prep.unfinished.slice(0, 6).join('; ')}${prep.unfinished.length > 6 ? '…' : ''}`;
    }
    const special = occ.kind.startsWith('weekend_prep');
    if (occ.checklist.length > 0 && !special) body = `${body} ${occ.checklist.join(', ')}.`;
    const missing = special ? [] : missingFor(occ);
    if (missing.length > 0) body = `${body} Missing: ${missingText(missing)}.`;
    const id = `chore:${occ.choreId}:${occ.dueAt.toISOString()}`;
    const chore = {
      channel: 'chores' as const,
      category: CATEGORIES.chore,
      data: { kind: 'chore', ...base, path: '/today' },
    };
    if (special || occ.status === 'snoozed') {
      planned.push({ ...chore, identifier: id, at, title: occ.title, body });
    } else {
      // The task's own reminders: at the due time and/or set times before it.
      const offsets = reminderOffsets(occ.reminders);
      const dueTime = localTime(occ.dueAt, tz);
      for (const offset of offsets) {
        const when = new Date(occ.dueAt.getTime() - offset * 60_000);
        if (offset === 0) {
          planned.push({ ...chore, identifier: id, at: when, title: occ.title, body });
          continue;
        }
        const due = dueWhen(occ.dueAt, when, occ.date, localDate(when, tz), dueTime);
        planned.push({
          ...chore,
          identifier: `${id}:-${offset}`,
          at: when,
          title: `${occ.title} ${due}`,
          body: `${occ.reason}.${occ.checklist.length > 0 ? ` ${occ.checklist.join(', ')}.` : ''}${
            missing.length > 0
              ? ` Missing: ${missingText(missing)}. Add it to your list from the task.`
              : ''
          }`,
        });
      }
      // Missing items and no reminder half a day ahead: a heads-up a day before, to buy them.
      if (missing.length > 0 && !offsets.some((o) => o >= 720)) {
        const when = new Date(occ.dueAt.getTime() - 86_400_000);
        planned.push({
          ...chore,
          identifier: `${id}:supplies`,
          at: when,
          title: `Missing for ${occ.title}`,
          body: `Due ${dueWhen(occ.dueAt, when, occ.date, localDate(when, tz), dueTime)}. Missing: ${missingText(missing)}. Add it to your list from the task.`,
          data: { ...chore.data, path: '/tasks' },
        });
      }
    }
    // Remind until done: repeats after the due time (or the snooze), soon occurrences only.
    if (!special && occ.nagMinutes && occ.dueAt.getTime() - now.getTime() < NAG_HORIZON_MS) {
      nagTimes(at, occ.nagMinutes).forEach((when, i) => {
        planned.push({
          ...chore,
          identifier: `${id}:nag${i + 1}`,
          at: when,
          title: `Still to do: ${occ.title}`,
          body,
        });
      });
    }
  }

  // Car dates: at 9:00 on each reminder day (moved like the others by work and quiet hours).
  if (featureOn('car')) {
    const today = localDate(now, tz);
    const last = addDays(today, HORIZON_DAYS);
    for (const deadline of queryDeadlines()) {
      for (const on of reminderDates(deadline, today)) {
        if (on > last) break;
        const text = reminderText(deadline, on);
        planned.push({
          identifier: `car:${deadline.id}:${on}`,
          at: atLocal(on, CAR_REMINDER_TIME, tz),
          channel: 'car',
          title: text.title,
          body: text.body,
          data: {
            kind: 'car',
            deadlineId: deadline.id,
            path: deadline.car_id ? `/car/${deadline.car_id}` : '/car',
          },
        });
      }
    }
  }

  // One digest a day, only when there is something to report.
  if (prefs.forecast_enabled) {
    const alerts = openAlerts();
    const soon = forecastsByProduct(now).filter(
      (f) => f.forecast.kind === 'estimate' && f.forecast.daysLeft <= 7 && f.unopened + f.open > 0,
    );
    if (alerts.length > 0 || soon.length > 0) {
      for (let d = 0; d < 7; d += 1) {
        const date = addDays(localDate(now, tz), d);
        const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
        const time = weekday === 0 || weekday === 6 ? prefs.weekend_digest_time : prefs.digest_time;
        const at = atLocal(date, hhmm(time), tz);
        if (at <= now) continue;
        const parts = soon
          .slice(0, 4)
          .map(
            (f) =>
              `${f.product.name} ~${Math.floor(f.forecast.kind === 'estimate' ? f.forecast.daysLeft : 0)} d`,
          );
        planned.push({
          identifier: `digest:${date}`,
          at,
          channel: 'digest',
          title: `Stock: ${alerts.length} open ${alerts.length === 1 ? 'alert' : 'alerts'}`,
          body:
            parts.length > 0
              ? `Estimates (from your recorded use): ${parts.join(', ')}.`
              : 'Open the app to see what is low.',
          data: { kind: 'digest', path: '/home' },
        });
      }
    }
  }

  // Nothing is sent during work (it waits until you are home), nor in quiet hours.
  return planned
    .map((p) => {
      const home = afterWork(p.at, ctx)?.at ?? p.at;
      return {
        ...p,
        at: afterQuietHours(home, prefs.quiet_hours_start, prefs.quiet_hours_end, tz),
      };
    })
    .filter((p) => p.at > now)
    .sort((a, b) => a.at.getTime() - b.at.getTime())
    .slice(0, MAX_PENDING);
}

let lastSignature = '';

/** The next reschedule writes every reminder again (e.g. after exact alarms were allowed). */
export function forgetSchedule(): void {
  lastSignature = '';
}

/**
 * Cancels the planned reminders. Stock alerts held back until quiet hours end are scheduled
 * separately (presentStockAlerts) and must survive a reschedule.
 */
export async function cancelPlannedReminders(): Promise<void> {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  for (const n of scheduled) {
    if (!n.identifier.startsWith('stock:')) {
      await Notifications.cancelScheduledNotificationAsync(n.identifier);
    }
  }
}

export async function rescheduleLocal(now = new Date()): Promise<number> {
  if (Platform.OS === 'web') return 0;
  await setupNotifications();
  const prefs = readPrefs(currentUserId());
  if ((await permissionStatus()) !== 'granted' || prefs.delivery === 'push') {
    if (lastSignature !== 'none') await Notifications.cancelAllScheduledNotificationsAsync();
    lastSignature = 'none';
    return 0;
  }
  const plan = planNotifications(now);
  const signature = plan.map((p) => `${p.identifier}@${p.at.getTime()}:${p.body}`).join('|');
  if (signature === lastSignature) return plan.length;
  lastSignature = signature;
  await cancelPlannedReminders();
  for (const p of plan) {
    await Notifications.scheduleNotificationAsync({
      identifier: p.identifier,
      content: {
        title: p.title,
        body: p.body,
        data: p.data,
        categoryIdentifier: p.category,
        sound: false,
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: p.at,
        channelId: CHANNELS[p.channel].id,
      },
    });
  }
  return plan.length;
}

/** Stock alerts are sent as they happen (or when quiet hours end). */
export async function presentStockAlerts(alerts: AlertToSend[]): Promise<void> {
  if (Platform.OS === 'web' || alerts.length === 0) return;
  if ((await permissionStatus()) !== 'granted') return;
  const userId = currentUserId();
  const prefs = readPrefs(userId);
  const ctx = readScheduleContext(userId);
  const tz = ctx.timeZone;
  const now = new Date();
  for (const alert of alerts) {
    const home = afterWork(now, ctx)?.at ?? now;
    const at = afterQuietHours(home, prefs.quiet_hours_start, prefs.quiet_hours_end, tz);
    await Notifications.scheduleNotificationAsync({
      identifier: `stock:${alert.productId}:${alert.kind}`,
      content: {
        title: alert.title,
        body: alert.body,
        data: { kind: 'stock', productId: alert.productId, path: '/home' },
        categoryIdentifier: CATEGORIES.stock,
      },
      trigger:
        at > now
          ? {
              type: Notifications.SchedulableTriggerInputTypes.DATE,
              date: at,
              channelId: CHANNELS.stock.id,
            }
          : { channelId: CHANNELS.stock.id },
    });
  }
}

/** One extra reminder 15 minutes from now, same content (notification "Snooze"). */
export async function snoozeNotification(
  content: Notifications.NotificationContent,
  minutes = 15,
): Promise<void> {
  await Notifications.scheduleNotificationAsync({
    content: {
      title: content.title,
      body: content.body,
      data: content.data,
      categoryIdentifier: content.categoryIdentifier ?? undefined,
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DATE,
      date: new Date(Date.now() + minutes * 60_000),
      channelId: content.data?.kind === 'collection' ? CHANNELS.collections.id : CHANNELS.chores.id,
    },
  });
}
