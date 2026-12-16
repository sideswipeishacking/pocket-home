import { addDatabaseChangeListener } from 'expo-sqlite';
import { useEffect, useMemo, useState } from 'react';

import { getSqlite } from './client';

/**
 * Run a local query and re-run it whenever one of `tables` changes (expo-sqlite change
 * listener) or one of `deps` changes. Unlike drizzle's useLiveQuery this follows every table a
 * join reads. Queries are synchronous on purpose: the local data set is small and screens render
 * without a loading flash.
 */
export function useDbQuery<T>(
  query: () => T,
  tables: readonly string[],
  deps: readonly unknown[],
): T {
  getSqlite();
  const [version, setVersion] = useState(0);
  const tableKey = tables.join(',');

  useEffect(() => {
    const watched = new Set(tableKey.split(','));
    let timer: ReturnType<typeof setTimeout> | null = null;
    const subscription = addDatabaseChangeListener(({ tableName }) => {
      if (!watched.has(tableName) || timer) return;
      // Coalesce a burst of writes (one transaction touches many rows) into one re-run.
      timer = setTimeout(() => {
        timer = null;
        setVersion((v) => v + 1);
      }, 16);
    });
    return () => {
      if (timer) clearTimeout(timer);
      subscription.remove();
    };
  }, [tableKey]);

  // The query reads the database, which React can't see: it re-runs when the watched tables
  // change (version) or the caller's inputs change (deps), not when the closure's identity does.
  // Dates serialise to ISO strings, so a new `now` with the same value doesn't re-run the query.
  const depsKey = JSON.stringify(deps);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => query(), [version, depsKey]);
}
