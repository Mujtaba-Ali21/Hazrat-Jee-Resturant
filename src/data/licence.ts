/**
 * This device's Vyranium licence: load / save it, take a code from anywhere
 * (typed, a tapped link, the shop's sync, the online feed), queue scheduled
 * changes, and share a new code with the shop's other devices.
 * The rules are in core/licence.ts; the settings in config/licence.ts.
 */
import { BRAND } from '../brand';
import { LICENCE } from '../config/licence';
import {
  applyCode, extractCode, licenceStatus, pinResetValid, promoteQueued, verifyCode,
  type LicencePayload, type LicenceState, type LicenceStatus,
} from '../core/licence';
import type { ControlDoc } from '../core/types';
import { openStore } from './store';

const KEY = 'licence';

/**
 * Every Vyranium food app checks codes with the same key, so a code also says
 * which app it is for: its licence id starts with this app's prefix ("HJ-…",
 * "CB-…"), or it names the app (a = BRAND.key). A Hazrat Jee code does nothing in Crispy Bite.
 */
export function forThisApp(p: Pick<LicencePayload, 'id'> & { a?: string }): boolean {
  if (p.a) return p.a === BRAND.key;
  return p.id.toUpperCase().startsWith(BRAND.licencePrefix);
}

async function verifyForApp(code: string): Promise<LicencePayload | null> {
  const payload = await verifyCode(code, LICENCE.publicKey, LICENCE.product);
  return payload && forThisApp(payload) ? payload : null;
}

export async function loadLicence(): Promise<LicenceState> {
  const db = await openStore();
  const now = Date.now();
  let st = await db.getMeta<LicenceState>(KEY);
  if (!st) {
    st = { firstRun: now, maxSeen: now };
    await db.setMeta(KEY, st);
  }
  // A code for another Vyranium app (taken by an older version) is dropped: back to demo.
  if ((st.payload && !forThisApp(st.payload)) || (st.queue ?? []).some((q) => !forThisApp(q.payload))) {
    const keep = !st.payload || forThisApp(st.payload);
    st = {
      firstRun: st.firstRun, maxSeen: st.maxSeen, lastOnline: st.lastOnline,
      ...(keep ? { code: st.code, payload: st.payload } : {}),
      queue: (st.queue ?? []).filter((q) => forThisApp(q.payload)),
    };
    await db.setMeta(KEY, st);
  }
  return st;
}

async function save(st: LicenceState): Promise<void> {
  await (await openStore()).setMeta(KEY, st);
}

export function statusOf(st: LicenceState, now = Date.now()): LicenceStatus {
  return licenceStatus(st, now, LICENCE);
}

/**
 * Remember the latest time seen (so turning the clock back is noticed) and move
 * scheduled codes into use when their time has come. `other` = server time from
 * sync or the newest sale, when known.
 */
export async function touchClock(st: LicenceState, other = 0): Promise<LicenceState> {
  const now = Date.now();
  let next = st;
  const seen = Math.max(now, other);
  if (seen > st.maxSeen) next = { ...next, maxSeen: seen };
  next = promoteQueued(next, now);
  if (next !== st) await save(next);
  return next;
}

export type EnterResult =
  | { ok: true; st: LicenceState; how: 'applied' | 'queued' | 'same'; payload: LicencePayload }
  | { ok: false; error: string; pinReset?: LicencePayload };

/** A code arrived (typed, link, sync, feed). Checks it and uses or queues it. */
export async function takeCode(st: LicenceState, raw: string): Promise<EnterResult> {
  const code = extractCode(raw);
  const any = await verifyCode(code, LICENCE.publicKey, LICENCE.product);
  if (any && !forThisApp(any)) return { ok: false, error: `This code is for another app (${any.n}, ${any.id}). It does not work in ${BRAND.nameEn}.` };
  const payload = any;
  if (!payload) return { ok: false, error: 'This code is not valid. Copy the whole code from the message and try again.' };
  const r = applyCode(st, code, payload, Date.now());
  switch (r.result) {
    case 'older':
      return { ok: false, error: 'This is an old code. A newer one is already in use.' };
    case 'other-shop':
      return { ok: false, error: `This code is for another shop (${payload.n}).` };
    case 'pin-reset':
      return pinResetValid(st, payload, Date.now())
        ? { ok: false, error: 'This is a PIN reset code. Use it on the PIN screen → Forgot PIN.', pinReset: payload }
        : { ok: false, error: 'This PIN reset code has expired or is for another shop.' };
    default:
      if (r.result !== 'same') await save(r.st);
      if (r.result !== 'same') await shareCode(code, payload);
      return { ok: true, st: r.st, how: r.result, payload };
  }
}

/** Is this a valid PIN-reset code for this shop (for the PIN screen)? */
export async function checkPinReset(st: LicenceState, raw: string): Promise<boolean> {
  const payload = await verifyForApp(extractCode(raw));
  return !!payload && pinResetValid(st, payload, Date.now());
}

/**
 * Put the newest code into the shop's synced "control" record, so the shop's
 * other devices get it at their next sync (also when Vyranium pushes it online).
 */
async function shareCode(code: string, payload: LicencePayload): Promise<void> {
  const db = await openStore();
  const cur = await db.get<ControlDoc>('control', 'licence');
  if (cur && cur.i >= payload.i) return;
  await db.put('control', [{ id: 'licence', updatedAt: Date.now(), code, i: payload.i } as ControlDoc]);
}

/** After a sync: a newer code may have come in through the control record. */
export async function fromControl(st: LicenceState): Promise<LicenceState> {
  const doc = await (await openStore()).get<ControlDoc>('control', 'licence');
  if (!doc?.code) return st;
  const known = (st.payload?.i ?? -1) >= doc.i || (st.queue ?? []).some((q) => q.payload.i === doc.i);
  if (known) return st;
  const r = await takeCode(st, doc.code);
  return r.ok ? r.st : st;
}

/** A link like https://…/#vyr=VYR1.… was opened: take the code and clean the address bar. */
export async function fromLink(st: LicenceState): Promise<{ st: LicenceState; result?: EnterResult }> {
  if (typeof location === 'undefined') return { st };
  const m = location.hash.match(/vyr=([A-Za-z0-9._-]+)/);
  if (!m) return { st };
  try {
    history.replaceState(null, '', location.pathname + location.search);
  } catch {
    /* ignore */
  }
  const result = await takeCode(st, m[1]);
  return { st: result.ok ? result.st : st, result };
}

/** With internet: the optional public feed (…/{id}.txt). Also reads the server's clock. Never throws. */
export async function checkOnline(st: LicenceState): Promise<LicenceState> {
  const id = st.payload?.id;
  if (!LICENCE.url || !id) return st;
  try {
    const url = LICENCE.url.replace('{id}', encodeURIComponent(id)) + (LICENCE.url.includes('?') ? '&' : '?') + 't=' + Date.now();
    const res = await fetch(url, { cache: 'no-store' });
    let next: LicenceState = { ...st };
    const serverTime = Date.parse(res.headers.get('date') ?? '');
    if (Number.isFinite(serverTime) && serverTime > next.maxSeen) next.maxSeen = serverTime;
    if (res.ok) {
      next.lastOnline = Date.now();
      await save(next);
      const r = await takeCode(next, (await res.text()).trim());
      if (r.ok) next = r.st;
    } else await save(next);
    return next;
  } catch {
    return st;
  }
}
