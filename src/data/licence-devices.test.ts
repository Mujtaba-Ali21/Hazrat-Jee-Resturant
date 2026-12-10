/**
 * One shop, several devices: a code activated on one device reaches the others
 * through the shop's synced "control" record (what sync copies between devices).
 */
import { generateKeyPairSync, sign } from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { LicencePayload } from '../core/licence';
import type { BaseDoc } from '../core/types';

const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });

vi.mock('../config/licence', async (orig) => {
  const real = (await orig()) as { LICENCE: object };
  return { LICENCE: { ...real.LICENCE, url: '', publicKey: publicKey.export({ format: 'jwk' }) } };
});

/** Each "device" has its own little database. */
type Mem = { docs: Map<string, BaseDoc>; meta: Map<string, unknown> };
const devices: Record<string, Mem> = {};
let current = 'A';
const mem = () => (devices[current] ??= { docs: new Map(), meta: new Map() });
vi.mock('./store', () => ({
  openStore: async () => ({
    get: async (col: string, id: string) => mem().docs.get(`${col}/${id}`),
    put: async (col: string, docs: BaseDoc[]) => docs.forEach((d) => mem().docs.set(`${col}/${d.id}`, d)),
    getMeta: async (k: string) => mem().meta.get(k),
    setMeta: async (k: string, v: unknown) => void mem().meta.set(k, v),
  }),
}));

const lic = await import('./licence');
const { BRAND } = await import('../brand');
const ID = `${BRAND.licencePrefix}01`;

function code(p: Partial<LicencePayload>): string {
  const payload: LicencePayload = { p: 'vyr-food', id: ID, n: BRAND.nameEn, u: '2099-01-11', i: Date.now(), pl: 'monthly', ...p };
  const body = `VYR1.${Buffer.from(JSON.stringify(payload)).toString('base64url')}`;
  return `${body}.${sign('sha256', Buffer.from(body), { key: privateKey, dsaEncoding: 'ieee-p1363' }).toString('base64url')}`;
}
/** What sync does: copy the control record from one device to another. */
function syncControl(from: string, to: string) {
  const doc = devices[from].docs.get('control/licence');
  if (doc) (devices[to] ??= { docs: new Map(), meta: new Map() }).docs.set('control/licence', doc);
}

describe('licence across the devices of one shop', () => {
  beforeEach(() => {
    for (const k of Object.keys(devices)) delete devices[k];
    current = 'A';
  });

  it('activating on the iPhone activates the tablet and the website after a sync', async () => {
    current = 'A';
    const r = await lic.takeCode(await lic.loadLicence(), code({}));
    expect(r.ok).toBe(true);
    expect(lic.statusOf(await lic.loadLicence()).demo).toBe(false);

    for (const dev of ['B', 'C']) {
      current = dev;
      expect(lic.statusOf(await lic.loadLicence()).demo).toBe(true); // before the sync: demo
      syncControl('A', dev);
      const st = await lic.fromControl(await lic.loadLicence());
      expect(lic.statusOf(st).demo).toBe(false);
      expect(st.payload?.id).toBe(ID);
      expect((await lic.loadLicence()).payload?.id).toBe(ID); // saved, still active after a restart
    }
  });

  it('a newer code (renewal) typed on any device reaches the others; an older one never wins', async () => {
    current = 'A';
    await lic.takeCode(await lic.loadLicence(), code({ i: 1000, u: '2099-01-01' }));
    syncControl('A', 'B');
    current = 'B';
    await lic.fromControl(await lic.loadLicence());
    const r = await lic.takeCode(await lic.loadLicence(), code({ i: 2000, u: '2099-06-01' }));
    expect(r.ok).toBe(true);
    syncControl('B', 'A');
    current = 'A';
    const st = await lic.fromControl(await lic.loadLicence());
    expect(st.payload?.u).toBe('2099-06-01');
    const old = await lic.takeCode(st, code({ i: 1000, u: '2099-01-01' }));
    expect(old.ok).toBe(false);
  });

  it('a device of ANOTHER shop (not linked) stays in demo – the licence belongs to the shop', async () => {
    current = 'A';
    await lic.takeCode(await lic.loadLicence(), code({}));
    current = 'X'; // never synced with A
    expect(lic.statusOf(await lic.fromControl(await lic.loadLicence())).demo).toBe(true);
  });
});
