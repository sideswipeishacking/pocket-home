/** Writes for household settings, notification preferences and the school timetable. */
import { newId, nowIso } from '@/db/ids';
import { commit } from '@/db/mutate';
import type { HouseholdSettings, NotificationPrefs } from '@/db/schema';
import { currentUserId } from '@/lib/user';

import { readPrefs, readSettings } from './context';

/** Prefs are written whole, so the server can insert them if it has no row yet. */
export function updatePrefs(values: Partial<Omit<NotificationPrefs, 'user_id'>>): void {
  const userId = currentUserId();
  commit([
    {
      entity: 'notification_prefs',
      op: 'put',
      row: { ...readPrefs(userId), ...values, user_id: userId },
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
      op: 'put',
      row: { ...readSettings(userId), ...values, user_id: userId, updated_at: nowIso() },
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

export function addException(
  startsOn: string,
  endsOn: string,
  kind: 'holiday' | 'override',
  finishTime: string | null,
  note: string | null,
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
      },
    },
  ]);
}

export function deleteException(id: string): void {
  commit([{ entity: 'school_exceptions', op: 'delete', key: { id } }]);
}
