/** Household settings and the schedule context the chore engine needs, read from the local DB. */
import { asc, eq, isNull } from 'drizzle-orm';

import { getDb } from '@/db/client';
import {
  chores,
  householdSettings,
  notificationPrefs,
  schoolExceptions,
  schoolTimetable,
  wasteCollections,
  wasteTypes,
  type HouseholdSettings,
  type NotificationPrefs,
} from '@/db/schema';
import type { ChoreLike, ScheduleContext } from '@/features/chores/rules';
import { deviceTimeZone } from '@/lib/timezone';

export const defaultPrefs = (userId: string): NotificationPrefs => ({
  user_id: userId,
  quiet_hours_start: '21:30:00',
  quiet_hours_end: '06:00:00',
  digest_time: '15:00:00',
  weekend_digest_time: '09:00:00',
  forecast_enabled: true,
  below_minimum_enabled: true,
  collection_reminder_enabled: true,
  important_enabled: true,
  wake_time_weekday: '06:00:00',
  wake_time_weekend: '08:00:00',
  delivery: 'local',
  chores_enabled: false,
});

export const defaultSettings = (userId: string): HouseholdSettings => ({
  user_id: userId,
  travel_offset_minutes: 60,
  xp_enabled: true,
  reduce_motion: 'system',
  updated_at: new Date(0).toISOString(),
  time_zone: null,
  nutrition_targets: null,
  preferences: null,
});

export function readPrefs(userId: string): NotificationPrefs {
  return (
    getDb().select().from(notificationPrefs).where(eq(notificationPrefs.user_id, userId)).get() ??
    defaultPrefs(userId)
  );
}

export function readSettings(userId: string): HouseholdSettings {
  return (
    getDb().select().from(householdSettings).where(eq(householdSettings.user_id, userId)).get() ??
    defaultSettings(userId)
  );
}

export function readChores(): ChoreLike[] {
  // Removed default tasks are gone from the schedule, reminders and widgets until restored.
  return getDb()
    .select()
    .from(chores)
    .where(isNull(chores.removed_at))
    .orderBy(asc(chores.sort_order))
    .all()
    .map((c) => ({ ...c, rule: c.rule }));
}

export function readScheduleContext(userId: string): ScheduleContext {
  const db = getDb();
  const prefs = readPrefs(userId);
  const settings = readSettings(userId);
  const types = new Map(
    db
      .select()
      .from(wasteTypes)
      .all()
      .map((t) => [t.id, t.name]),
  );
  return {
    timeZone: deviceTimeZone(),
    timetable: db.select().from(schoolTimetable).all(),
    exceptions: db.select().from(schoolExceptions).all(),
    travelOffsetMinutes: settings.travel_offset_minutes,
    wake: { weekday: prefs.wake_time_weekday, weekend: prefs.wake_time_weekend },
    collections: db
      .select()
      .from(wasteCollections)
      .all()
      .map((c) => ({
        id: c.id,
        collection_date: c.collection_date,
        ready_at: c.ready_at,
        name: types.get(c.waste_type_id) ?? 'Collection',
      })),
  };
}
