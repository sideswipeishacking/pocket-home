/**
 * Offline sync.
 *
 * Push: queued changes go to the `apply_sync_ops` RPC in order, up to 100 at a time. The server
 * records each op's client_id before applying it, so a batch resent after a lost response is
 * applied once ("duplicate"). Ops the server rejects for good (constraint, permission) are marked
 * failed and shown in Settings, so they never block the rest of the queue.
 *
 * Pull: only when nothing is waiting to be sent, the household's rows are fetched and replace the
 * local copy in one transaction. The server stays the source of truth; the device never shows a
 * state that drops a change still in its queue.
 */
import { asc, eq, sql } from 'drizzle-orm';
import type { SQLiteTable } from 'drizzle-orm/sqlite-core';
import * as Network from 'expo-network';
import { AppState } from 'react-native';
import { create } from 'zustand';

import { supabase } from '@/lib/supabase';

import { getDb } from './client';
import { nowIso } from './ids';
import { onCommit } from './mutate';
import { meta, outbox, syncedTables, type SyncedEntity } from './schema';

export type SyncStatus = {
  online: boolean | null;
  syncing: boolean;
  pending: number;
  failed: number;
  lastSyncedAt: string | null;
  lastError: string | null;
};

export const useSyncStatus = create<SyncStatus>(() => ({
  online: null,
  syncing: false,
  pending: 0,
  failed: 0,
  lastSyncedAt: null,
  lastError: null,
}));

const BATCH = 100;
const PAGE = 1000;
/** Postgres errors worth retrying: serialization, deadlock, statement timeout, connection. */
const TRANSIENT = new Set(['40001', '40P01', '57014', '08000', '08003', '08006', '53300']);

type OpResult = {
  client_id: string;
  status: 'ok' | 'duplicate' | 'error';
  code?: string;
  message?: string;
};

export function readMeta(key: string): string | null {
  const row = getDb().select().from(meta).where(eq(meta.key, key)).get();
  return row?.value ?? null;
}

export function writeMeta(key: string, value: string): void {
  getDb()
    .insert(meta)
    .values({ key, value })
    .onConflictDoUpdate({ target: meta.key, set: { value } })
    .run();
}

export function refreshCounts(): void {
  const db = getDb();
  const pending = db
    .select({ n: sql<number>`count(*)` })
    .from(outbox)
    .where(eq(outbox.failed, false))
    .get();
  const failed = db
    .select({ n: sql<number>`count(*)` })
    .from(outbox)
    .where(eq(outbox.failed, true))
    .get();
  useSyncStatus.setState({ pending: pending?.n ?? 0, failed: failed?.n ?? 0 });
}

async function push(): Promise<boolean> {
  if (!supabase) return false;
  const db = getDb();
  for (;;) {
    const batch = db
      .select()
      .from(outbox)
      .where(eq(outbox.failed, false))
      .orderBy(asc(outbox.seq))
      .limit(BATCH)
      .all();
    if (batch.length === 0) return true;
    const ops = batch.map((o) => ({
      client_id: o.client_id,
      entity: o.entity,
      entity_id: o.entity_id,
      op: o.op,
      payload: o.payload,
    }));
    const { data, error } = await supabase.rpc('apply_sync_ops', { p_ops: ops });
    if (error) {
      db.update(outbox)
        .set({ attempts: sql`${outbox.attempts} + 1`, last_error: error.message })
        .where(
          sql`${outbox.seq} in (${sql.join(
            batch.map((b) => sql`${b.seq}`),
            sql`, `,
          )})`,
        )
        .run();
      throw new Error(error.message);
    }
    const results = (data ?? []) as OpResult[];
    const byClient = new Map(results.map((r) => [r.client_id, r]));
    let retryLater = false;
    db.transaction((tx) => {
      for (const op of batch) {
        const result = byClient.get(op.client_id);
        if (!result) continue;
        if (result.status === 'ok' || result.status === 'duplicate') {
          tx.delete(outbox).where(eq(outbox.seq, op.seq)).run();
        } else if (result.code && TRANSIENT.has(result.code)) {
          retryLater = true;
          tx.update(outbox)
            .set({ attempts: op.attempts + 1, last_error: result.message ?? result.code })
            .where(eq(outbox.seq, op.seq))
            .run();
        } else {
          tx.update(outbox)
            .set({
              attempts: op.attempts + 1,
              failed: true,
              last_error: `${result.code ?? ''} ${result.message ?? ''}`.trim(),
            })
            .where(eq(outbox.seq, op.seq))
            .run();
        }
      }
    });
    refreshCounts();
    if (retryLater) return false;
  }
}

/** Rows older than this are not pulled (they only feed long-past history and forecasts). */
const HISTORY_DAYS = 180;

const TIMESTAMP_COLUMNS = new Set([
  'created_at',
  'updated_at',
  'occurred_at',
  'finished_at',
  'purchased_at',
  'confirmed_at',
  'due_at',
  'completed_at',
  'skipped_at',
  'snoozed_until',
  'ready_at',
  'opened_at',
  'resolved_at',
  'notified_at',
  'eaten_at',
  'removed_at',
  'archived_at',
  'done_at',
]);

/** Postgres sends "…+00:00" with microseconds; the device writes "…Z". One format keeps string order = time order. */
function normalise(row: Record<string, unknown>): Record<string, unknown> {
  for (const key of Object.keys(row)) {
    const value = row[key];
    if (TIMESTAMP_COLUMNS.has(key) && typeof value === 'string')
      row[key] = new Date(value).toISOString();
  }
  return row;
}

async function fetchAll(entity: SyncedEntity): Promise<Record<string, unknown>[]> {
  if (!supabase) return [];
  const rows: Record<string, unknown>[] = [];
  const since = new Date(Date.now() - HISTORY_DAYS * 86_400_000).toISOString();
  for (let from = 0; ; from += PAGE) {
    let query = supabase.from(entity).select('*');
    if (entity === 'stock_events') query = query.gte('occurred_at', since);
    if (entity === 'chore_occurrences') query = query.gte('due_at', since);
    const { data, error } = await query.range(from, from + PAGE - 1);
    if (error) throw new Error(`${entity}: ${error.message}`);
    rows.push(...((data ?? []) as Record<string, unknown>[]).map(normalise));
    if (!data || data.length < PAGE) return rows;
  }
}

/**
 * A fingerprint of what the last applied pull wrote to each table, per signed-in user. A table
 * whose server rows hash the same, that no local commit has touched since and that still holds
 * the same number of rows is left alone: rewriting it would wake every screen reading it.
 */
const appliedHashes = new Map<SyncedEntity, string>();
let appliedFor: string | null = null;

function hashRows(rows: readonly Record<string, unknown>[]): string {
  // FNV-1a over the JSON text; collisions only cost a skipped rewrite until the next change.
  const text = JSON.stringify(rows);
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return `${rows.length}:${(h >>> 0).toString(36)}:${text.length}`;
}

/** Pull result: false when nothing was applied, otherwise whether any table changed. */
type PullResult = false | { changed: boolean };

async function pull(): Promise<PullResult> {
  if (!supabase) return false;
  const entities = Object.keys(syncedTables) as SyncedEntity[];
  const fetched = await Promise.all(entities.map(async (e) => [e, await fetchAll(e)] as const));
  const profile = await supabase
    .from('profiles')
    .select('username, display_name, timezone, locale')
    .single();

  const { data: auth } = await supabase.auth.getSession();
  const userId = auth.session?.user.id ?? null;
  if (userId !== appliedFor) {
    appliedHashes.clear();
    appliedFor = userId;
  }

  const db = getDb();
  let applied = false;
  const hashes = new Map<SyncedEntity, string>();
  db.transaction((tx) => {
    const waiting = tx
      .select({ n: sql<number>`count(*)` })
      .from(outbox)
      .where(eq(outbox.failed, false))
      .get();
    // A change was made while we were fetching: keep it, pull again after it is sent.
    if ((waiting?.n ?? 0) > 0) return;
    for (const [entity, rows] of fetched) {
      const table = syncedTables[entity] as SQLiteTable;
      const hash = hashRows(rows);
      if (appliedHashes.get(entity) === hash) {
        const local = tx
          .select({ n: sql<number>`count(*)` })
          .from(table)
          .get();
        if ((local?.n ?? -1) === rows.length) continue;
      }
      hashes.set(entity, hash);
      tx.delete(table).run();
      for (let i = 0; i < rows.length; i += 50) {
        tx.insert(table)
          .values(rows.slice(i, i + 50))
          .run();
      }
    }
    applied = true;
  });
  if (!applied) return false;
  hashes.forEach((hash, entity) => appliedHashes.set(entity, hash));
  if (profile.data) writeMeta('profile', JSON.stringify(profile.data));
  return { changed: hashes.size > 0 };
}

let running: Promise<void> | null = null;
let again = false;

/** Send queued changes, then refresh from the server. Safe to call often (single flight). */
export function syncNow(): Promise<void> {
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    do {
      again = false;
      if (!supabase || useSyncStatus.getState().online === false) break;
      const { data } = await supabase.auth.getSession();
      if (!data.session) break;
      useSyncStatus.setState({ syncing: true });
      try {
        const sent = await push();
        const pulled = sent ? await pull() : false;
        if (pulled) {
          const at = nowIso();
          writeMeta('last_synced_at', at);
          useSyncStatus.setState({ lastSyncedAt: at, lastError: null });
          // Nothing changed: no need to re-derive alerts, reminders and widgets.
          if (pulled.changed) syncListeners.forEach((listener) => listener());
        }
      } catch (error) {
        useSyncStatus.setState({
          lastError: error instanceof Error ? error.message : String(error),
        });
      } finally {
        refreshCounts();
        useSyncStatus.setState({ syncing: false });
      }
    } while (again);
  })().finally(() => {
    running = null;
  });
  return running;
}

const syncListeners = new Set<() => void>();

/** Called after a pull changed local data. */
export function onSynced(listener: () => void): () => void {
  syncListeners.add(listener);
  return () => syncListeners.delete(listener);
}

let started = false;
let pushTimer: ReturnType<typeof setTimeout> | null = null;

export function startSync(): () => void {
  if (started) return () => undefined;
  started = true;
  useSyncStatus.setState({ lastSyncedAt: readMeta('last_synced_at') });
  refreshCounts();

  const offCommit = onCommit((_source, entities) => {
    // These tables now differ from what the last pull wrote: the next pull must rewrite them.
    entities.forEach((entity) => appliedHashes.delete(entity));
    refreshCounts();
    if (pushTimer) clearTimeout(pushTimer);
    pushTimer = setTimeout(() => void syncNow(), 1500);
  });
  const network = Network.addNetworkStateListener((state) => {
    const online = !!state.isConnected && state.isInternetReachable !== false;
    const wasOffline = useSyncStatus.getState().online === false;
    useSyncStatus.setState({ online });
    if (online && wasOffline) void syncNow();
  });
  const appState = AppState.addEventListener('change', (state) => {
    if (state === 'active') void syncNow();
  });
  const interval = setInterval(() => void syncNow(), 5 * 60_000);

  void Network.getNetworkStateAsync().then((state) => {
    useSyncStatus.setState({ online: !!state.isConnected && state.isInternetReachable !== false });
    void syncNow();
  });

  return () => {
    started = false;
    offCommit();
    network.remove();
    appState.remove();
    clearInterval(interval);
    if (pushTimer) clearTimeout(pushTimer);
  };
}

/** Drop changes the server rejected for good (after the user has seen them). */
export function discardFailed(): void {
  getDb().delete(outbox).where(eq(outbox.failed, true)).run();
  refreshCounts();
  void syncNow();
}

export function listFailed() {
  return getDb()
    .select()
    .from(outbox)
    .where(eq(outbox.failed, true))
    .orderBy(asc(outbox.seq))
    .all();
}

/**
 * The local copy belongs to one account. Signing in as someone else clears it first.
 * Returns true when data was cleared.
 */
export function bindLocalDataTo(userId: string): boolean {
  const owner = readMeta('user_id');
  if (owner === userId) return false;
  const db = getDb();
  db.transaction((tx) => {
    for (const table of Object.values(syncedTables)) tx.delete(table as SQLiteTable).run();
    tx.delete(outbox).run();
    tx.delete(meta).run();
  });
  writeMeta('user_id', userId);
  return owner !== null;
}
