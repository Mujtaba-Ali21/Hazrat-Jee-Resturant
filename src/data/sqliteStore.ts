/**
 * Local database for the Android and iPhone apps: SQLite.
 * (See store.ts for what each function does.)
 */
import { BRAND } from '../brand';
import { CapacitorSQLite, SQLiteConnection, type SQLiteDBConnection } from '@capacitor-community/sqlite';
import type { BaseDoc, Collection } from '../core/types';
import { dayOf, type DirtyDoc, type Store } from './store';

const DB_NAME = BRAND.db;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS docs (
  col TEXT NOT NULL,
  id TEXT NOT NULL,
  day TEXT,
  updatedAt INTEGER NOT NULL,
  dirty INTEGER NOT NULL DEFAULT 1,
  data TEXT NOT NULL,
  PRIMARY KEY (col, id)
);
CREATE INDEX IF NOT EXISTS docs_col_day ON docs (col, day);
CREATE INDEX IF NOT EXISTS docs_dirty ON docs (dirty);
CREATE TABLE IF NOT EXISTS meta (
  key TEXT PRIMARY KEY NOT NULL,
  value TEXT NOT NULL
);
`;

export async function createSqliteStore(): Promise<Store> {
  const sqlite = new SQLiteConnection(CapacitorSQLite);
  // Reuse the connection if the app was reloaded while running (avoids "connection already exists").
  const consistent = (await sqlite.checkConnectionsConsistency()).result;
  const exists = (await sqlite.isConnection(DB_NAME, false)).result;
  const db: SQLiteDBConnection =
    consistent && exists
      ? await sqlite.retrieveConnection(DB_NAME, false)
      : await sqlite.createConnection(DB_NAME, false, 'no-encryption', 1, false);
  await db.open();
  await db.execute(SCHEMA);

  const rows = async (sql: string, values: unknown[] = []) => (await db.query(sql, values)).values ?? [];
  const parse = <T>(r: { data: string }) => JSON.parse(r.data) as T;

  const upsert = (col: Collection, d: BaseDoc, dirty: 0 | 1) => ({
    statement: 'INSERT OR REPLACE INTO docs (col, id, day, updatedAt, dirty, data) VALUES (?, ?, ?, ?, ?, ?)',
    values: [col, d.id, dayOf(col, d), d.updatedAt, dirty, JSON.stringify(d)],
  });

  const store: Store = {
    async all<T extends BaseDoc>(col: Collection) {
      return (await rows('SELECT data FROM docs WHERE col = ?', [col])).map((r) => parse<T>(r)).filter((d) => !d.deleted);
    },

    async get<T extends BaseDoc>(col: Collection, id: string) {
      const r = await rows('SELECT data FROM docs WHERE col = ? AND id = ?', [col, id]);
      return r[0] ? parse<T>(r[0]) : undefined;
    },

    async put(col, docs, opts) {
      if (!docs.length) return;
      const now = Date.now();
      const set = docs.map((d) => upsert(col, opts?.keepTime ? d : { ...d, updatedAt: now }, 1));
      await db.executeSet(set, true);
    },

    async putFromRemote(col, docs) {
      if (!docs.length) return;
      await db.executeSet(docs.map((d) => upsert(col, d, 0)), true);
    },

    async ordersBetween<T extends BaseDoc>(from: string, to: string) {
      const r = await rows("SELECT data FROM docs WHERE col = 'orders' AND day >= ? AND day <= ?", [from, to]);
      return r.map((x) => parse<T>(x)).filter((d) => !d.deleted);
    },
    async between<T extends BaseDoc>(col: Collection, from: string, to: string) {
      const r = await rows('SELECT data FROM docs WHERE col = ? AND day >= ? AND day <= ?', [col, from, to]);
      return r.map((x) => parse<T>(x)).filter((d) => !d.deleted);
    },

    async dirty(limit) {
      const r = await rows('SELECT col, data FROM docs WHERE dirty = 1 LIMIT ?', [limit]);
      return r.map((x): DirtyDoc => ({ col: x.col as Collection, doc: parse<BaseDoc>(x) }));
    },

    async dirtyCount() {
      const r = await rows('SELECT COUNT(*) AS n FROM docs WHERE dirty = 1');
      return Number(r[0]?.n ?? 0);
    },

    async markClean(items) {
      if (!items.length) return;
      await db.executeSet(
        items.map((i) => ({
          statement: 'UPDATE docs SET dirty = 0 WHERE col = ? AND id = ? AND updatedAt = ?',
          values: [i.col, i.id, i.updatedAt],
        })),
        true,
      );
    },

    async markAllDirty() {
      await db.run('UPDATE docs SET dirty = 1', []);
    },

    async clearAll() {
      await db.execute('DELETE FROM docs;');
    },

    async removeLocal(col) {
      await db.run('DELETE FROM docs WHERE col = ?', [col]);
    },

    async getMeta<T>(key: string) {
      const r = await rows('SELECT value FROM meta WHERE key = ?', [key]);
      return r[0] ? (JSON.parse(r[0].value) as T) : undefined;
    },

    async setMeta(key, value) {
      await db.run('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)', [key, JSON.stringify(value)]);
    },

    async allMeta() {
      const r = await rows('SELECT key, value FROM meta');
      return Object.fromEntries(r.map((x) => [x.key, JSON.parse(x.value)]));
    },
  };
  return store;
}
