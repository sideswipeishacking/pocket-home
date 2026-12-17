/// <reference types="node" />
/**
 * Food log, product details, work times and room art against the LOCAL stack: the new columns
 * and checks, owner-only RLS on the new tables, and the sync RPC accepting them.
 */
import { randomUUID } from 'node:crypto';

import type { SupabaseClient } from '@supabase/supabase-js';

import { clearRateLimits, createUser, signedInClient, userId } from './helpers';

jest.setTimeout(60_000);

type SyncResult = { client_id: string; status: string; code?: string; message?: string };

function upsert(entity: string, payload: Record<string, unknown> & { id: string }) {
  return { client_id: randomUUID(), entity, entity_id: payload.id, op: 'upsert', payload };
}

let client: SupabaseClient;
let other: SupabaseClient;

beforeAll(async () => {
  await clearRateLimits();
  client = await signedInClient((await createUser('food')).name);
  other = await signedInClient((await createUser('food')).name);
});

describe('work times', () => {
  it('seeds work days with a start time and the renamed airing chore', async () => {
    const { data, error } = await client
      .from('school_timetable')
      .select('weekday, start_time, finish_time')
      .order('weekday');
    expect(error).toBeNull();
    expect(data!.length).toBeGreaterThan(0);
    expect(data!.every((d) => d.start_time === '08:00:00')).toBe(true);
    const chores = await client.from('chores').select('title').eq('kind', 'airing_school');
    expect(chores.data?.[0]?.title).toBe('Air the rooms after work');
  });
});

describe('products, meals and food logs', () => {
  const productId = randomUUID();
  const mealId = randomUUID();
  const logId = randomUUID();

  it('syncs a product with pack details, a meal and a log entry', async () => {
    const uid = await userId(client);
    const now = new Date().toISOString();
    const { data, error } = await client.rpc('apply_sync_ops', {
      p_ops: [
        upsert('products', {
          id: productId,
          user_id: uid,
          name: 'Haferflocken',
          full_name: 'Testmarke Haferflocken zart 500 g',
          category: 'food',
          sprite_seed: 42,
          sprite_template: 'bag',
          receipt_names: ['HAFERFL ZART'],
          net_quantity: 500,
          net_unit: 'g',
          serving_size: 40,
          nutrition: { energy_kcal: 372, fat: 7, protein: 13.5 },
          ingredients: 'Hafervollkornflocken',
          allergens: ['Gluten'],
          nutri_score: 'a',
          info_source: 'off',
          created_at: now,
        }),
        upsert('meals', {
          id: mealId,
          user_id: uid,
          title: 'Breakfast',
          meal_type: 'breakfast',
          eaten_at: now,
          created_at: now,
        }),
        upsert('food_logs', {
          id: logId,
          user_id: uid,
          product_id: productId,
          meal_id: mealId,
          title: 'Haferflocken',
          amount: 50,
          unit: 'g',
          grams: 50,
          nutrition: { energy_kcal: 186 },
          eaten_at: now,
          created_at: now,
        }),
      ],
    });
    expect(error).toBeNull();
    expect((data as SyncResult[]).map((r) => r.status)).toEqual(['ok', 'ok', 'ok']);
    const log = await client.from('food_logs').select('grams, nutrition').eq('id', logId).single();
    expect(log.data).toMatchObject({ grams: 50, nutrition: { energy_kcal: 186 } });
  });

  it('rejects values outside the checks', async () => {
    const uid = await userId(client);
    const bad = await client.from('products').insert({
      user_id: uid,
      name: 'Bad',
      category: 'food',
      sprite_seed: 1,
      sprite_template: 'bag',
      net_unit: 'kg',
    });
    expect(bad.error).not.toBeNull();
    const badScore = await client.from('products').insert({
      user_id: uid,
      name: 'Bad',
      category: 'food',
      sprite_seed: 1,
      sprite_template: 'bag',
      nutri_score: 'z',
    });
    expect(badScore.error).not.toBeNull();
  });

  it('keeps meals and logs private to their owner', async () => {
    const meals = await other.from('meals').select('id').eq('id', mealId);
    expect(meals.data).toEqual([]);
    const logs = await other.from('food_logs').select('id').eq('id', logId);
    expect(logs.data).toEqual([]);
    const sneaky = await other.from('food_logs').update({ amount: 1 }).eq('id', logId).select();
    expect(sneaky.data).toEqual([]);
  });

  it('deleting a meal deletes its log entries', async () => {
    await client.from('meals').delete().eq('id', mealId);
    const logs = await client.from('food_logs').select('id').eq('id', logId);
    expect(logs.data).toEqual([]);
  });
});

describe('room art', () => {
  it('stores one picture per place, owner only, size capped', async () => {
    const uid = await userId(client);
    const room = await client.from('locations').select('id').limit(1).single();
    expect(room.error).toBeNull();
    const art = { v: 1, w: 2, h: 1, palette: ['#000000'], pixels: [0, 0], stamps: [] };
    const first = await client
      .from('location_art')
      .insert({ id: randomUUID(), user_id: uid, location_id: room.data!.id, art })
      .select();
    expect(first.error).toBeNull();
    const second = await client
      .from('location_art')
      .insert({ id: randomUUID(), user_id: uid, location_id: room.data!.id, art });
    expect(second.error).not.toBeNull();
    const seen = await other.from('location_art').select('id').eq('location_id', room.data!.id);
    expect(seen.data).toEqual([]);
    const huge = { ...art, pixels: Array.from({ length: 40_000 }, () => 1) };
    const tooBig = await client
      .from('location_art')
      .update({ art: huge })
      .eq('location_id', room.data!.id)
      .select();
    expect(tooBig.error).not.toBeNull();
  });
});
