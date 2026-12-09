/**
 * Vyranium licence codes – signed with a throw-away key made here, checked with the
 * same WebCrypto the app uses. Run with: npm test
 */
import { generateKeyPairSync, sign } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  acceptNewer, applyCode, extractCode, licenceStatus, pinResetValid, promoteQueued, verifyCode,
  type LicencePayload, type LicenceState,
} from './licence';
import { buildSlips, DEMO_STAMP } from './slips';
import type { Order } from './types';

const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
const PUB = publicKey.export({ format: 'jwk' }) as JsonWebKey;
const other = generateKeyPairSync('ec', { namedCurve: 'prime256v1' }).privateKey;
const PRODUCT = 'vyr-food';

function code(p: Partial<LicencePayload>, key = privateKey): string {
  const payload: LicencePayload = { p: PRODUCT, id: 'CB-01', n: 'Crispy Bite', u: '2027-01-31', i: 1000, pl: 'monthly', ...p };
  const body = `VYR1.${Buffer.from(JSON.stringify(payload)).toString('base64url')}`;
  const sig = sign('sha256', Buffer.from(body), { key, dsaEncoding: 'ieee-p1363' });
  return `${body}.${sig.toString('base64url')}`;
}

const CFG = { demoDays: 7, graceDays: 3 };
const DAY = 86_400_000;
const at = (ymd: string, h = 12) => {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(y, m - 1, d, h).getTime();
};
const fresh = (now: number): LicenceState => ({ firstRun: now, maxSeen: now });

describe('Vyranium codes', () => {
  it('a real code is accepted, even pasted inside a WhatsApp message or a link', async () => {
    const c = code({});
    const msg = `Assalam o Alaikum! Paste this:\n\n${c.slice(0, 40)}\n${c.slice(40)}\n\n– Vyranium`;
    expect((await verifyCode(msg, PUB, PRODUCT))?.id).toBe('CB-01');
    expect(extractCode(`https://x.web.app/#vyr=${c}`)).toBe(c);
  });

  it('fake, changed, other-key and other-product codes are refused', async () => {
    const c = code({});
    const changed = c.replace(/\.([A-Za-z0-9_-])/, (_m, ch) => '.' + (ch === 'A' ? 'B' : 'A'));
    expect(await verifyCode(changed, PUB, PRODUCT)).toBeNull();
    expect(await verifyCode(code({}, other), PUB, PRODUCT)).toBeNull();
    expect(await verifyCode(code({ p: 'vyr-salon' }), PUB, PRODUCT)).toBeNull();
    expect(await verifyCode('MJT1.abc.def', PUB, PRODUCT)).toBeNull();
  });

  it('only a newer code replaces the current one; codes for another shop are refused', () => {
    const now = at('2027-01-10');
    const p1 = { p: PRODUCT, id: 'CB-01', n: 'Crispy Bite', u: '2027-01-31', i: 1000 } as LicencePayload;
    expect(acceptNewer(p1, { ...p1, i: 900 })).toBe('older');
    let st = applyCode(fresh(now), 'c1', p1, now).st;
    expect(applyCode(st, 'c0', { ...p1, i: 999 }, now).result).toBe('older');
    expect(applyCode(st, 'cx', { ...p1, id: 'XY-02', i: 2000 }, now).result).toBe('other-shop');
    const r = applyCode(st, 'c2', { ...p1, i: 2000, u: '2027-02-28' }, now);
    expect(r.result).toBe('applied');
    st = r.st;
    expect(licenceStatus(st, now, CFG).until).toBe('2027-02-28');
  });

  it('a scheduled change waits in the queue and starts on time, even offline', () => {
    const now = at('2027-01-10');
    const p1 = { p: PRODUCT, id: 'CB-01', n: 'Crispy Bite', u: '2027-01-31', i: 1000 } as LicencePayload;
    let st = applyCode(fresh(now), 'c1', p1, now).st;
    const later = { ...p1, i: 2000, at: at('2027-01-15', 9), rc: { ad: 'Free fries Friday' } };
    const q = applyCode(st, 'c2', later, now);
    expect(q.result).toBe('queued');
    st = q.st;
    expect(licenceStatus(st, now, CFG).queued).toBe(1);
    expect(licenceStatus(st, now, CFG).rc.ad).toBeUndefined();
    expect(promoteQueued(st, at('2027-01-14'))).toBe(st); // not yet
    st = promoteQueued(st, at('2027-01-15', 10));
    expect(licenceStatus(st, at('2027-01-15', 10), CFG).rc.ad).toBe('Free fries Friday');
    expect(st.queue).toHaveLength(0);
  });

  it('features, receipt control, locked settings and messages come from the code', () => {
    const now = at('2027-01-10');
    const p = { p: PRODUCT, id: 'CB-01', n: 'Crispy Bite', u: '2027-01-31', i: 1, f: { inv: 0 as const, dev: 2 }, rc: { cr: [] }, lk: ['billFooter'], m: { t: 'Please pay by the 5th', till: '2027-01-12' } } as LicencePayload;
    const st = applyCode(fresh(now), 'c', p, now).st;
    const L = licenceStatus(st, now, CFG);
    expect(L.features.inv).toBe(0);
    expect(L.features.ins).toBe(2); // missing = on
    expect(L.features.dev).toBe(2);
    expect(L.locked).toContain('billFooter');
    expect(L.message?.t).toContain('pay');
    expect(licenceStatus(st, at('2027-01-13'), CFG).message).toBeUndefined();
  });

  it('active → grace → expired; switched off; lifetime', () => {
    const p = { p: PRODUCT, id: 'CB-01', n: 'Crispy Bite', u: '2027-01-31', i: 1 } as LicencePayload;
    const st: LicenceState = { firstRun: at('2027-01-01'), maxSeen: at('2027-01-01'), payload: p };
    expect(licenceStatus(st, at('2027-01-31', 20), CFG).kind).toBe('active');
    expect(licenceStatus(st, at('2027-02-02'), CFG).kind).toBe('grace');
    expect(licenceStatus(st, at('2027-02-05'), CFG).kind).toBe('expired');
    expect(licenceStatus({ ...st, payload: { ...p, g: 10 } }, at('2027-02-05'), CFG).kind).toBe('grace');
    expect(licenceStatus({ ...st, payload: { ...p, r: 1 } }, at('2027-01-05'), CFG).usable).toBe(false);
    expect(licenceStatus({ ...st, payload: { ...p, pl: 'lifetime' } }, at('2035-01-05'), CFG).kind).toBe('active');
  });

  it('setting the clock back locks the app; the demo runs out', () => {
    const st: LicenceState = { firstRun: at('2027-01-01'), maxSeen: at('2027-01-20') };
    expect(licenceStatus(st, at('2027-01-10'), CFG).kind).toBe('clock');
    expect(licenceStatus(st, at('2027-01-20'), CFG).kind).toBe('demo-over');
    expect(licenceStatus({ ...st, maxSeen: at('2027-01-03') }, at('2027-01-03'), CFG).kind).toBe('demo');
  });

  it('PIN reset codes work for 48 hours, for this shop only, and never replace the licence', () => {
    const now = at('2027-01-10');
    const lic = { p: PRODUCT, id: 'CB-01', n: 'Crispy Bite', u: '2027-01-31', i: 1 } as LicencePayload;
    const st = applyCode(fresh(now), 'c', lic, now).st;
    const pr = { ...lic, i: now, pr: 1 as const };
    expect(applyCode(st, 'p', pr, now).result).toBe('pin-reset');
    expect(pinResetValid(st, pr, now + DAY)).toBe(true);
    expect(pinResetValid(st, pr, now + 3 * DAY)).toBe(false);
    expect(pinResetValid(st, { ...pr, id: 'XY-01' }, now)).toBe(false);
  });
});

describe('slips', () => {
  const order: Order = {
    id: 'o', updatedAt: 1, day: '2026-12-06', createdAt: at('2026-12-06', 15), number: 3, total: 600, type: 'eat', staff: 'Ali',
    pay: 'cash', tokens: [{ itemId: 'order', counterId: '', code: '', number: 3 }], status: 'done', deviceId: 'd',
    lines: [{ key: 'k', itemId: 'ss-cut', nameEn: 'Hair Cut', nameUr: '', sizeId: 's', sizeEn: '', sizeUr: '', sizeCount: 1, basePrice: 600, options: [], unitPrice: 600, qty: 1, counterId: 'ss-hair', fridge: false }],
  };
  const shop = { nameEn: 'Some Other Salon', billSlip: true, fridgeSlips: false, slipMode: 'order' as const };
  const text = (lines: { t: string; text?: string; left?: string; right?: string }[]) => lines.map((l) => l.text ?? `${l.left} | ${l.right}`);

  it('demo: every slip is stamped DEMO at the top and bottom', () => {
    const slips = buildSlips(order, { shop, counters: [], demo: true });
    for (const s of slips) {
      const t = text(s.lines);
      expect(t[0]).toBe(DEMO_STAMP);
      expect(t[t.length - 1]).toBe(DEMO_STAMP);
    }
  });

  it('licensed: the licence name is printed, not the name typed in settings; the stylist is on the slips', () => {
    const slips = buildSlips(order, { shop, counters: [], licensedName: 'Sonu Hair Salon' });
    const turn = text(slips[0].lines);
    expect(turn).toContain('DINE-IN');
    expect(text(slips[1].lines)[0]).toBe('SONU HAIR SALON'); // the bill carries the licensed name
    expect(text(slips[1].lines)).toContain('Waiter | Ali');
    expect(turn.join()).not.toContain('DEMO');
  });
});
