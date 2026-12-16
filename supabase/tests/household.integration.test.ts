/// <reference types="node" />
/**
 * Data model checks against the LOCAL stack: seeded defaults, RLS, the stock triggers, the
 * idempotent sync RPC (the "offline, reconnect, no duplicates" path) and storage folders.
 */
import { randomUUID } from 'node:crypto';

import type { SupabaseClient } from '@supabase/supabase-js';

import { admin, clearRateLimits, createUser, signedInClient, userId } from './helpers';

jest.setTimeout(60_000);

type SyncResult = { client_id: string; status: string; code?: string; message?: string };

async function sync(client: SupabaseClient, ops: unknown[]): Promise<SyncResult[]> {
  const { data, error } = await client.rpc('apply_sync_ops', { p_ops: ops });
  expect(error).toBeNull();
  return data as SyncResult[];
}

function upsert(entity: string, payload: Record<string, unknown> & { id?: string }) {
  return {
    client_id: randomUUID(),
    entity,
    entity_id: payload.id ?? randomUUID(),
    op: 'upsert',
    payload,
  };
}

let client: SupabaseClient;
let other: SupabaseClient;

beforeAll(async () => {
  await clearRateLimits();
  client = await signedInClient((await createUser('house')).name);
  other = await signedInClient((await createUser('house')).name);
});

describe('seeded household defaults', () => {
  it('gives a new account the editable schedule, timetable, rooms and settings', async () => {
    const chores = await client.from('chores').select('kind, title, rule, checklist');
    expect(chores.error).toBeNull();
    const kinds = (chores.data ?? []).map((c) => c.kind).sort();
    expect(kinds).toEqual(
      [
        'airing_morning',
        'airing_morning',
        'airing_school',
        'bed_sheets',
        'bins',
        'cleaning_block',
        'collection',
        'monthly_clean',
        'weekend_prep_followup',
        'weekend_prep_preview',
        'windows',
      ].sort(),
    );
    const block = chores.data?.find((c) => c.kind === 'cleaning_block');
    expect(block?.checklist).toEqual(['Vacuum', 'Bathroom', 'Towels', 'Shopping']);

    const timetable = await client.from('school_timetable').select('weekday, finish_time');
    expect(timetable.data?.sort((a, b) => a.weekday - b.weekday)).toEqual([
      { weekday: 1, finish_time: '15:35:00' },
      { weekday: 2, finish_time: '16:20:00' },
      { weekday: 3, finish_time: '13:15:00' },
      { weekday: 4, finish_time: '16:20:00' },
      { weekday: 5, finish_time: '13:15:00' },
    ]);
    const settings = await client
      .from('household_settings')
      .select('travel_offset_minutes')
      .single();
    expect(settings.data?.travel_offset_minutes).toBe(60);

    const rooms = await client.from('locations').select('room').is('cabinet', null);
    expect(rooms.data?.length).toBe(7);
    const prefs = await client
      .from('notification_prefs')
      .select('quiet_hours_start, delivery')
      .single();
    expect(prefs.data).toEqual({ quiet_hours_start: '21:30:00', delivery: 'local' });
    const categories = await client.from('categories').select('key');
    expect(categories.data?.length).toBe(8);
  });

  it('keeps every household separate', async () => {
    const mine = await client.from('chores').select('id');
    const theirs = await other.from('chores').select('id');
    const mineIds = new Set((mine.data ?? []).map((r) => r.id));
    expect((theirs.data ?? []).some((r) => mineIds.has(r.id))).toBe(false);

    const anyId = mine.data![0]!.id;
    const peek = await other.from('chores').select('id').eq('id', anyId);
    expect(peek.data).toEqual([]);
    const edit = await other.from('chores').update({ title: 'hijacked' }).eq('id', anyId).select();
    expect(edit.data ?? []).toEqual([]);
  });

  it('does not let one household overwrite another through the sync RPC', async () => {
    const mine = await client.from('chores').select('id, title').limit(1).single();
    const results = await sync(other, [upsert('chores', { id: mine.data!.id, title: 'hijacked' })]);
    expect(results[0]?.status).toBe('error');
    const after = await client.from('chores').select('title').eq('id', mine.data!.id).single();
    expect(after.data?.title).toBe(mine.data!.title);
  });
});

describe('stock and the offline sync path', () => {
  const productId = randomUUID();
  const itemId = randomUUID();

  beforeAll(async () => {
    const pantry = await client
      .from('locations')
      .select('id')
      .eq('cabinet', 'Pantry')
      .eq('shelf', 'Shelf 1')
      .single();
    const results = await sync(client, [
      upsert('products', {
        id: productId,
        name: 'Rice',
        category: 'food',
        sprite_seed: 12345,
        sprite_template: 'bag',
        min_unopened: 2,
      }),
      upsert('stock_items', {
        id: itemId,
        product_id: productId,
        location_id: pantry.data!.id,
        unopened: 3,
        open_fraction: 0,
        state: 'unknown',
      }),
    ]);
    expect(results.map((r) => r.status)).toEqual(['ok', 'ok']);
  });

  it('computes the stock state from quantities and the minimum', async () => {
    const item = await client.from('stock_items').select('state').eq('id', itemId).single();
    expect(item.data?.state).toBe('in_stock');
  });

  it('applies a stock event once even when the same batch is sent twice', async () => {
    const event = {
      client_id: randomUUID(),
      entity: 'stock_events',
      entity_id: randomUUID(),
      op: 'upsert',
      payload: { stock_item_id: itemId, delta_unopened: -2, delta_open: 1, reason: 'opened' },
    };
    event.payload = { ...event.payload, ...{ id: event.entity_id, client_id: event.client_id } };

    const first = await sync(client, [event]);
    const second = await sync(client, [event]); // reconnect replays the queue
    expect(first[0]?.status).toBe('ok');
    expect(second[0]?.status).toBe('duplicate');

    const item = await client
      .from('stock_items')
      .select('unopened, open_fraction, state')
      .eq('id', itemId)
      .single();
    expect(item.data).toEqual({ unopened: 1, open_fraction: 1, state: 'low' });

    const events = await client.from('stock_events').select('id').eq('stock_item_id', itemId);
    expect(events.data).toHaveLength(1);
  });

  it('marks a never-counted item out when a stocktake finds none', async () => {
    const pantry = await client
      .from('locations')
      .select('id')
      .eq('cabinet', 'Pantry')
      .limit(1)
      .single();
    const emptyProduct = randomUUID();
    const emptyItem = randomUUID();
    await sync(client, [
      upsert('products', {
        id: emptyProduct,
        name: 'Lentils',
        category: 'food',
        sprite_seed: 3,
        sprite_template: 'bag',
      }),
      upsert('stock_items', {
        id: emptyItem,
        product_id: emptyProduct,
        location_id: pantry.data!.id,
        unopened: 0,
        open_fraction: 0,
        state: 'unknown',
      }),
    ]);
    const before = await client.from('stock_items').select('state').eq('id', emptyItem).single();
    expect(before.data?.state).toBe('unknown');
    const event = {
      id: randomUUID(),
      stock_item_id: emptyItem,
      delta_unopened: 0,
      delta_open: 0,
      reason: 'stocktake',
      occurred_at: new Date().toISOString(),
      client_id: randomUUID(),
    };
    expect((await sync(client, [upsert('stock_events', event)]))[0]?.status).toBe('ok');
    const after = await client.from('stock_items').select('state').eq('id', emptyItem).single();
    expect(after.data?.state).toBe('out');
  });

  it('re-evaluates the state when the minimum changes', async () => {
    await sync(client, [upsert('products', { id: productId, min_unopened: 1 })]);
    const item = await client.from('stock_items').select('state').eq('id', itemId).single();
    expect(item.data?.state).toBe('in_stock');
  });

  it('never lets stock go negative', async () => {
    const eventId = randomUUID();
    await sync(client, [
      {
        client_id: eventId,
        entity: 'stock_events',
        entity_id: eventId,
        op: 'upsert',
        payload: {
          id: eventId,
          client_id: eventId,
          stock_item_id: itemId,
          delta_unopened: -5,
          delta_open: -5,
          reason: 'correction',
        },
      },
    ]);
    const item = await client
      .from('stock_items')
      .select('unopened, open_fraction, state')
      .eq('id', itemId)
      .single();
    expect(item.data).toEqual({ unopened: 0, open_fraction: 0, state: 'out' });
  });

  it('keeps stock events append-only', async () => {
    const events = await client
      .from('stock_events')
      .select('id')
      .eq('stock_item_id', itemId)
      .limit(1);
    const edit = await client
      .from('stock_events')
      .update({ delta_unopened: 100 })
      .eq('id', events.data![0]!.id);
    expect(edit.error).not.toBeNull();
  });

  it('reports a bad op without failing the rest of the batch', async () => {
    const good = upsert('waste_types', { name: 'Restmüll' });
    const results = await sync(client, [
      upsert('stock_items', { product_id: randomUUID(), unopened: 1 }), // unknown product
      {
        client_id: randomUUID(),
        entity: 'auth_rate_limits',
        entity_id: randomUUID(),
        op: 'upsert',
        payload: {},
      },
      good,
    ]);
    expect(results.map((r) => r.status)).toEqual(['error', 'error', 'ok']);
    expect(results[0]?.code).toBe('23503');
  });

  it('deletes only the caller’s rows', async () => {
    const theirs = await other.from('chores').select('id').limit(1).single();
    await sync(client, [
      {
        client_id: randomUUID(),
        entity: 'chores',
        entity_id: theirs.data!.id,
        op: 'delete',
        payload: {},
      },
    ]);
    const still = await other.from('chores').select('id').eq('id', theirs.data!.id);
    expect(still.data).toHaveLength(1);
  });
});

describe('receipt and label photos', () => {
  it('stores photos in the user’s own folder only', async () => {
    const me = await userId(client);
    const them = await userId(other);
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

    const own = await client.storage.from('receipts').upload(`${me}/${randomUUID()}.png`, png, {
      contentType: 'image/png',
    });
    expect(own.error).toBeNull();

    const foreign = await client.storage
      .from('receipts')
      .upload(`${them}/${randomUUID()}.png`, png, { contentType: 'image/png' });
    expect(foreign.error).not.toBeNull();

    const listing = await other.storage.from('receipts').list(me);
    expect(listing.data ?? []).toHaveLength(0);
  });
});

afterAll(async () => {
  // Leave the shared local stack tidy for the next run.
  await admin.from('auth_rate_limits').delete().neq('bucket', '');
});
