/** Writes for household settings, notification preferences and work times (school_timetable). */
import { newId, nowIso } from '@/db/ids';
import { commit } from '@/db/mutate';
import type { HouseholdSettings, NotificationPrefs } from '@/db/schema';
import { currentUserId } from '@/lib/user';

import { defaultPrefs, defaultSettings } from './context';

/*
 * Prefs and settings are sent as patches: only the changed columns. The server updates just
 * those (and inserts the row with its defaults if it has none). Writing the whole row would
 * overwrite the server's values with this device's defaults whenever a change is made before
 * the first download, as the time-zone update right after signing in on a new phone did.
 */
export function updatePrefs(values: Partial<Omit<NotificationPrefs, 'user_id'>>): void {
  const userId = currentUserId();
  commit([
    {
      entity: 'notification_prefs',
      op: 'patch',
      key: { user_id: userId },
      values,
      localDefaults: defaultPrefs(userId),
    },
  ]);
}

export function updateSettings(
  values: Partial<Omit<HouseholdSettings, 'user_id' | 'updated_at'>>,
): void {
  const userId = currentUserId();
  commit([
    {
      entity: 'household_settings',
      op: 'patch',
      key: { user_id: userId },
      values: { ...values, updated_at: nowIso() },
      localDefaults: defaultSettings(userId),
    },
  ]);
}

export function setFinishTime(weekday: number, finishTime: string): void {
  commit([
    {
      entity: 'school_timetable',
      op: 'put',
      row: { user_id: currentUserId(), weekday, finish_time: finishTime },
    },
  ]);
}

/** Work hours for a weekday (1 = Monday). Times are "HH:MM:SS". */
export function setWorkHours(weekday: number, startTime: string, finishTime: string): void {
  commit([
    {
      entity: 'school_timetable',
      op: 'put',
      row: { user_id: currentUserId(), weekday, start_time: startTime, finish_time: finishTime },
    },
  ]);
}

/** No work on this weekday. */
export function clearWorkDay(weekday: number): void {
  commit([
    { entity: 'school_timetable', op: 'delete', key: { user_id: currentUserId(), weekday } },
  ]);
}

export function addException(
  startsOn: string,
  endsOn: string,
  kind: 'holiday' | 'override',
  finishTime: string | null,
  note: string | null,
  startTime: string | null = null,
): void {
  commit([
    {
      entity: 'school_exceptions',
      op: 'put',
      row: {
        id: newId(),
        user_id: currentUserId(),
        starts_on: startsOn,
        ends_on: endsOn,
        kind,
        finish_time: finishTime,
        note,
        start_time: startTime,
      },
    },
  ]);
}

export function deleteException(id: string): void {
  commit([{ entity: 'school_exceptions', op: 'delete', key: { id } }]);
}
