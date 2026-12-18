/**
 * Settings changes go to the server as patches: a change made before the first download (the
 * time zone, right after signing in on a new phone) must not carry this device's defaults for
 * every other column and overwrite the account's real settings.
 */
import { getDb } from '@/db/client';
import { householdSettings, notificationPrefs, outbox } from '@/db/schema';

import { readPrefs, readSettings } from './context';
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

const clear = () => {
  getDb().delete(householdSettings).run();
  getDb().delete(notificationPrefs).run();
  getDb().delete(outbox).run();
};

describe('settings writes', () => {
  beforeEach(clear);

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

describe('settings changes before the first download', () => {
  beforeEach(clear);

  it('shows the change on this device at once, so the time-zone check writes it only once', () => {
    // The refresh writes the time zone whenever the stored one differs. Before this fix the
    // change never reached the missing local row, so it was written again every few hundred ms
    // and the first download never ran.
    const check = () => {
      if (readSettings(USER).time_zone !== 'Asia/Dubai')
        updateSettings({ time_zone: 'Asia/Dubai' });
    };
    check();
    check();
    check();
    expect(payloads('household_settings')).toHaveLength(1);
    expect(readSettings(USER).time_zone).toBe('Asia/Dubai');
  });

  it('still sends only the change, not the defaults it created locally', () => {
    updateSettings({ time_zone: 'Asia/Dubai' });
    const [sent] = payloads('household_settings');
    expect(Object.keys(sent!).sort()).toEqual(['time_zone', 'updated_at', 'user_id']);
  });

  it('does the same for notification preferences', () => {
    updatePrefs({ chores_enabled: true });
    expect(readPrefs(USER).chores_enabled).toBe(true);
    expect(payloads('notification_prefs')).toEqual([{ user_id: USER, chores_enabled: true }]);
  });
});
