/**
 * Local database for the website: the browser's IndexedDB (through the Dexie library).
 * Same functions as the SQLite version – see store.ts.
 *
 * Note: browsers may clear website storage when the device is very low on space.
 * We ask the browser to keep it ("persistent storage"), and the online backup /
 * backup file protect against loss. The phone apps use SQLite, which isn't cleared.
 */
import { BRAND } from '../brand';
import Dexie, { type Table } from 'dexie';
import type { BaseDoc, Collection } from '../core/types';
import { dayOf, type DirtyDoc, type Store } from './store';

interface Row {
  col: Collection;
  id: string;
  day: string; // '' when not an order (IndexedDB can't index empty values)
  updatedAt: number;
  dirty: 0 | 1;
  data: BaseDoc;
}

class PosDb extends Dexie {
  docs!: Table<Row, [string, string]>;
  meta!: Table<{ key: string; value: unknown }, string>;
  photos!: Table<{ id: string; blob: Blob }, string>;

  constructor() {
    super(BRAND.db);
    this.version(1).stores({
      docs: '[col+id], [col+day], dirty',
      meta: 'key',
      photos: 'id',
    });
  }
}

async function rangeOf<T extends BaseDoc>(col: Collection, from: string, to: string): Promise<T[]> {
  const rows = await webDb.docs.where('[col+day]').between([col, from], [col, to], true, true).toArray();
  return rows.map((r) => r.data as T).filter((d) => !d.deleted);
}

export const webDb = new PosDb();

export async function createWebStore(): Promise<Store> {
  await webDb.open();
  // Ask the browser not to clear our data when space is low (it may say no; that's fine).
  try {
    await navigator.storage?.persist?.();
  } catch {
    /* not supported */
  }

  const toRow = (col: Collection, d: BaseDoc, dirty: 0 | 1): Row => ({
    col, id: d.id, day: dayOf(col, d) ?? '', updatedAt: d.updatedAt, dirty, data: d,
  });

  return {
    async all<T extends BaseDoc>(col: Collection) {
      const rows = await webDb.docs.where('[col+id]').between([col, Dexie.minKey], [col, Dexie.maxKey]).toArray();
      return rows.map((r) => r.data as T).filter((d) => !d.deleted);
    },

    async get<T extends BaseDoc>(col: Collection, id: string) {
      return (await webDb.docs.get([col, id]))?.data as T | undefined;
    },

    async put(col, docs, opts) {
      const now = Date.now();
      await webDb.docs.bulkPut(docs.map((d) => toRow(col, opts?.keepTime ? d : { ...d, updatedAt: now }, 1)));
    },

    async putFromRemote(col, docs) {
      await webDb.docs.bulkPut(docs.map((d) => toRow(col, d, 0)));
    },

    async ordersBetween<T extends BaseDoc>(from: string, to: string) {
      return rangeOf<T>('orders', from, to);
    },
    async between<T extends BaseDoc>(col: Collection, from: string, to: string) {
      return rangeOf<T>(col, from, to);
    },

    async dirty(limit) {
      const rows = await webDb.docs.where('dirty').equals(1).limit(limit).toArray();
      return rows.map((r): DirtyDoc => ({ col: r.col, doc: r.data }));
    },

    async dirtyCount() {
      return webDb.docs.where('dirty').equals(1).count();
    },

    async markClean(items) {
      await webDb.transaction('rw', webDb.docs, async () => {
        for (const i of items) {
          const row = await webDb.docs.get([i.col, i.id]);
          if (row && row.updatedAt === i.updatedAt) await webDb.docs.update([i.col, i.id], { dirty: 0 });
        }
      });
    },

    async markAllDirty() {
      await webDb.docs.toCollection().modify({ dirty: 1 });
    },

    async clearAll() {
      await webDb.docs.clear();
    },

    async removeLocal(col) {
      await webDb.docs.where('[col+id]').between([col, Dexie.minKey], [col, Dexie.maxKey]).delete();
    },

    async getMeta<T>(key: string) {
      return (await webDb.meta.get(key))?.value as T | undefined;
    },

    async setMeta(key, value) {
      await webDb.meta.put({ key, value });
    },

    async allMeta() {
      const rows = await webDb.meta.toArray();
      return Object.fromEntries(rows.map((r) => [r.key, r.value]));
    },
  };
}
