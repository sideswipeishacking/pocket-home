import { addDatabaseChangeListener } from 'expo-sqlite';
import { useEffect, useEffectEvent, useState } from 'react';

import { getSqlite } from './client';

/**
 * One native change listener for the whole app. SQLite reports every changed row, so a sync that
 * rewrites a few hundred rows would otherwise wake every mounted query hundreds of times. Here the
 * table names are collected for one frame and each interested hook is told once.
 */
const watchers = new Map<string, Set<() => void>>();
const changed = new Set<string>();
let flushTimer: ReturnType<typeof setTimeout> | null = null;
let listening = false;

function flush() {
  flushTimer = null;
  const wake = new Set<() => void>();
  for (const table of changed) watchers.get(table)?.forEach((fn) => wake.add(fn));
  changed.clear();
  wake.forEach((fn) => fn());
}

function watch(tables: readonly string[], fn: () => void): () => void {
  if (!listening) {
    listening = true;
    addDatabaseChangeListener(({ tableName }) => {
      if (!watchers.has(tableName)) return;
      changed.add(tableName);
      flushTimer ??= setTimeout(flush, 16);
    });
  }
  for (const table of tables) {
    let set = watchers.get(table);
    if (!set) watchers.set(table, (set = new Set()));
    set.add(fn);
  }
  return () => {
    for (const table of tables) {
      const set = watchers.get(table);
      set?.delete(fn);
      if (set && set.size === 0) watchers.delete(table);
    }
  };
}

/** Structural equality for query results: plain data, arrays, Dates, Maps and Sets. */
export function sameData(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (a instanceof Date || b instanceof Date) {
    return a instanceof Date && b instanceof Date && a.getTime() === b.getTime();
  }
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i += 1) if (!sameData(a[i], b[i])) return false;
    return true;
  }
  if (a instanceof Map || b instanceof Map) {
    if (!(a instanceof Map) || !(b instanceof Map) || a.size !== b.size) return false;
    for (const [key, value] of a) if (!b.has(key) || !sameData(value, b.get(key))) return false;
    return true;
  }
  if (a instanceof Set || b instanceof Set) {
    if (!(a instanceof Set) || !(b instanceof Set) || a.size !== b.size) return false;
    for (const value of a) if (!b.has(value)) return false;
    return true;
  }
  if (Object.getPrototypeOf(a) !== Object.getPrototypeOf(b)) return false;
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;
  const objA = a as Record<string, unknown>;
  const objB = b as Record<string, unknown>;
  for (const key of keysA) {
    if (!Object.prototype.hasOwnProperty.call(objB, key) || !sameData(objA[key], objB[key])) {
      return false;
    }
  }
  return true;
}

/**
 * Run a local query and re-run it whenever one of `tables` changes or one of `deps` changes.
 * Unlike drizzle's useLiveQuery this follows every table a join reads. Queries are synchronous on
 * purpose: the local data set is small and screens render without a loading flash.
 *
 * A re-run that returns the same data keeps the previous result (same identity) and doesn't
 * re-render, so a sync that changes nothing leaves the screens alone.
 */
export function useDbQuery<T>(
  query: () => T,
  tables: readonly string[],
  deps: readonly unknown[],
): T {
  getSqlite();
  // Dates serialise to ISO strings, so a new `now` with the same value doesn't re-run the query.
  const depsKey = JSON.stringify(deps);
  const tableKey = tables.join(',');
  const [state, setState] = useState(() => ({ key: depsKey, value: query() }));

  let current = state;
  if (state.key !== depsKey) {
    // The caller's inputs changed: derive the new result during render (no extra pass).
    const value = query();
    current = { key: depsKey, value: sameData(state.value, value) ? state.value : value };
    setState(current);
  }

  const rerun = useEffectEvent(() => {
    const value = query();
    setState((s) => (sameData(s.value, value) ? s : { key: s.key, value }));
  });

  useEffect(() => watch(tableKey.split(','), () => rerun()), [tableKey]);

  return current.value;
}
