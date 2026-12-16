/** Export everything stored on this device as one JSON file, through the system share sheet. */
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

import { getDb } from '@/db/client';
import { syncedTables } from '@/db/schema';
import type { SQLiteTable } from 'drizzle-orm/sqlite-core';

export async function exportLocalData(): Promise<'shared' | 'unavailable'> {
  const db = getDb();
  const data: Record<string, unknown[]> = {};
  for (const [name, table] of Object.entries(syncedTables))
    data[name] = db
      .select()
      .from(table as SQLiteTable)
      .all();
  const stamp = new Date().toISOString().slice(0, 10);
  const file = new File(Paths.cache, `pocket-home-export-${stamp}.json`);
  if (file.exists) file.delete();
  file.create();
  file.write(
    JSON.stringify(
      { app: 'Pocket Home', exported_at: new Date().toISOString(), version: 1, data },
      null,
      2,
    ),
  );
  if (!(await Sharing.isAvailableAsync())) return 'unavailable';
  await Sharing.shareAsync(file.uri, {
    mimeType: 'application/json',
    dialogTitle: 'Export Pocket Home data',
    UTI: 'public.json',
  });
  return 'shared';
}
