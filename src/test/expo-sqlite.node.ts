/**
 * Jest stand-in for expo-sqlite's synchronous API, backed by Node's built-in SQLite, so tests run
 * the real drizzle queries, migrations, repos and outbox against a real (in-memory) database.
 * Mapped in jest.config.js for the unit project only. Covers what the app uses: openDatabaseSync,
 * prepareSync/executeSync (drizzle), execSync, getFirstSync, getAllSync, runSync,
 * withTransactionSync and the change listener.
 */
import { DatabaseSync, type StatementSync } from 'node:sqlite';

type ChangeEvent = {
  databaseName: string;
  databaseFilePath: string;
  tableName: string;
  rowId: number;
};
type Listener = (event: ChangeEvent) => void;
type Param = null | number | bigint | string | Uint8Array;

const listeners = new Set<Listener>();

function writtenTable(sql: string): string | null {
  const m =
    /^\s*(?:insert(?:\s+or\s+\w+)?\s+into|replace\s+into|update(?:\s+or\s+\w+)?|delete\s+from)\s+["`[]?(\w+)/i.exec(
      sql,
    );
  return m?.[1] ?? null;
}

function bindable(params: unknown[]): Param[] {
  return params.map((p) => {
    if (p === undefined || p === null) return null;
    if (typeof p === 'boolean') return p ? 1 : 0;
    if (typeof p === 'number' || typeof p === 'bigint' || typeof p === 'string') return p;
    if (p instanceof Uint8Array) return p;
    return JSON.stringify(p);
  });
}

const isReader = (sql: string) =>
  /^\s*(select|with|values|pragma\s+\w+\s*;?\s*$)/i.test(sql) || /\breturning\b/i.test(sql);

class Result<T> {
  constructor(
    readonly changes: number,
    readonly lastInsertRowId: number,
    private readonly rows: T[],
  ) {}
  getAllSync(): T[] {
    return this.rows;
  }
  getFirstSync(): T | null {
    return this.rows[0] ?? null;
  }
}

class Statement {
  constructor(
    private readonly owner: FakeDatabase,
    private readonly sql: string,
    private readonly stmt: StatementSync,
  ) {}

  executeSync<T = Record<string, unknown>>(params: unknown[] = []): Result<T> {
    const args = bindable(params);
    if (isReader(this.sql)) {
      const rows = this.stmt.all(...args).map((r) => ({ ...r }) as T);
      this.owner.notify(this.sql);
      return new Result(0, 0, rows);
    }
    const r = this.stmt.run(...args);
    if (Number(r.changes) > 0) this.owner.notify(this.sql);
    return new Result<T>(Number(r.changes), Number(r.lastInsertRowid), []);
  }

  executeForRawResultSync(params: unknown[] = []): Result<unknown[]> {
    this.stmt.setReturnArrays(true);
    try {
      const rows = this.stmt.all(...bindable(params)) as unknown as unknown[][];
      this.owner.notify(this.sql);
      return new Result(0, 0, rows);
    } finally {
      this.stmt.setReturnArrays(false);
    }
  }

  finalizeSync(): void {}
}

class FakeDatabase {
  readonly databaseName: string;
  private readonly db = new DatabaseSync(':memory:');

  constructor(name: string) {
    this.databaseName = name;
  }

  notify(sql: string) {
    const table = writtenTable(sql);
    if (!table) return;
    for (const l of [...listeners])
      l({
        databaseName: this.databaseName,
        databaseFilePath: ':memory:',
        tableName: table,
        rowId: 0,
      });
  }

  prepareSync(sql: string): Statement {
    return new Statement(this, sql, this.db.prepare(sql));
  }
  execSync(sql: string): void {
    this.db.exec(sql);
  }
  getFirstSync<T>(sql: string, ...params: unknown[]): T | null {
    return this.prepareSync(sql).executeSync<T>(params.flat()).getFirstSync();
  }
  getAllSync<T>(sql: string, ...params: unknown[]): T[] {
    return this.prepareSync(sql).executeSync<T>(params.flat()).getAllSync();
  }
  runSync(sql: string, ...params: unknown[]) {
    const r = this.prepareSync(sql).executeSync(params.flat());
    return { changes: r.changes, lastInsertRowId: r.lastInsertRowId };
  }
  withTransactionSync(task: () => void): void {
    this.db.exec('begin');
    try {
      task();
      this.db.exec('commit');
    } catch (e) {
      this.db.exec('rollback');
      throw e;
    }
  }
  closeSync(): void {
    this.db.close();
  }
}

export function openDatabaseSync(name: string): FakeDatabase {
  return new FakeDatabase(name);
}

export function addDatabaseChangeListener(listener: Listener) {
  listeners.add(listener);
  return { remove: () => listeners.delete(listener) };
}

export type SQLiteDatabase = FakeDatabase;
