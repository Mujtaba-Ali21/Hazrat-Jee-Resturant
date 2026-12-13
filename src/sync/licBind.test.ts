import { describe, expect, it, vi } from 'vitest';
vi.mock('./firebase', () => ({ connectFirebase: async () => ({}) }));
vi.mock('./sync', () => ({ sync: { info: {} } }));
vi.mock('../data/devices', () => ({ getDeviceId: async () => 'd', listDevices: async () => ({ me: 'd', devices: [] }) }));
vi.mock('../data/store', () => ({ openStore: async () => ({}) }));
const { guarded, UNCONFIRMED_DAYS } = await import('./licBind');
import type { LicenceStatus } from '../core/licence';

const L = { kind: 'active', demo: false, usable: true, id: 'HJ-01', name: 'Hazrat Jee Foods', daysLeft: 30 } as unknown as LicenceStatus;
const demo = { kind: 'demo', demo: true, usable: true, daysLeft: 7 } as unknown as LicenceStatus;
const DAY = 86_400_000;

describe('one licence = one shop', () => {
  it('works in its own shop', () => {
    expect(guarded(L, demo, { id: 'HJ-01', state: 'ok', since: 0 }, false).kind).toBe('active');
  });
  it('another shop with the same code gets the demo', () => {
    const g = guarded(L, demo, { id: 'HJ-01', state: 'elsewhere', since: 0 }, false);
    expect(g.demo).toBe(true);
    expect(g.kind).toBe('elsewhere');
  });
  it('a device over the licence device limit gets the demo', () => {
    expect(guarded(L, demo, { id: 'HJ-01', state: 'ok', since: 0 }, true).kind).toBe('devices');
  });
  it('never checked online: works 7 days, then asks to connect once', () => {
    expect(guarded(L, demo, { id: 'HJ-01', state: 'pending', since: Date.now() - 2 * DAY }, false).kind).toBe('active');
    expect(guarded(L, demo, { id: 'HJ-01', state: 'pending', since: Date.now() - (UNCONFIRMED_DAYS + 1) * DAY }, false).kind).toBe('unconfirmed');
  });
  it('Vyranium can let a shop work without internet for good (ofl=0)', () => {
    const off = { ...L, features: { ofl: 0 } } as unknown as LicenceStatus;
    expect(guarded(off, demo, { id: 'HJ-01', state: 'pending', since: Date.now() - 400 * DAY }, false).kind).toBe('active');
    const ten = { ...L, features: { ofl: 10 } } as unknown as LicenceStatus;
    expect(guarded(ten, demo, { id: 'HJ-01', state: 'pending', since: Date.now() - 8 * DAY }, false).kind).toBe('active');
  });
  it('rules not published yet: nothing is blocked', () => {
    expect(guarded(L, demo, { id: 'HJ-01', state: 'unchecked', since: 0 }, false).kind).toBe('active');
  });
});
