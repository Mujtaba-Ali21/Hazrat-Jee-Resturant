/**
 * LICENCE PROTECTION – one licence works for ONE shop.
 *
 * The first time a licence (say HJ-01) is used with internet, it is written online as
 * belonging to this shop: licences/HJ-01 = { shop: <fingerprint of the shop code> }. That record can be
 * created once and never moved (the security rules refuse it), so:
 *
 *   • another phone/tablet of the SAME shop (linked with the shop code) – works;
 *   • someone who copies the code onto a device of another shop, or the owner who sets
 *     up a second, unlinked shop with it – the app sees "this licence belongs to another
 *     shop" and falls back to the demo (15 orders a day, DEMO on every slip);
 *   • a device that never comes online can't be checked: it works for 7 days after the
 *     code was entered, then asks to connect once. Vyranium decides this per licence
 *     (feature ofl: days, 0 = the shop may work without internet for good).
 *
 * Plus the device limit Vyranium sets per licence (feature dev=3): the shop's first 3
 * devices work, a 4th shows the demo.
 *
 * Vyranium moves a licence to a new shop (owner changed phones without linking, new shop
 * code) by deleting licences/<id> in the Firebase console – the next device to come
 * online claims it again.
 *
 * A device without online backup claims the licence with its own device id
 * ("dev-…"); when it later switches backup on, it moves its own claim to the shop code.
 */
import type { LicenceStatus } from '../core/licence';
import { getDeviceId, listDevices } from '../data/devices';
import { openStore } from '../data/store';
import { connectFirebase } from './firebase';
import { sync } from './sync';

export type BindState = 'ok' | 'pending' | 'elsewhere' | 'unchecked';

export interface Binding {
  id: string;
  state: BindState;
  /** When this licence id was first seen on this device without being confirmed online. */
  since: number;
  checkedAt?: number;
}

const META = 'licBind';
/** Days a licence works on a device that has never been confirmed online (default of feature ofl). */
export const UNCONFIRMED_DAYS = 7;
const DAY = 86_400_000;

function within<T>(p: Promise<T>, ms: number): Promise<T> {
  return Promise.race([p, new Promise<T>((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
}

/** Only a fingerprint (SHA-256) of the shop code goes online – the shop code itself stays secret. */
async function hash(s: string): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`vyr-lic|${s}`));
  return [...new Uint8Array(d)].map((x) => x.toString(16).padStart(2, '0')).join('');
}

async function myKey(): Promise<{ key: string; dev: string }> {
  const dev = `dev-${await hash(await getDeviceId())}`;
  return { key: sync.info.shopCode && sync.info.status !== 'off' ? await hash(sync.info.shopCode) : dev, dev };
}

/** Check (and on first use, claim) the licence online. Cheap: one small read; at most every 6 hours. */
export async function checkBinding(licId: string, name: string, force = false): Promise<Binding> {
  const db = await openStore();
  const prev = await db.getMeta<Binding>(META);
  let b: Binding = prev?.id === licId ? prev : { id: licId, state: 'pending', since: Date.now() };
  const fresh = b.checkedAt && Date.now() - b.checkedAt < 6 * 3_600_000;
  if (fresh && !force && b.state !== 'pending') return b;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    await db.setMeta(META, b);
    return b;
  }
  try {
    const { db: fdb, fs } = await within(connectFirebase(), 8000);
    const { key, dev } = await myKey();
    const ref = fs.doc(fdb, 'licences', licId);
    const snap = await within(fs.getDoc(ref), 8000);
    if (!snap.exists()) {
      await within(fs.setDoc(ref, { shop: key, at: Date.now(), n: name.slice(0, 60) }), 8000);
      b = { ...b, state: 'ok', checkedAt: Date.now() };
    } else {
      const owner = String((snap.data() as { shop?: string }).shop ?? '');
      if (owner === key) b = { ...b, state: 'ok', checkedAt: Date.now() };
      else if (owner === dev && key !== dev) {
        // This device claimed it before backup was on: move the claim to the shop.
        await within(fs.updateDoc(ref, { shop: key, at: Date.now() }), 8000);
        b = { ...b, state: 'ok', checkedAt: Date.now() };
      } else b = { ...b, state: 'elsewhere', checkedAt: Date.now() };
    }
  } catch (e) {
    const code = String((e as { code?: string })?.code ?? '');
    // Rules not published yet (or a Firebase problem on our side): never punish the shop for it.
    if (/permission|unauthenticated|failed-precondition/.test(code)) b = { ...b, state: 'unchecked', checkedAt: Date.now() };
    // Otherwise (offline, slow): keep what we knew.
  }
  await db.setMeta(META, b);
  return b;
}

export async function lastBinding(): Promise<Binding | undefined> {
  return (await openStore()).getMeta<Binding>(META);
}

/** Is this device past the licence's device limit (dev = N: the shop's first N devices work)? */
export async function overDeviceLimit(max: number): Promise<boolean> {
  if (!max) return false;
  try {
    const { me, devices } = await listDevices();
    const active = devices.filter((d) => Date.now() - (d.lastSeen || 0) < 30 * DAY || d.id === me);
    // The oldest devices keep working: order by when they joined (their token block).
    active.sort((a, b) => a.numberBase - b.numberBase);
    const idx = active.findIndex((d) => d.id === me);
    return idx >= max;
  } catch {
    return false;
  }
}

/** What the shop sees when the licence can't be used here (falls back to the demo). */
export function guarded(L: LicenceStatus, demo: LicenceStatus, b: Binding | undefined, overLimit: boolean): LicenceStatus {
  if (L.demo || L.kind === 'revoked' || L.kind === 'clock') return L;
  if (b && b.id === L.id && b.state === 'elsewhere') return { ...demo, kind: 'elsewhere', name: L.name, id: L.id };
  if (overLimit) return { ...demo, kind: 'devices', name: L.name, id: L.id };
  const days = L.features?.ofl ?? UNCONFIRMED_DAYS;
  if (days > 0 && b && b.id === L.id && b.state === 'pending' && Date.now() - b.since > days * DAY) return { ...demo, kind: 'unconfirmed', name: L.name, id: L.id };
  return L;
}
