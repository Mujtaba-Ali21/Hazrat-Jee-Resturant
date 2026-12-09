/**
 * The local database – "the notebook inside the phone".
 *
 * Every record lives in one table called `docs`:
 *
 *   col        which kind of record ('items', 'orders', …)
 *   id         the record's id
 *   day        business day (orders only) so we can quickly load one day / a range
 *   updatedAt  last change time (used by sync: newest wins)
 *   dirty      1 = changed here and not yet copied to the online backup
 *   data       the record itself, as JSON text
 *
 * plus a small `meta` table for single values (token counters, printer
 * settings, the shop code…). Meta values stay on this phone only.
 *
 * Two versions of this database exist, with the same functions:
 *   • Android / iPhone  → SQLite (sqliteStore.ts). The phone never wipes it.
 *   • Website           → the browser's IndexedDB (webStore.ts).
 * `openStore()` picks the right one.
 */
import { Capacitor } from '@capacitor/core';
import type { BaseDoc, Collection } from '../core/types';

export interface DirtyDoc {
  col: Collection;
  doc: BaseDoc;
}

export interface Store {
  /** Every (non-deleted) record of a collection. Used for small ones: menu, settings. */
  all<T extends BaseDoc>(col: Collection): Promise<T[]>;
  get<T extends BaseDoc>(col: Collection, id: string): Promise<T | undefined>;
  /**
   * Save records changed on this phone. Sets updatedAt to now (unless keepTime)
   * and marks them dirty so sync copies them online.
   */
  put(col: Collection, docs: BaseDoc[], opts?: { keepTime?: boolean }): Promise<void>;
  /** Save records that came FROM the online backup (not dirty – nothing to send back). */
  putFromRemote(col: Collection, docs: BaseDoc[]): Promise<void>;
  /** Orders whose business day is between `from` and `to` (both included). */
  ordersBetween<T extends BaseDoc>(from: string, to: string): Promise<T[]>;
  /** Records of a dated collection (orders, moves, expenses, logs) between two days. */
  between<T extends BaseDoc>(col: Collection, from: string, to: string): Promise<T[]>;
  /** Up to `limit` records waiting to be copied online. */
  dirty(limit: number): Promise<DirtyDoc[]>;
  dirtyCount(): Promise<number>;
  /** Mark records as copied – but only if they weren't changed again meanwhile. */
  markClean(items: { col: Collection; id: string; updatedAt: number }[]): Promise<void>;
  /** Mark everything dirty (when online backup is switched on for the first time). */
  markAllDirty(): Promise<void>;
  /** Remove everything (used when restoring a backup file). */
  clearAll(): Promise<void>;
  /** Forget one collection on this phone only (nothing is sent online). */
  removeLocal(col: Collection): Promise<void>;

  getMeta<T>(key: string): Promise<T | undefined>;
  setMeta<T>(key: string, value: T): Promise<void>;
  allMeta(): Promise<Record<string, unknown>>;
}

let current: Store | null = null;

/** Open the database once and reuse it. */
export async function openStore(): Promise<Store> {
  if (current) return current;
  if (Capacitor.isNativePlatform()) {
    const { createSqliteStore } = await import('./sqliteStore');
    current = await createSqliteStore();
  } else {
    const { createWebStore } = await import('./webStore');
    current = await createWebStore();
  }
  return current;
}

/** Records keep the business day in a column so a day's orders load fast. */
export const DATED: Collection[] = ['orders', 'moves', 'expenses', 'logs', 'ledger'];
export function dayOf(col: Collection, doc: BaseDoc): string | null {
  return DATED.includes(col) ? ((doc as unknown as { day?: string }).day ?? null) : null;
}
