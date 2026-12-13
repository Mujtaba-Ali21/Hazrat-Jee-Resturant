/**
 * VYRANIUM LICENCE CODES – what this device may do, and what Vyranium controls
 * (pure logic, no storage – see data/licence.ts for saving and fetching).
 *
 * A code looks like   VYR1.eyJwIjoidnlyLWZvb2QiLCJpZCI6IkNCLTAxIi…​.k3J9…
 *   part 2 = the licence (JSON, base64url), part 3 = its signature (ECDSA P-256).
 * Only Vyranium's private key (on Mujtaba's Mac) can sign. The app holds the
 * public key, which can check a code but can't make one. Change one letter and
 * the code stops working.
 *
 * One kind of code does everything:
 *   • licence / renewal   – who the shop is, until when, which plan
 *   • remote control      – features on/off, what the receipt must or mustn't show,
 *                           settings the shop can't change, a message on screen
 *   • scheduled change    – "at" = only from this moment (queued until then)
 *   • switch-off          – r = 1
 *   • owner PIN reset     – pr = 1 (only resets the PIN, valid for 48 hours)
 *
 * A code reaches the device by whichever happens first:
 *   typed / pasted in Settings → Licence · a tapped link (…#vyr=CODE) ·
 *   the shop's online sync (another device entered it, or Vyranium pushed it) ·
 *   the online licence feed. A NEWER code (made later) always wins; an older one
 *   is refused, so nobody can go back to an old code.
 *
 * Fields (short names keep codes short):
 *   p  product ("vyr-food")       id  licence id ("CB-01")      n  shop name printed on bills
 *   u  valid until "YYYY-MM-DD"   i   made at (ms)              pl plan: demo|monthly|yearly|lifetime
 *   g  grace days (default from config)                         r  1 = switched off
 *   at effective from (ms)        f   features                  rc receipt control
 *   lk settings the shop can't change                           m  message shown on screen
 *   pr 1 = PIN reset code
 */

export type Plan = 'demo' | 'monthly' | 'yearly' | 'lifetime';

/** Features Vyranium can switch on/off per shop. Missing = on. */
export interface Features {
  /** Stock / inventory screens. */
  inv?: 0 | 1;
  /** Insights: 1 = simple only, 2 = simple + detailed (profit, margins, timeline). */
  ins?: 1 | 2;
  /** Expenses and profit. */
  exp?: 0 | 1;
  /** Delivery orders. */
  del?: 0 | 1;
  /** Most devices that may be linked to the shop (0 = no limit). */
  dev?: number;
  /** Online sync / backup allowed. */
  sync?: 0 | 1;
  /** Days a new licence works before it must be confirmed online once (0 = never needs internet). */
  ofl?: number;
}

/** What Vyranium decides about printed bills. Missing fields = the app's defaults. */
export interface ReceiptControl {
  /** Credit lines printed at the bottom ([] = none). */
  cr?: string[];
  /** Where the credit prints: auto | every | customer | off. */
  cp?: 'auto' | 'every' | 'customer' | 'off';
  /** An extra line Vyranium adds (an offer, "Order on WhatsApp …"). */
  ad?: string;
  /** Header lines forced by Vyranium (replace the shop's own). */
  hd?: string[];
  /** Footer lines forced by Vyranium (replace the shop's own). */
  ft?: string[];
  /** Parts to leave off: 'time' | 'cashier' | 'orderNo' | 'pay' | 'header' | 'footer' | 'urdu'. */
  hide?: string[];
}

export interface VyrMessage {
  t: string;
  /** Urdu text. */
  tu?: string;
  /** Colour: info (blue) or warn (red). */
  k?: 'info' | 'warn';
  /** Hide after this date "YYYY-MM-DD". */
  till?: string;
}

export interface LicencePayload {
  p: string;
  id: string;
  /** Optional: the app this code is for (BRAND.key). Without it the id prefix decides (HJ-…, CB-…). */
  a?: string;
  n: string;
  u: string;
  i: number;
  pl?: Plan;
  g?: number;
  r?: 1;
  at?: number;
  f?: Features;
  rc?: ReceiptControl;
  /** Settings the shop can't change: 'billHeader' | 'billFooter' | 'nameEn' | 'nameUr' | 'payMethods' | 'staff' … */
  lk?: string[];
  m?: VyrMessage;
  pr?: 1;
}

export interface StoredCode {
  code: string;
  payload: LicencePayload;
}

/** What this device remembers (data/licence.ts saves it). */
export interface LicenceState {
  code?: string;
  payload?: LicencePayload;
  /** Valid codes that only start later ("at" in the future). */
  queue?: StoredCode[];
  /** First start on this device (start of the free demo). */
  firstRun: number;
  /** Latest time ever seen (device clock, internet time, newest sale) – catches a clock turned back. */
  maxSeen: number;
  lastOnline?: number;
}

/** elsewhere = the licence belongs to another shop · devices = over the licence's device limit ·
 *  unconfirmed = never checked online for 7 days (see sync/licBind.ts). These three work as the demo. */
export type LicenceKind = 'demo' | 'demo-over' | 'active' | 'grace' | 'expired' | 'revoked' | 'clock' | 'elsewhere' | 'devices' | 'unconfirmed';

export interface LicenceStatus {
  kind: LicenceKind;
  daysLeft: number;
  demo: boolean;
  usable: boolean;
  name?: string;
  id?: string;
  until?: string;
  plan?: Plan;
  /** Feature switches in force (defaults filled in). */
  features: Required<Features>;
  rc: ReceiptControl;
  locked: string[];
  message?: VyrMessage;
  /** Scheduled changes waiting on this device. */
  queued: number;
}

export interface LicenceConfig {
  demoDays: number;
  graceDays: number;
}

const DAY = 86_400_000;
/** Phones resync their clocks by a few minutes; more than this backwards counts as tampering. */
export const CLOCK_SLACK = 2 * 3_600_000;
export const CODE_PREFIX = 'VYR1';
export const ALL_FEATURES: Required<Features> = { inv: 1, ins: 2, exp: 1, del: 1, dev: 0, sync: 1, ofl: 7 };

/* ───────────────────────────── Reading codes ───────────────────────────── */

export interface ParsedCode {
  payload: LicencePayload;
  signed: Uint8Array;
  sig: Uint8Array;
}

/** Pull a code out of whatever was pasted: the code itself, a WhatsApp message, or a link with #vyr=. */
export function extractCode(raw: string): string {
  const text = String(raw || '');
  const m = text.replace(/\s+/g, '').match(/VYR1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/);
  return m ? m[0] : text.replace(/\s+/g, '');
}

export function parseCode(raw: string): ParsedCode | null {
  const code = extractCode(raw);
  const parts = code.split('.');
  if (parts.length !== 3 || parts[0] !== CODE_PREFIX) return null;
  try {
    const payload = JSON.parse(new TextDecoder().decode(b64urlDecode(parts[1]))) as LicencePayload;
    if (!payload || typeof payload.id !== 'string' || typeof payload.u !== 'string' || typeof payload.i !== 'number') return null;
    return { payload, signed: new TextEncoder().encode(`${parts[0]}.${parts[1]}`), sig: b64urlDecode(parts[2]) };
  } catch {
    return null;
  }
}

/** Check the signature. Returns the licence, or null if the code is fake, broken or for another product. */
export async function verifyCode(raw: string, publicKey: JsonWebKey, product: string): Promise<LicencePayload | null> {
  const parsed = parseCode(raw);
  if (!parsed || parsed.payload.p !== product) return null;
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) return null;
  try {
    const key = await subtle.importKey('jwk', publicKey, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    const ok = await subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, parsed.sig as BufferSource, parsed.signed as BufferSource);
    return ok ? parsed.payload : null;
  } catch {
    return null;
  }
}

/* ───────────────────────────── Accepting codes ───────────────────────────── */

/** May `next` replace `current`? Only a newer code (made later). */
export function acceptNewer(current: LicencePayload | undefined, next: LicencePayload): 'ok' | 'older' | 'same' {
  if (!current) return 'ok';
  if (next.i === current.i && next.id === current.id) return 'same';
  if (next.i < current.i) return 'older';
  return 'ok';
}

/** The time the licence trusts: the clock, but never earlier than the latest time already seen. */
export const trustedNow = (st: LicenceState, now: number) => Math.max(now, st.maxSeen);

export type ApplyResult =
  | { result: 'applied' | 'queued' | 'same'; st: LicenceState }
  | { result: 'older' | 'pin-reset' | 'other-shop'; st: LicenceState };

/**
 * Put a verified code into the state: use it now, or queue it if it starts later.
 * A PIN-reset code never replaces the licence (the PIN screen handles it).
 */
export function applyCode(st: LicenceState, code: string, payload: LicencePayload, now: number): ApplyResult {
  if (payload.pr) return { result: 'pin-reset', st };
  // A shop already licensed only takes codes for its own licence id (except switching from the demo).
  if (st.payload && st.payload.pl !== 'demo' && payload.id !== st.payload.id) return { result: 'other-shop', st };
  const verdict = acceptNewer(st.payload, payload);
  if (verdict === 'older') return { result: 'older', st };
  if (verdict === 'same') return { result: 'same', st };
  const clean = extractCode(code);
  if (payload.at && payload.at > trustedNow(st, now)) {
    const queue = (st.queue ?? []).filter((q) => q.payload.i !== payload.i);
    queue.push({ code: clean, payload });
    queue.sort((a, b) => (a.payload.at ?? 0) - (b.payload.at ?? 0));
    return { result: 'queued', st: { ...st, queue } };
  }
  return { result: 'applied', st: { ...st, code: clean, payload, queue: (st.queue ?? []).filter((q) => q.payload.i > payload.i) } };
}

/** Move queued codes whose time has come into use. Returns the same object when nothing changed. */
export function promoteQueued(st: LicenceState, now: number): LicenceState {
  const q = st.queue ?? [];
  if (!q.length) return st;
  const t = trustedNow(st, now);
  const due = q.filter((x) => (x.payload.at ?? 0) <= t).sort((a, b) => b.payload.i - a.payload.i)[0];
  if (!due) return st;
  const rest = q.filter((x) => (x.payload.at ?? 0) > t && x.payload.i > due.payload.i);
  if (acceptNewer(st.payload, due.payload) !== 'ok') return { ...st, queue: rest };
  return { ...st, code: due.code, payload: due.payload, queue: rest };
}

/** A PIN-reset code is good for 48 hours after it was made, for this licence id only. */
export function pinResetValid(st: LicenceState, payload: LicencePayload, now: number): boolean {
  if (!payload.pr) return false;
  if (st.payload && payload.id !== st.payload.id) return false;
  const t = trustedNow(st, now);
  return t >= payload.i - CLOCK_SLACK && t <= payload.i + 2 * DAY;
}

/* ───────────────────────────── Deciding ───────────────────────────── */

export function endOfDay(ymd: string): number {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 23, 59, 59, 999).getTime();
}

const daysBetween = (from: number, to: number) => Math.max(0, Math.ceil((to - from) / DAY));

export function licenceStatus(st: LicenceState, now: number, cfg: LicenceConfig): LicenceStatus {
  const p = st.payload;
  const control = {
    features: { ...ALL_FEATURES, ...(p?.f ?? {}) } as Required<Features>,
    rc: p?.rc ?? {},
    locked: p?.lk ?? [],
    message: p?.m && (!p.m.till || now <= endOfDay(p.m.till)) ? p.m : undefined,
    queued: st.queue?.length ?? 0,
  };
  if (now < st.maxSeen - CLOCK_SLACK) return { kind: 'clock', daysLeft: 0, demo: false, usable: false, ...control };

  if (p) {
    const base = { name: p.n, id: p.id, until: p.u, plan: p.pl, ...control };
    if (p.r) return { ...base, kind: 'revoked', daysLeft: 0, demo: false, usable: false };
    const end = p.pl === 'lifetime' ? Infinity : endOfDay(p.u);
    const demo = p.pl === 'demo';
    if (now <= end) return { ...base, kind: demo ? 'demo' : 'active', daysLeft: end === Infinity ? 9999 : daysBetween(now, end), demo, usable: true };
    const grace = demo ? 0 : (p.g ?? cfg.graceDays);
    const graceEnd = end + grace * DAY;
    if (now <= graceEnd) return { ...base, kind: 'grace', daysLeft: daysBetween(now, graceEnd), demo, usable: true };
    return { ...base, kind: demo ? 'demo-over' : 'expired', daysLeft: 0, demo, usable: false };
  }

  const demoEnd = st.firstRun + cfg.demoDays * DAY;
  if (now <= demoEnd) return { kind: 'demo', daysLeft: daysBetween(now, demoEnd), demo: true, usable: true, ...control };
  return { kind: 'demo-over', daysLeft: 0, demo: true, usable: false, ...control };
}

/* ───────────────────────────── base64url ───────────────────────────── */

export function b64urlDecode(s: string): Uint8Array {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function b64urlEncode(bytes: Uint8Array): string {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
