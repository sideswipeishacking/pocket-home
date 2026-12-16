/**
 * Offline test: record changes with no network, survive a failed and a half-failed sync, then
 * reconnect. The fake server behaves like apply_sync_ops: an op whose client_id it has seen is a
 * "duplicate" and changes nothing, and stock events are applied to quantities on the server.
 */
import { getDb } from '@/db/client';
import { outbox, stockEvents, stockItems } from '@/db/schema';
import { syncNow, useSyncStatus } from '@/db/sync';
import { recordAction } from '@/features/inventory/repo';
import { applyDelta, type Quantities } from '@/features/inventory/stock-state';
import { addItem, addPlace } from '@/test/fixtures';

type Row = Record<string, unknown>;
type Op = {
  client_id: string;
  entity: string;
  entity_id: string;
  op: string;
  payload: Row | string;
};

const mockServer = {
  tables: new Map<string, Map<string, Row>>(),
  seen: new Set<string>(),
  applied: [] as string[],
  reachable: true,
  loseNextResponse: false,
  rpcCalls: 0,
};

function mockTable(name: string) {
  let t = mockServer.tables.get(name);
  if (!t) mockServer.tables.set(name, (t = new Map()));
  return t;
}

function mockApplyOps(ops: Op[]) {
  return ops.map((op) => {
    if (mockServer.seen.has(op.client_id)) return { client_id: op.client_id, status: 'duplicate' };
    mockServer.seen.add(op.client_id);
    const payload = (typeof op.payload === 'string' ? JSON.parse(op.payload) : op.payload) as Row;
    const t = mockTable(op.entity);
    if (op.op === 'delete') t.delete(op.entity_id);
    else t.set(op.entity_id, { ...t.get(op.entity_id), ...payload });
    if (op.entity === 'stock_events') {
      // Mirrors the stock_events_apply trigger.
      const item = mockTable('stock_items').get(String(payload.stock_item_id));
      const product = item && mockTable('products').get(String(item.product_id));
      if (item) {
        const counted = payload.reason === 'stocktake' || payload.reason === 'correction';
        Object.assign(
          item,
          applyDelta(
            item as unknown as Quantities,
            Number(payload.delta_unopened),
            Number(payload.delta_open),
            (product?.min_unopened as number | null) ?? null,
            counted,
          ),
        );
      }
    }
    mockServer.applied.push(op.client_id);
    return { client_id: op.client_id, status: 'ok' };
  });
}

jest.mock('@/lib/supabase', () => {
  const query = (name: string) => {
    const q = {
      select: () => q,
      gte: () => q,
      single: async () => ({ data: null, error: null }),
      range: async () => ({
        data: [...(mockServer.tables.get(name)?.values() ?? [])],
        error: null,
      }),
    };
    return q;
  };
  return {
    supabase: {
      auth: { getSession: async () => ({ data: { session: { user: { id: 'u' } } } }) },
      from: query,
      rpc: async (_name: string, args: { p_ops: Op[] }) => {
        mockServer.rpcCalls += 1;
        if (!mockServer.reachable)
          return { data: null, error: { message: 'Network request failed' } };
        const results = mockApplyOps(args.p_ops);
        if (mockServer.loseNextResponse) {
          mockServer.loseNextResponse = false;
          return { data: null, error: { message: 'Network request failed' } };
        }
        return { data: results, error: null };
      },
    },
  };
});
jest.mock('@/lib/user', () => ({ currentUserId: () => '00000000-0000-4000-8000-000000000001' }));

const local = {
  outbox: () => getDb().select().from(outbox).all(),
  events: () => getDb().select().from(stockEvents).all(),
  items: () => getDb().select().from(stockItems).all(),
};

it('records changes offline and syncs each exactly once after reconnecting', async () => {
  // Airplane mode: everything is written locally and queued.
  useSyncStatus.setState({ online: false });
  const shelf = addPlace('Kitchen', 'Pantry');
  const { itemId } = addItem({ name: 'Oats', locationId: shelf, unopened: 3 });
  expect(recordAction(itemId, 'opened')).toBe(true);
  expect(recordAction(itemId, 'used')).toBe(true);
  const queued = local.outbox().length;
  // product, stock item, and three stock events (count, opened, used).
  expect(queued).toBe(5);
  await syncNow();
  expect(mockServer.rpcCalls).toBe(0);
  expect(local.items()[0]).toMatchObject({ unopened: 2, open_fraction: 0 });

  // Back online but the network drops the request: nothing is lost, the error is shown.
  useSyncStatus.setState({ online: true });
  mockServer.reachable = false;
  await syncNow();
  expect(local.outbox()).toHaveLength(queued);
  expect(useSyncStatus.getState().lastError).toMatch(/Network/);

  // The server applies the batch but the response is lost: the app retries the same ops.
  mockServer.reachable = true;
  mockServer.loseNextResponse = true;
  await syncNow();
  expect(local.outbox()).toHaveLength(queued);
  expect(mockServer.applied).toHaveLength(queued);

  // Reconnect: the retry is recognised as duplicates, the queue empties, data is pulled back.
  await syncNow();
  expect(local.outbox()).toHaveLength(0);
  expect(mockServer.applied).toHaveLength(queued);
  expect(new Set(mockServer.applied).size).toBe(queued);
  expect(mockTable('stock_events').size).toBe(3);
  expect(local.events()).toHaveLength(3);
  expect(local.items()).toHaveLength(1);
  expect(local.items()[0]).toMatchObject({ unopened: 2, open_fraction: 0, state: 'in_stock' });
  expect(useSyncStatus.getState().lastSyncedAt).not.toBeNull();

  // Nothing left to send.
  const calls = mockServer.rpcCalls;
  await syncNow();
  expect(mockServer.rpcCalls).toBe(calls);
});
