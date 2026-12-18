/**
 * Every local write goes through `commit`: the change is applied to SQLite and queued for the
 * server in the same transaction, so nothing is lost offline and nothing is sent twice.
 */
import { and, eq, type SQL } from 'drizzle-orm';
import type { SQLiteColumn, SQLiteTable } from 'drizzle-orm/sqlite-core';

import { getDb } from './client';
import { newId, nowIso } from './ids';
import { outbox, syncedTables, type SyncedEntity } from './schema';

type Row = Record<string, unknown>;

export type Change =
  /** Insert or replace a whole row. */
  | { entity: SyncedEntity; op: 'put'; row: Row }
  /** Update some columns of an existing row (matched by its key). */
  | {
      entity: SyncedEntity;
      op: 'patch';
      key: Row;
      values: Row;
      /**
       * For one-row-per-user tables (settings, prefs): the row to create on this device first
       * when it has none yet (before the first download). Only `values` is sent to the server.
       */
      localDefaults?: Row;
    }
  | { entity: SyncedEntity; op: 'delete'; key: Row }
  /** Update the local copy only: the server derives this itself (stock quantities from events). */
  | { entity: SyncedEntity; op: 'local'; key: Row; values: Row };

export type CommitSource = 'user' | 'refresh';
type Listener = (source: CommitSource, entities: readonly SyncedEntity[]) => void;
const listeners = new Set<Listener>();

/** Called after every commit (sync scheduling, widget and reminder refresh). */
export function onCommit(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function keyColumns(entity: SyncedEntity): string[] {
  if (entity === 'notification_prefs' || entity === 'household_settings') return ['user_id'];
  if (entity === 'school_timetable') return ['user_id', 'weekday'];
  return ['id'];
}

function whereKey(table: SQLiteTable, key: Row): SQL | undefined {
  const columns = table as unknown as Record<string, Parameters<typeof eq>[0]>;
  const parts = Object.entries(key).map(([column, value]) => eq(columns[column]!, value));
  return parts.length === 1 ? parts[0] : and(...parts);
}

function entityId(entity: SyncedEntity, key: Row): string {
  const id = key.id ?? key.user_id;
  if (typeof id !== 'string') throw new Error(`No id for ${entity}`);
  return id;
}

export function commit(changes: Change[], source: CommitSource = 'user'): void {
  if (changes.length === 0) return;
  const db = getDb();
  db.transaction((tx) => {
    for (const change of changes) {
      const table = syncedTables[change.entity] as SQLiteTable;
      const keys = keyColumns(change.entity);
      let payload: Row;
      let key: Row;
      if (change.op === 'local') {
        tx.update(table).set(change.values).where(whereKey(table, change.key)).run();
        continue;
      }
      if (change.op === 'put') {
        key = Object.fromEntries(keys.map((k) => [k, change.row[k]]));
        tx.insert(table)
          .values(change.row)
          .onConflictDoUpdate({
            target: keys.map((k) => (table as unknown as Record<string, SQLiteColumn>)[k]!),
            set: change.row,
          })
          .run();
        payload = change.row;
      } else if (change.op === 'patch') {
        key = change.key;
        // Without a local row the update would change nothing here, so anything that checks the
        // value and writes it again (the time-zone refresh) would loop forever.
        if (change.localDefaults) {
          tx.insert(table)
            .values({ ...change.localDefaults, ...change.key })
            .onConflictDoNothing()
            .run();
        }
        tx.update(table).set(change.values).where(whereKey(table, key)).run();
        payload = { ...change.key, ...change.values };
      } else {
        key = change.key;
        tx.delete(table).where(whereKey(table, key)).run();
        payload = change.key;
      }
      tx.insert(outbox)
        .values({
          client_id:
            change.entity === 'stock_events' ? String(payload.client_id ?? newId()) : newId(),
          entity: change.entity,
          entity_id: entityId(change.entity, key),
          op: change.op === 'delete' ? 'delete' : 'upsert',
          payload,
          created_at: nowIso(),
        })
        .run();
    }
  });
  const entities = [...new Set(changes.map((c) => c.entity))];
  listeners.forEach((listener) => listener(source, entities));
}
