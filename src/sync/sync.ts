/**
 * Online backup – how it works, in plain words:
 *
 *  • The phone is the boss. Everything is saved on the phone first, so the
 *    app works the same with or without internet.
 *  • Each saved record has a "dirty" mark until it has been copied online.
 *  • When there is internet, this file:
 *      1. DOWNLOADS anything newer from the online copy (e.g. a menu change
 *         made on the website or another phone), then
 *      2. UPLOADS everything with a dirty mark, and clears the marks.
 *  • If the same record was changed in two places, the newest change wins.
 *  • Photos are never uploaded.
 *
 * Where the data lives online:  shops/<SHOP CODE>/<kind>/<record id>
 * The shop code (like "PK7Q-M3XD-9TWA-HF2C") is the secret key: any phone or
 * browser that types it in sees the same shop. There are no accounts.
 *
 * Free-plan limits (per day): 50,000 reads, 20,000 writes. A busy stall with
 * 400 orders a day uses about 2% of that.
 */
import { Network } from '@capacitor/network';
import type { QueryConstraint } from 'firebase/firestore';
import { newShopCode, normaliseShopCode } from '../core/ids';
import type { BaseDoc, Collection } from '../core/types';
import { claimFreeBlock, registerDevice } from '../data/devices';
import { DATED, openStore } from '../data/store';
import { connectFirebase, firebaseConfigured } from './firebase';
import { isNative } from '../platform/device';

// Most important first: the licence, then what the counter needs to take orders (settings, menu,
// devices for token numbers); sales history last. A device that was just linked can work in seconds.
const COLLECTIONS: Collection[] = ['control', 'settings', 'counters', 'categories', 'optionGroups', 'items', 'devices', 'parties', 'stock', 'orders', 'ledger', 'moves', 'expenses', 'logs'];
const EARLY: Collection[] = ['control', 'settings', 'counters', 'categories', 'optionGroups', 'items', 'devices'];
const PUSH_BATCH = 400; // Firestore allows 500 writes per batch
const PULL_PAGE = 300;
const EVERY_MS = 3 * 60_000; // check every 3 minutes while the app is open

export type SyncStatus = 'not-configured' | 'off' | 'offline' | 'syncing' | 'ok' | 'error';

export interface SyncInfo {
  status: SyncStatus;
  shopCode: string | null;
  lastSyncAt: number | null;
  /** Records waiting to be uploaded. */
  pending: number;
  error: string | null;
}

interface SyncSettings {
  enabled: boolean;
  shopCode: string | null;
}

type Listener = (info: SyncInfo) => void;

class SyncEngine {
  info: SyncInfo = { status: firebaseConfigured ? 'off' : 'not-configured', shopCode: null, lastSyncAt: null, pending: 0, error: null };
  /** Called after a download changed something, so the app can reload the menu. */
  onPulled: (cols: Collection[]) => void = () => {};
  private listeners = new Set<Listener>();
  private settings: SyncSettings = { enabled: false, shopCode: null };
  private running: Promise<void> | null = null;
  private again = false;
  /** Linked while the first download failed: claim this device's token numbers after the first full sync. */
  private claimAfterSync = false;
  private soonTimer: ReturnType<typeof setTimeout> | null = null;
  private online = true;
  /** Newest time the server has stamped on anything we downloaded (catches a phone clock set back). */
  serverTime = 0;

  /** Read the saved settings and start the timers. Call once when the app starts. */
  async init(): Promise<void> {
    const db = await openStore();
    this.settings = (await db.getMeta<SyncSettings>('sync')) ?? { enabled: false, shopCode: null };
    const last = await db.getMeta<number>('lastSyncAt');
    this.set({ shopCode: this.settings.shopCode, lastSyncAt: last ?? null, pending: await db.dirtyCount() });

    try {
      this.online = (await Network.getStatus()).connected;
      Network.addListener('networkStatusChange', (s) => {
        this.online = s.connected;
        if (s.connected) this.syncNow();
        else if (this.settings.enabled) this.set({ status: 'offline' });
      });
    } catch {
      /* no network plugin (tests) */
    }
    setInterval(() => {
      if (document.visibilityState === 'visible') this.syncNow();
    }, EVERY_MS);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') this.syncNow();
    });
    if (this.settings.enabled) {
      await registerDevice(); // "last seen" once a day
      this.syncNow();
    } else this.set({ status: firebaseConfigured ? 'off' : 'not-configured' });
  }

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    fn(this.info);
    return () => this.listeners.delete(fn);
  }

  private set(patch: Partial<SyncInfo>) {
    this.info = { ...this.info, ...patch };
    for (const fn of this.listeners) fn(this.info);
  }

  /** Switch on with a brand-new shop code (the owner's first phone). */
  async enableNew(): Promise<string> {
    const code = newShopCode();
    const db = await openStore();
    await db.markAllDirty(); // everything on this phone needs uploading
    await registerDevice({ force: true }); // the first device keeps tokens 1, 2, 3…
    await this.save({ enabled: true, shopCode: code });
    await this.resetCursors(code);
    this.syncNow();
    return code;
  }

  /** Switch on with an existing shop code (a second phone, or the website). */
  /** `onLinked` runs as soon as the code is checked and saved – the download then carries on. */
  async join(input: string, onLinked?: () => void): Promise<string> {
    const code = normaliseShopCode(input);
    if (code.length !== 19) throw new Error('A shop code has 16 letters and numbers, like PK7Q-M3XD-9TWA-HF2C.');
    const { db, fs } = await connectFirebase();
    // Check the code is real before switching over.
    const probe = await withTimeout(fs.getDocs(fs.query(fs.collection(db, 'shops', code, 'settings'), fs.limit(1))), 15_000).catch((e) => {
      throw new Error(friendly(e));
    });
    if (probe.empty) throw new Error('No shop found with this code. Check the letters and try again.');
    const local = await openStore();
    // This phone takes the shop's menu and settings (its own sample menu is dropped),
    // but keeps its own sales and uploads them too.
    for (const col of COLLECTIONS) if (!DATED.includes(col)) await local.removeLocal(col);
    await local.markAllDirty();
    await this.save({ enabled: true, shopCode: code });
    await this.resetCursors(code);
    onLinked?.();
    await this.syncNow(); // also downloads the list of devices…
    if (this.info.status === 'ok') {
      await claimFreeBlock(); // …so this one can take the next free token numbers (501, 1001 …)
      await this.syncNow();
    } else {
      // Linked, but the first download didn't finish (slow internet): it carries on by itself,
      // and the token block is claimed after the first full download (see run()).
      this.claimAfterSync = true;
      await local.setMeta('sync-claim', true); // remembered across restarts
    }
    return code;
  }

  /** Stop syncing. Nothing is deleted, here or online. */
  async disable(): Promise<void> {
    await this.save({ enabled: false, shopCode: this.settings.shopCode });
    this.set({ status: 'off', error: null });
  }

  private async save(s: SyncSettings) {
    this.settings = s;
    await (await openStore()).setMeta('sync', s);
    this.set({ shopCode: s.shopCode });
  }

  private async resetCursors(code: string) {
    const db = await openStore();
    for (const col of COLLECTIONS) await db.setMeta(`pull:${code}:${col}`, 0);
  }

  /** Something changed here: sync in a few seconds (several quick changes = one sync). */
  soon(): void {
    void this.refreshPending();
    if (!this.settings.enabled) return;
    if (this.soonTimer) clearTimeout(this.soonTimer);
    this.soonTimer = setTimeout(() => this.syncNow(), 5000);
  }

  private async refreshPending() {
    this.set({ pending: await (await openStore()).dirtyCount() });
  }

  /** Sync right now (if switched on and online). Never throws. */
  syncNow(): Promise<void> {
    if (!this.settings.enabled || !this.settings.shopCode) return Promise.resolve();
    if (!this.online) {
      this.set({ status: 'offline' });
      return Promise.resolve();
    }
    if (this.running) {
      this.again = true; // run once more when the current one finishes
      return this.running;
    }
    this.running = (async () => {
      do {
        this.again = false;
        this.set({ status: 'syncing', error: null });
        try {
          await this.run(this.settings.shopCode!);
          if (this.claimAfterSync || (await (await openStore()).getMeta<boolean>('sync-claim'))) {
            this.claimAfterSync = false;
            await claimFreeBlock();
            await (await openStore()).setMeta('sync-claim', false);
            this.again = true;
          }
          const now = Date.now();
          await (await openStore()).setMeta('lastSyncAt', now);
          this.set({ status: 'ok', lastSyncAt: now, error: null });
        } catch (e) {
          const msg = friendly(e);
          this.set({ status: this.online ? 'error' : 'offline', error: msg });
          break;
        } finally {
          await this.refreshPending();
        }
      } while (this.again);
    })().finally(() => {
      this.running = null;
    });
    return this.running;
  }

  /** One full sync: download first (so we never overwrite newer online data), then upload. */
  private async run(code: string) {
    const { db: fdb, fs } = await connectFirebase();
    const local = await openStore();
    const changed: Collection[] = [];

    /* ── 1. Download ── */
    for (const col of COLLECTIONS) {
      const cursorKey = `pull:${code}:${col}`;
      const cursor = (await local.getMeta<number>(cursorKey)) ?? 0;
      let last: unknown = null;
      let newest = cursor;
      for (;;) {
        const parts: QueryConstraint[] = [fs.where('_srv', '>', fs.Timestamp.fromMillis(cursor)), fs.orderBy('_srv')];
        if (last) parts.push(fs.startAfter(last));
        parts.push(fs.limit(PULL_PAGE));
        const snap = await withTimeout(fs.getDocs(fs.query(fs.collection(fdb, 'shops', code, col), ...parts))).catch((e) => {
          throw Object.assign(e as object, { col });
        });
        const take: BaseDoc[] = [];
        for (const d of snap.docs) {
          const { _srv, ...data } = d.data() as BaseDoc & { _srv?: { toMillis(): number } };
          if (_srv) newest = Math.max(newest, _srv.toMillis());
          const mine = await local.get(col, data.id);
          if (!mine || data.updatedAt > mine.updatedAt) take.push(data);
        }
        if (take.length) {
          await local.putFromRemote(col, take);
          if (!changed.includes(col)) changed.push(col);
        }
        // Keep what came so far: if the internet drops on the next page, the next try starts here
        // (before, a slow first download began from zero every time and never finished).
        // Step back 1 second: a record written in the same millisecond is fetched again rather than missed.
        if (newest > cursor) await local.setMeta(cursorKey, newest - 1000);
        if (snap.size < PULL_PAGE) break;
        last = snap.docs[snap.docs.length - 1];
      }
      if (newest > this.serverTime) this.serverTime = newest;
      // Licence and menu: use them right away, before the long sales history comes in.
      if (EARLY.includes(col) && changed.includes(col)) this.onPulled([col]);
    }
    const rest = changed.filter((c) => !EARLY.includes(c));
    if (rest.length) this.onPulled(rest);

    /* ── 2. Upload ── */
    for (;;) {
      const dirty = await local.dirty(PUSH_BATCH);
      if (!dirty.length) break;
      const ref = (col: Collection, id: string) => fs.doc(fdb, 'shops', code, col, id);
      const refusedNow: { col: Collection; id: string }[] = [];
      try {
        const batch = fs.writeBatch(fdb);
        for (const { col, doc } of dirty) batch.set(ref(col, doc.id), { ...doc, _srv: fs.serverTimestamp() });
        await withTimeout(batch.commit());
      } catch (e) {
        // The security rules refuse to overwrite a NEWER online record with an older one.
        // Then the whole batch fails, so send one by one and fetch the newer copy for the refused ones.
        if (!isPermission(e)) throw e;
        for (const { col, doc } of dirty) {
          try {
            await withTimeout(fs.setDoc(ref(col, doc.id), { ...doc, _srv: fs.serverTimestamp() }));
          } catch (err) {
            if (!isPermission(err)) throw err;
            const remote = await withTimeout(fs.getDoc(ref(col, doc.id)));
            if (!remote.exists()) {
              // Not an older copy: the rules refuse this kind of record. Keep it waiting (never lose it) and say which.
              refusedNow.push({ col, id: doc.id });
              continue;
            }
            const { _srv, ...data } = remote.data() as BaseDoc & { _srv?: unknown };
            void _srv;
            await local.putFromRemote(col, [data]);
            this.onPulled([col]);
          }
        }
      }
      const ok = dirty.filter((d) => !refusedNow.some((r) => r.col === d.col && r.id === d.doc.id));
      await local.markClean(ok.map((d) => ({ col: d.col, id: d.doc.id, updatedAt: d.doc.updatedAt })));
      if (refusedNow.length) throw Object.assign(new Error('refused'), { code: 'permission-denied', col: refusedNow[0].col });
      if (dirty.length < PUSH_BATCH) break;
    }
  }
}

function isPermission(e: unknown): boolean {
  return (e as { code?: string })?.code === 'permission-denied';
}

/** Firestore waits forever when the internet drops halfway; give up after 25 s and try later. */
function withTimeout<T>(p: Promise<T>, ms = 25_000): Promise<T> {
  return Promise.race([p, new Promise<T>((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
}

function friendly(e: unknown): string {
  const code = (e as { code?: string })?.code ?? '';
  const msg = String((e as Error)?.message ?? e);
  if (msg === 'timeout' || code === 'unavailable')
    return isNative ? 'The internet is too slow right now. Will try again.' : 'Can’t reach the online backup from this browser right now (slow internet, or an ad-blocker / VPN blocking Google). Will try again.';
  if (code === 'permission-denied') {
    const col = (e as { col?: string })?.col;
    return `Firebase refused the data${col ? ` (${col})` : ''}. Publish the latest security rules – firebase/firestore.rules (see README).`;
  }
  if (code.startsWith('auth/')) return 'Could not sign in to Firebase. Is "Anonymous" sign-in switched on? (see README)';
  if (code === 'resource-exhausted') return 'Today\'s free Firebase limit is used up. It resets tomorrow; nothing is lost.';
  return msg;
}

/** The one sync engine for the whole app. */
export const sync = new SyncEngine();
