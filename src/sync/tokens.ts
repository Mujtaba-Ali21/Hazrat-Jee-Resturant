/**
 * SHARED TOKEN NUMBERS – several devices of one shop count as ONE sequence.
 *
 *   Online:  every device takes the next number from one shared counter online
 *            (a Firestore transaction, so two devices pressing Print at the same
 *            second still get 5 and 6, never 5 and 5). Device A prints 5 → device
 *            B prints 6.
 *   Offline: a device can't ask the others, so it uses its OWN range for as long
 *            as the internet is down (the first device 501…, the second 1001… –
 *            see core/numbers.ts). Those numbers can never clash with anyone's.
 *            Back online, it continues with the shared numbers again.
 *
 * Only for shops with two or more devices linked by a shop code. One device (or no
 * online backup) simply counts 1, 2, 3 … on its own, with or without internet.
 *
 * The counter is one small record per business day: shops/<code>/settings/tok-<day>
 * = { t: { <counter id>: last token }, o: last order number }. It lives under
 * "settings" so the security rules already allow it (no new rules to publish).
 */
import type { TokenState } from '../core/slips';
import { listDevices } from '../data/devices';
import { connectFirebase } from './firebase';
import { sync } from './sync';

export interface LastNumbers {
  tokens: TokenState;
  orderNo: number;
}

interface TokDoc {
  id: string;
  updatedAt: number;
  t?: Record<string, number>;
  o?: number;
}

const docId = (day: string) => `tok-${day}`;

/** A shop where more than one device takes orders (linked by a shop code, online backup on). */
export async function isSharedShop(): Promise<boolean> {
  if (!sync.info.shopCode || sync.info.status === 'off' || sync.info.status === 'not-configured') return false;
  try {
    return (await listDevices()).devices.length >= 2;
  } catch {
    return false;
  }
}

const online = () => typeof navigator === 'undefined' || navigator.onLine !== false;

function within<T>(p: Promise<T>, ms: number): Promise<T> {
  return Promise.race([p, new Promise<T>((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
}

/**
 * Take the next numbers from the shared counter for these token counters (and the
 * next order number). Returns the numbers used SO FAR (issueTokens adds 1 to each),
 * or null when it can't be done quickly (no internet, slow internet: the caller then
 * uses this device's offline range). A slow answer that still arrives later only
 * leaves a gap in the numbers – never a repeat.
 */
export async function takeShared(day: string, counterIds: string[], ms = 2500): Promise<LastNumbers | null> {
  const code = sync.info.shopCode;
  if (!code || !online()) return null;
  try {
    const { db, fs } = await within(connectFirebase(), ms);
    const ref = fs.doc(db, 'shops', code, 'settings', docId(day));
    return await within(
      fs.runTransaction(db, async (tx) => {
        const snap = await tx.get(ref);
        const d = (snap.exists() ? snap.data() : {}) as Partial<TokDoc>;
        const before: TokenState = {};
        const t = { ...(d.t ?? {}) };
        for (const c of new Set(counterIds)) {
          before[c] = t[c] ?? 0;
          t[c] = before[c] + 1;
        }
        const o = d.o ?? 0;
        const now = Date.now();
        tx.set(ref, { id: docId(day), updatedAt: Math.max(now, (d.updatedAt ?? 0) + 1), t, o: o + 1, _srv: fs.serverTimestamp() });
        return { tokens: before, orderNo: o };
      }),
      ms,
    );
  } catch {
    return null;
  }
}

/** The last shared numbers of the day, for the "Next token" pill (null = not reachable now). */
export async function peekShared(day: string, ms = 1500): Promise<LastNumbers | null> {
  const code = sync.info.shopCode;
  if (!code || !online()) return null;
  try {
    const { db, fs } = await within(connectFirebase(), ms);
    const snap = await within(fs.getDoc(fs.doc(db, 'shops', code, 'settings', docId(day))), ms);
    const d = (snap.exists() ? snap.data() : {}) as Partial<TokDoc>;
    return { tokens: { ...(d.t ?? {}) }, orderNo: d.o ?? 0 };
  } catch {
    return null;
  }
}

/** "Start fresh": the shop's shared count for a day back to zero (the next order online gets 1). */
export async function resetShared(day: string, ms = 5000): Promise<boolean> {
  const code = sync.info.shopCode;
  if (!code || !online()) return false;
  try {
    const { db, fs } = await within(connectFirebase(), ms);
    const ref = fs.doc(db, 'shops', code, 'settings', docId(day));
    await within(
      fs.runTransaction(db, async (tx) => {
        const snap = await tx.get(ref);
        const d = (snap.exists() ? snap.data() : {}) as Partial<TokDoc>;
        tx.set(ref, { id: docId(day), updatedAt: Math.max(Date.now(), (d.updatedAt ?? 0) + 1), t: {}, o: 0, _srv: fs.serverTimestamp() });
      }),
      ms,
    );
    return true;
  } catch {
    return false;
  }
}
