import { drizzle } from 'drizzle-orm/expo-sqlite';
import { openDatabaseSync, type SQLiteDatabase } from 'expo-sqlite';

import { migrate } from './migrations';
import * as schema from './schema';

/** One database file for the app; the Android widget task opens the same one. */
export const DATABASE_NAME = 'pockethome.db';

let sqlite: SQLiteDatabase | null = null;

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
