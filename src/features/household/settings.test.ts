/**
 * Settings changes go to the server as patches: a change made before the first download (the
 * time zone, right after signing in on a new phone) must not carry this device's defaults for
 * every other column and overwrite the account's real settings.
 */
import { getDb } from '@/db/client';
import { householdSettings, outbox } from '@/db/schema';

import { updatePrefs, updateSettings } from './repo';

jest.mock('@/lib/user', () => ({ currentUserId: () => '00000000-0000-4000-8000-000000000001' }));
const USER = '00000000-0000-4000-8000-000000000001';

const payloads = (entity: string) =>
  getDb()
    .select()
    .from(outbox)
    .all()
    .filter((o) => o.entity === entity)
    .map((o) => (typeof o.payload === 'string' ? JSON.parse(o.payload) : o.payload) as object);

describe('settings writes', () => {
  it('sends only the changed setting when the device has no settings yet', () => {
    updateSettings({ time_zone: 'Europe/Vienna' });
    const [sent] = payloads('household_settings');
    expect(Object.keys(sent!).sort()).toEqual(['time_zone', 'updated_at', 'user_id']);
    expect(sent).toMatchObject({ user_id: USER, time_zone: 'Europe/Vienna' });
  });

  it('updates the local copy when there is one, still sending only the change', () => {
    getDb()
      .insert(householdSettings)
      .values({
        user_id: USER,
        travel_offset_minutes: 45,
        xp_enabled: true,
        reduce_motion: 'system',
        updated_at: new Date().toISOString(),
        nutrition_targets: { energy_kcal: 2000 },
      })
      .onConflictDoNothing()
      .run();
    updateSettings({ reduce_motion: 'always' });
    const row = getDb().select().from(householdSettings).get();
    expect(row).toMatchObject({ reduce_motion: 'always', travel_offset_minutes: 45 });
    expect(row?.nutrition_targets).toEqual({ energy_kcal: 2000 });
    const last = payloads('household_settings').at(-1)!;
    expect(Object.keys(last).sort()).toEqual(['reduce_motion', 'updated_at', 'user_id']);
  });

  it('sends notification preference changes as patches too', () => {
    updatePrefs({ chores_enabled: false });
    const [sent] = payloads('notification_prefs');
    expect(sent).toEqual({ user_id: USER, chores_enabled: false });
  });
});
