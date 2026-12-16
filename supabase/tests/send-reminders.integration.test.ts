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

    // Push delivery, chores on, no quiet hours (start = end), Vienna time.
    await admin
      .from('notification_prefs')
      .update({
        delivery: 'push',
        chores_enabled: true,
        quiet_hours_start: '00:00',
        quiet_hours_end: '00:00',
      })
      .eq('user_id', userId);
    await admin
      .from('household_settings')
      .update({ time_zone: 'Europe/Vienna' })
      .eq('user_id', userId);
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
