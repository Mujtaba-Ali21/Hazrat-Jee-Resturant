/**
 * Two devices of one shop: online they share ONE token sequence (device A prints 5,
 * device B prints 6); offline each uses its own range, so numbers never repeat.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BaseDoc, Counter, Order, ShopSettings } from '../core/types';

type Mem = { docs: Map<string, BaseDoc>; meta: Map<string, unknown> };
const devices: Record<string, Mem> = {};
let current = 'A';
const mem = () => (devices[current] ??= { docs: new Map(), meta: new Map() });
vi.mock('./store', () => ({
  DATED: ['orders'],
  openStore: async () => ({
    get: async (col: string, id: string) => mem().docs.get(`${col}/${id}`),
    put: async (col: string, docs: BaseDoc[]) => docs.forEach((d) => mem().docs.set(`${col}/${d.id}`, d)),
    all: async (col: string) => [...mem().docs.entries()].filter(([k]) => k.startsWith(col + '/')).map(([, v]) => v),
    getMeta: async (k: string) => mem().meta.get(k),
    setMeta: async (k: string, v: unknown) => void mem().meta.set(k, v),
    ordersBetween: async (a: string, b: string) =>
      [...mem().docs.entries()].filter(([k]) => k.startsWith('orders/')).map(([, v]) => v as Order).filter((o) => !o.deleted && o.day >= a && o.day <= b),
  }),
}));

const repo = await import('./repo');

const kitchen: Counter = { id: 'k', updatedAt: 0, code: '', nameEn: 'Kitchen', nameUr: '', sort: 0 } as unknown as Counter;
const shop = { dayStartHour: 5, fridgeSlips: false, slipMode: 'counter', payMethods: ['cash'] } as unknown as ShopSettings;
const line = { key: 'x', itemId: 'roll', nameEn: 'Roll', nameUr: '', sizeId: 's', sizeEn: '', sizeUr: '', sizeCount: 1, basePrice: 300, options: [], unitPrice: 300, qty: 1, counterId: 'k' };
const order = () => ({ lines: [line], type: 'take', pay: 'cash' }) as unknown as import('./repo').NewOrder;

// The shop's online counter (what sync/tokens.ts keeps in Firestore).
let cloud: { t: Record<string, number>; o: number };
let internet = true;
const take = async (_day: string, ids: string[]) => {
  if (!internet) return null;
  const before: Record<string, number> = {};
  for (const id of ids) {
    before[id] = cloud.t[id] ?? 0;
    cloud.t[id] = before[id] + 1;
  }
  const o = cloud.o;
  cloud.o += 1;
  return { tokens: before, orderNo: o };
};
const token = (o: Order) => o.tokens[0].number;

describe('token numbers on two devices', () => {
  beforeEach(() => {
    for (const k of Object.keys(devices)) delete devices[k];
    cloud = { t: {}, o: 0 };
    internet = true;
    current = 'A';
    mem().meta.set('numberBlock', { base: 0, since: 0 });
    current = 'B';
    mem().meta.set('numberBlock', { base: 500, since: 0 });
  });

  it('online: one sequence across devices (A 1, B 2, A 3 …)', async () => {
    const got: number[] = [];
    for (const dev of ['A', 'B', 'A', 'B', 'B']) {
      current = dev;
      got.push(token(await repo.placeOrder(order(), shop, [kitchen], { multi: true, take })));
    }
    expect(got).toEqual([1, 2, 3, 4, 5]);
  });

  it('offline: each device uses its own range (no clash), then continues the shared sequence', async () => {
    current = 'A';
    expect(token(await repo.placeOrder(order(), shop, [kitchen], { multi: true, take }))).toBe(1);
    internet = false;
    current = 'A';
    const a = token(await repo.placeOrder(order(), shop, [kitchen], { multi: true, take }));
    current = 'B';
    const b = token(await repo.placeOrder(order(), shop, [kitchen], { multi: true, take }));
    expect(a).toBe(501);
    expect(b).toBe(1001);
    internet = true;
    current = 'B';
    expect(token(await repo.placeOrder(order(), shop, [kitchen], { multi: true, take }))).toBe(2);
  });

  it('one device on its own counts 1, 2, 3 with or without internet', async () => {
    current = 'A';
    const got: number[] = [];
    for (let i = 0; i < 3; i++) got.push(token(await repo.placeOrder(order(), shop, [kitchen])));
    expect(got).toEqual([1, 2, 3]);
  });

  it('start fresh: every order is gone and token numbers begin again', async () => {
    internet = false;
    current = 'A';
    const first = await repo.placeOrder(order(), shop, [kitchen], { multi: false, take });
    expect(token(await repo.placeOrder(order(), shop, [kitchen], { multi: false, take }))).toBe(2);
    expect(await repo.resetBusiness({ parties: false })).toBe(2);
    await repo.clearDayCounters(first.day);
    expect((await repo.ordersBetween(first.day, first.day)).length).toBe(0);
    expect(token(await repo.placeOrder(order(), shop, [kitchen], { multi: false, take }))).toBe(1);
  });

  it('return / change: total, discount and money follow; udhar khata moves by the difference', async () => {
    current = 'A';
    const two = { ...order(), lines: [line, { ...line, key: 'y', itemId: 'tea', unitPrice: 100, basePrice: 100 }], discount: 40 } as unknown as import('./repo').NewOrder;
    const o = await repo.placeOrder(two, shop, [kitchen], { multi: false, take });
    expect(o.total).toBe(360);
    const r = await repo.changeOrder(o, [1, 0]);
    expect(r.order.lines.length).toBe(1);
    expect(r.order.total).toBe(300 - 30); // discount scaled with what is left
    expect(r.diff).toBe(270 - 360);
    expect(r.order.changes).toBe(1);
    const more = await repo.changeOrder(r.order, [2]);
    expect(more.diff).toBe(more.order.total - r.order.total);
    await expect(repo.changeOrder(o, [0, 0])).rejects.toThrow();
    // udhar: the khata gets a correction for the difference
    const u = await repo.placeOrder({ ...order(), pay: 'udhar', partyId: 'p1' } as unknown as import('./repo').NewOrder, shop, [kitchen], { multi: false, take });
    await repo.changeOrder(u, [2]);
    const led = [...mem().docs.entries()].filter(([k]) => k.startsWith('ledger/')).map(([, v]) => v as unknown as { type: string; amount: number; adj?: boolean });
    expect(led.some((e) => e.type === 'udhar' && e.amount === 300 && e.adj)).toBe(true);
  });
});
