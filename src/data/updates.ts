/**
 * App updates over the internet – no new APK needed.
 *
 * The app is two parts:
 *   • the native shell (the APK / iPhone app): Bluetooth, USB, the database…
 *   • the web code inside it (all screens, slips, reports – everything we change)
 * Vyranium publishes a new web code ("bundle") with `node vyr.mjs release`.
 * Every device looks for it when it starts, every 30 minutes, when WiFi / internet
 * comes back and when the app comes to the front. It downloads quietly; the new
 * version starts the next time the app is opened (or at once with "Restart now").
 *
 * Safe by design:
 *   • The update notice is SIGNED with Vyranium's private key (same key as the
 *     licence codes). A notice that isn't signed by Vyranium is ignored, so nobody
 *     else can push code to the shops – not even someone who controls the website.
 *   • The notice holds the bundle's SHA-256 fingerprint; the download is thrown
 *     away if a single byte differs.
 *   • If a new version fails to start, the phone goes back to the last good one
 *     by itself (it must report "ready" within 15 seconds).
 *   • The shop's data (orders, menu, settings, printer) is in the database on the
 *     phone, not in the code – an update never touches it.
 *   • A bundle that needs a newer native shell (min) is not installed; the screen
 *     says a new APK is needed instead.
 *
 * Where notices come from (whichever comes first):
 *   1. the update feed – VITE_UPDATE_URL, e.g. https://<project>.web.app/updates/latest.txt
 *   2. the shop's own sync – control/update (written by `vyr release --push`
 *      or, later, the Vyranium dashboard); a device that got it shares it.
 */
import { Capacitor } from '@capacitor/core';
import { BRAND } from '../brand';
import { LICENCE } from '../config/licence';
import { verifyCode, type LicencePayload } from '../core/licence';
import type { ControlDoc } from '../core/types';
import { openStore } from './store';

export const UPDATE_PRODUCT = 'vyr-update';
export const UPDATE_URL = (import.meta.env.VITE_UPDATE_URL as string | undefined) ?? '';

/** What a signed update notice says. */
export interface UpdateNotice extends LicencePayload {
  /** Native app id it is for (com.vyranium.hazratjee). */
  app: string;
  /** Version of the web code, e.g. "2.0.3". */
  v: string;
  /** Where the bundle zip is. */
  url: string;
  /** SHA-256 of the zip, hex. */
  sha: string;
  /** Size in bytes (for the screen). */
  size?: number;
  /** Lowest native app version this bundle works with. */
  min?: string;
  /** What changed, English / Urdu. */
  note?: string;
  noteUr?: string;
  /** Only for these shops (licence ids). Empty = every shop on this app. */
  shops?: string[];
}

/** "2.0.10" > "2.0.9" */
export function newer(a: string, b: string): boolean {
  const pa = a.split(/[.-]/).map((x) => parseInt(x, 10) || 0);
  const pb = b.split(/[.-]/).map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) > (pb[i] ?? 0);
  }
  return false;
}

/** Check a notice: signed by Vyranium, for this app, (for this shop), newer than what runs now. */
export async function readNotice(raw: string, current: string, shopId?: string): Promise<UpdateNotice | null> {
  const p = (await verifyCode(raw, LICENCE.publicKey, UPDATE_PRODUCT)) as UpdateNotice | null;
  if (!p || p.app !== BRAND.appId || typeof p.url !== 'string' || !/^[0-9a-f]{64}$/i.test(p.sha ?? '')) return null;
  if (p.shops?.length && (!shopId || !p.shops.includes(shopId))) return null;
  if (!newer(p.v, current)) return null;
  return p;
}

export type UpdateState =
  | { state: 'idle' }
  | { state: 'checking' }
  | { state: 'downloading'; version: string; notes?: string }
  | { state: 'ready'; version: string; notes?: string }
  | { state: 'needs-app'; version: string; notes?: string }
  | { state: 'error'; error: string };

/** Look for a notice in the feed and in sync. Returns the best (newest) valid one. */
export async function findUpdate(current: string, shopId?: string): Promise<{ notice: UpdateNotice; raw: string } | null> {
  const found: { notice: UpdateNotice; raw: string }[] = [];
  // 1. The feed
  if (UPDATE_URL && typeof fetch === 'function') {
    try {
      const res = await fetch(`${UPDATE_URL}${UPDATE_URL.includes('?') ? '&' : '?'}t=${Date.now()}`, { cache: 'no-store' });
      if (res.ok) {
        const raw = (await res.text()).trim();
        const n = await readNotice(raw, current, shopId);
        if (n) found.push({ notice: n, raw });
      }
    } catch {
      /* offline – try again later */
    }
  }
  // 2. The shop's sync
  try {
    const doc = await (await openStore()).get<ControlDoc>('control', 'update');
    if (doc?.code) {
      const n = await readNotice(doc.code, current, shopId);
      if (n) found.push({ notice: n, raw: doc.code });
    }
  } catch {
    /* no sync yet */
  }
  found.sort((a, b) => (newer(a.notice.v, b.notice.v) ? -1 : 1));
  return found[0] ?? null;
}

/** Share a notice with the other devices of the shop (through sync). */
export async function shareNotice(raw: string, notice: UpdateNotice): Promise<void> {
  const db = await openStore();
  const cur = await db.get<ControlDoc>('control', 'update');
  if (cur && cur.i >= notice.i) return;
  await db.put('control', [{ id: 'update', updatedAt: Date.now(), code: raw, i: notice.i } as ControlDoc]);
}

/** Native only: the version of the installed app (APK / iPhone build). */
export async function nativeVersion(): Promise<string> {
  try {
    const { App } = await import('@capacitor/app');
    return (await App.getInfo()).version;
  } catch {
    return '0';
  }
}

/**
 * Download and stage an update (native apps). Returns the new state.
 * The bundle starts the next time the app opens; `applyNow()` restarts at once.
 */
export async function downloadUpdate(n: UpdateNotice): Promise<UpdateState> {
  if (!Capacitor.isNativePlatform()) return { state: 'idle' };
  if (n.min && newer(n.min, await nativeVersion())) return { state: 'needs-app', version: n.v, notes: n.note };
  const { CapacitorUpdater } = await import('@capgo/capacitor-updater');
  // Already downloaded earlier?
  const list = await CapacitorUpdater.list().catch(() => ({ bundles: [] as { id: string; version: string; status: string }[] }));
  let bundle = list.bundles.find((b) => b.version === n.v && b.status !== 'error');
  if (!bundle) bundle = await CapacitorUpdater.download({ url: n.url, version: n.v, checksum: n.sha.toLowerCase() });
  await CapacitorUpdater.next({ id: bundle.id });
  await (await openStore()).setMeta('updateReady', { id: bundle.id, v: n.v, n: n.note, nu: n.noteUr });
  return { state: 'ready', version: n.v, notes: n.note };
}

/** Restart into the downloaded version now (only call when no order is open). */
export async function applyNow(): Promise<void> {
  const ready = await (await openStore()).getMeta<{ id: string }>('updateReady');
  if (!ready || !Capacitor.isNativePlatform()) return;
  const { CapacitorUpdater } = await import('@capgo/capacitor-updater');
  await CapacitorUpdater.set({ id: ready.id });
}

/** Tell the updater this version started fine (otherwise it rolls back to the last good one). */
export async function markStarted(): Promise<{ version: string; previous?: string } | null> {
  if (!Capacitor.isNativePlatform()) return null;
  try {
    const { CapacitorUpdater } = await import('@capgo/capacitor-updater');
    await CapacitorUpdater.notifyAppReady();
    const db = await openStore();
    const ready = await db.getMeta<{ v: string }>('updateReady');
    const cur = await CapacitorUpdater.current();
    if (ready && cur.bundle.version === ready.v) {
      await db.setMeta('updateReady', null);
      return { version: ready.v };
    }
  } catch {
    /* plugin missing in an old APK – nothing to do */
  }
  return null;
}

/** Go back to the version that came with the APK (Settings → App updates → "Undo updates"). */
export async function resetToBuiltIn(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  const { CapacitorUpdater } = await import('@capgo/capacitor-updater');
  await CapacitorUpdater.reset({ toLastSuccessful: false });
}

export const supported = () => Capacitor.isNativePlatform();
