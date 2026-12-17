import { drizzle } from 'drizzle-orm/expo-sqlite';
import { openDatabaseAsync, openDatabaseSync, type SQLiteDatabase } from 'expo-sqlite';
import { Platform } from 'react-native';

import { migrate } from './migrations';
import * as schema from './schema';

/** One database file for the app; the Android widget task opens the same one. */
export const DATABASE_NAME = 'pockethome.db';

let sqlite: SQLiteDatabase | null = null;
let ready: Promise<void> | null = null;

/**
 * Resolves once synchronous database calls can run. On the web, SQLite lives in a worker that
 * loads asynchronously, and synchronous calls throw until it has; on phones it is immediate.
 */
export function prepareDatabase(): Promise<void> {
  if (Platform.OS !== 'web' || sqlite) return Promise.resolve();
  ready ??= openDatabaseAsync(DATABASE_NAME, { enableChangeListener: true }).then(() => undefined);
  return ready;
}

export function getSqlite(): SQLiteDatabase {
  if (!sqlite) {
    sqlite = openDatabaseSync(DATABASE_NAME, { enableChangeListener: true });
    sqlite.execSync('pragma journal_mode = wal; pragma foreign_keys = off;');
    migrate(sqlite);
  }
  return sqlite;
}

let instance: ReturnType<typeof drizzle<typeof schema>> | null = null;

export function getDb() {
  if (!instance) instance = drizzle(getSqlite(), { schema });
  return instance;
}

export type Db = ReturnType<typeof getDb>;
