/**
 * send-reminders (server push fallback). Runs against the local stack, where
 * supabase/functions/.env.local sets EXPO_PUSH_DRY_RUN=1: the function does everything except
 * the HTTP call to Expo and returns what it would have sent.
 */
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';

import { admin, createUser, FUNCTIONS, signedInClient, status } from './helpers';

type Preview = { user: string; key: string; title: string; body: string };
type Result = { sent: number; skipped: number; preview?: Preview[] };

const env = readFileSync(`${__dirname}/../functions/.env.local`, 'utf8');
const CRON_SECRET = /^CRON_SECRET=(.+)$/m.exec(env)?.[1]?.trim() ?? '';
const DRY_RUN = /^EXPO_PUSH_DRY_RUN=1$/m.test(env);

async function run(secret = CRON_SECRET): Promise<{ status: number; json: Result }> {
  const res = await fetch(`${FUNCTIONS}/send-reminders`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-cron-secret': secret,
      apikey: status.PUBLISHABLE_KEY,
    },
    body: '{}',
  });
  return { status: res.status, json: (await res.json()) as Result };
}

describe('send-reminders', () => {
  let userId = '';
  const choreTitle = `Air the flat ${randomUUID().slice(0, 4)}`;

  beforeAll(async () => {
    expect(CRON_SECRET).not.toBe('');
    expect(DRY_RUN).toBe(true);
    const { name } = await createUser('push');
    const client = await signedInClient(name);
    userId = (await client.auth.getUser()).data.user!.id;

    // Push delivery, chores on, no quiet hours (start = end), Vienna time. The daily stock digest
    // is off: it fires in a 15-minute window and would join the run whenever the test happens to
    // run inside it.
    await admin
      .from('notification_prefs')
      .update({
        delivery: 'push',
        chores_enabled: true,
        quiet_hours_start: '00:00',
        quiet_hours_end: '00:00',
        forecast_enabled: false,
      })
      .eq('user_id', userId);
    await admin
      .from('household_settings')
      .update({ time_zone: 'Europe/Vienna' })
      .eq('user_id', userId);
    // No work hours, so the run below isn't held back by "no notifications during work".
    await admin.from('school_timetable').delete().eq('user_id', userId);
    await admin.from('push_tokens').insert({
      user_id: userId,
      token: `ExponentPushToken[test-${randomUUID()}]`,
      platform: 'android',
    });

    const chore = await admin
      .from('chores')
      .insert({
        user_id: userId,
        title: choreTitle,
        cadence: 'custom',
        window_minutes: 20,
        kind: 'custom',
      })
      .select('id')
      .single();
    // Due two minutes ago: inside the send window. One due 13 hours ago is too old to send.
    await admin.from('chore_occurrences').insert([
      {
        user_id: userId,
        chore_id: chore.data!.id,
        due_at: new Date(Date.now() - 2 * 60_000).toISOString(),
      },
      {
        user_id: userId,
        chore_id: chore.data!.id,
        due_at: new Date(Date.now() - 13 * 3_600_000).toISOString(),
      },
    ]);

    const product = await admin
      .from('products')
      .insert({
        user_id: userId,
        name: 'Dish soap',
        category: 'cleaning',
        sprite_seed: 7,
        sprite_template: 'bottle',
      })
      .select('id')
      .single();
    await admin.from('stock_alerts').insert({
      user_id: userId,
      product_id: product.data!.id,
      kind: 'below_minimum',
      level: 'low',
      message: '1 left, minimum 2.',
    });
  });

  it('refuses calls without the cron secret', async () => {
    expect((await run('wrong')).status).toBe(401);
    expect((await run('')).status).toBe(401);
  });

  it('sends due chores and new stock alerts once', async () => {
    const first = await run();
    expect(first.status).toBe(200);
    const mine = (first.json.preview ?? []).filter((p) => p.user === userId);
    expect(mine.map((p) => p.title).sort()).toEqual(['Low: Dish soap', choreTitle].sort());

    const alert = await admin
      .from('stock_alerts')
      .select('notified_at')
      .eq('user_id', userId)
      .single();
    expect(alert.data?.notified_at).not.toBeNull();

    const second = await run();
    expect((second.json.preview ?? []).filter((p) => p.user === userId)).toEqual([]);
    const sent = await admin
      .from('sent_notifications')
      .select('occurrence_key')
      .eq('user_id', userId);
    expect(sent.data).toHaveLength(2);
  });

  it("sends a task's own reminders before it is due and repeats until done", async () => {
    const tag = randomUUID().slice(0, 4);
    const insert = async (title: string, extra: Record<string, unknown>, dueInMinutes: number) => {
      const c = await admin
        .from('chores')
        .insert({
          user_id: userId,
          title,
          cadence: 'custom',
          window_minutes: 20,
          kind: 'custom',
          ...extra,
        })
        .select('id')
        .single();
      expect(c.error).toBeNull();
      await admin.from('chore_occurrences').insert({
        user_id: userId,
        chore_id: c.data!.id,
        due_at: new Date(Date.now() + dueInMinutes * 60_000).toISOString(),
      });
    };
    // An hour before: due in 50 minutes, so that reminder went off 10 minutes ago.
    await insert(`Before ${tag}`, { reminders: [60] }, 50);
    // Every 15 minutes until done: due 40 minutes ago, the second repeat is 10 minutes old.
    await insert(`Nag ${tag}`, { reminders: [], nag_minutes: 15 }, -40);
    // A removed default task sends nothing.
    await insert(`Removed ${tag}`, { kind: 'windows', removed_at: new Date().toISOString() }, -2);

    const first = await run();
    const titles = (first.json.preview ?? [])
      .filter((p) => p.user === userId)
      .map((p) => p.title)
      .sort();
    expect(titles).toEqual([`Before ${tag} in 50 min`, `Still to do: Nag ${tag}`].sort());
    const again = await run();
    expect((again.json.preview ?? []).filter((p) => p.user === userId)).toEqual([]);
  });

  it('sends car dates on their reminder days, from 9:00, once', async () => {
    const tag = randomUUID().slice(0, 4);
    const viennaDate = (days: number) =>
      new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Vienna' }).format(
        new Date(Date.now() + days * 86_400_000),
      );
    const viennaHour = Number(
      new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Europe/Vienna',
        hour: '2-digit',
        hourCycle: 'h23',
      }).format(new Date()),
    );
    // Skip close to midnight, where "in 7 days" could cross a date line between steps.
    if (viennaHour === 23) return;
    const cars = await admin
      .from('cars')
      .insert([
        { user_id: userId, name: `Golf ${tag}` },
        { user_id: userId, name: `Old ${tag}`, archived_at: new Date().toISOString() },
      ])
      .select('id, name');
    expect(cars.error).toBeNull();
    const golf = cars.data!.find((c) => c.name === `Golf ${tag}`)!.id as string;
    const old = cars.data!.find((c) => c.name === `Old ${tag}`)!.id as string;
    const deadline = (values: Record<string, unknown>) => ({
      user_id: userId,
      kind: 'custom',
      remind_days: [7],
      ...values,
    });
    const inserted = await admin.from('car_deadlines').insert([
      deadline({
        car_id: golf,
        kind: 'pickerl',
        title: `Pickerl for Golf ${tag}`,
        detail: 'Can be done from 1 Jan.',
        due_on: viennaDate(7),
        remind_days: [30, 7, 0],
      }),
      // A driving licence has no car.
      deadline({
        car_id: null,
        kind: 'licence',
        title: `Licence ${tag}`,
        due_on: viennaDate(14),
        remind_days: [180, 60, 14],
      }),
      // Not a reminder day, done, or a sold car: nothing.
      deadline({ car_id: golf, title: `Later ${tag}`, due_on: viennaDate(10) }),
      deadline({
        car_id: golf,
        title: `Done ${tag}`,
        due_on: viennaDate(7),
        done_at: new Date().toISOString(),
      }),
      deadline({ car_id: old, title: `Sold ${tag}`, due_on: viennaDate(7) }),
    ]);
    expect(inserted.error).toBeNull();

    const first = await run();
    const mine = (first.json.preview ?? []).filter((p) => p.user === userId);
    if (viennaHour < 9) {
      expect(mine).toEqual([]);
      return;
    }
    expect(mine.map((p) => p.title).sort()).toEqual(
      [`Pickerl for Golf ${tag}: in 7 days`, `Licence ${tag}: in 14 days`].sort(),
    );
    expect(mine.find((p) => p.title.startsWith('Pickerl'))?.body).toBe('Can be done from 1 Jan.');
    const again = await run();
    expect((again.json.preview ?? []).filter((p) => p.user === userId)).toEqual([]);

    // With the Car page switched off, car dates stay quiet.
    await admin
      .from('sent_notifications')
      .delete()
      .eq('user_id', userId)
      .like('occurrence_key', '%:car:%');
    const settings = await admin
      .from('household_settings')
      .select('preferences')
      .eq('user_id', userId)
      .single();
    const prefs = (settings.data?.preferences ?? {}) as { features?: Record<string, boolean> };
    await admin
      .from('household_settings')
      .update({ preferences: { ...prefs, features: { ...prefs.features, car: false } } })
      .eq('user_id', userId);
    const off = await run();
    expect((off.json.preview ?? []).filter((p) => p.user === userId)).toEqual([]);
    await admin.from('household_settings').update({ preferences: prefs }).eq('user_id', userId);
    await admin.from('car_deadlines').delete().eq('user_id', userId);
  });

  it('holds everything while the household is at work', async () => {
    await admin
      .from('stock_alerts')
      .update({ notified_at: null, level: 'out' })
      .eq('user_id', userId);
    // Work from an hour ago until an hour from now, Vienna time.
    const vienna = (offsetMinutes: number) =>
      new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Europe/Vienna',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
      }).format(new Date(Date.now() + offsetMinutes * 60_000));
    const viennaWeekday = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/Vienna',
      weekday: 'short',
    }).format(new Date());
    const iso = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(viennaWeekday) + 1;
    expect(iso).toBeGreaterThan(0);
    const start = vienna(-60);
    const finish = vienna(60);
    // Skip around midnight, where "an hour ago" is yesterday.
    if (start > finish) return;
    await admin
      .from('school_timetable')
      .insert({ user_id: userId, weekday: iso, start_time: start, finish_time: finish });
    const held = await run();
    expect((held.json.preview ?? []).filter((p) => p.user === userId)).toEqual([]);
    await admin.from('school_timetable').delete().eq('user_id', userId);
    const after = await run();
    expect((after.json.preview ?? []).filter((p) => p.user === userId).map((p) => p.title)).toEqual(
      ['Out: Dish soap'],
    );
  });

  it('sends nothing to households that deliver reminders on the device', async () => {
    await admin.from('notification_prefs').update({ delivery: 'local' }).eq('user_id', userId);
    await admin
      .from('stock_alerts')
      .update({ notified_at: null, level: 'out' })
      .eq('user_id', userId);
    const result = await run();
    expect((result.json.preview ?? []).filter((p) => p.user === userId)).toEqual([]);
  });
});
