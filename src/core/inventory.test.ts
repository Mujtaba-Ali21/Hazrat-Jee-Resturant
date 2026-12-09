import { describe, expect, it } from 'vitest';
import { batchMoves, countDiffs, levelsFrom, qtyText, shoppingList, stockLevels, unitCosts, useCost, useOf, usage } from './inventory';
import { buildReport, timeline } from './insights';
import { seedItems, seedOptionGroups, seedStock } from '../brand/seed';
import type { Order, OrderLine, StockMove } from './types';

const stock = seedStock();
const items = seedItems();
const groups = seedOptionGroups();
const t = (d: string, h = 12) => new Date(`${d}T${String(h).padStart(2, '0')}:00:00`).getTime();
let n = 0;
const mv = (m: Partial<StockMove> & Pick<StockMove, 'stockId' | 'type' | 'qty' | 'day'>): StockMove => ({ id: `m${++n}`, updatedAt: 1, at: t(m.day), ...m });
const line = (itemId: string, qty: number, costs: Record<string, number>, choiceIds: string[] = []): OrderLine => {
  const it = items.find((i) => i.id === itemId)!;
  const use = useOf(it, it.sizes[0].id, choiceIds, groups, items);
  return { key: itemId, itemId, nameEn: it.nameEn, nameUr: it.nameUr, sizeId: it.sizes[0].id, sizeEn: '', sizeUr: '', sizeCount: 1, basePrice: it.sizes[0].price, options: [], unitPrice: it.sizes[0].price, qty, counterId: '', fridge: false, use, cost: useCost(use, costs) };
};
const order = (id: string, day: string, lines: OrderLine[], extra: Partial<Order> = {}): Order => {
  const sub = lines.reduce((s, l) => s + l.unitPrice * l.qty, 0);
  return { id, updatedAt: 1, day, createdAt: t(day, 19), number: 1, total: sub - (extra.discount ?? 0), sub, type: 'parcel', pay: 'cash', tokens: [], status: 'done', deviceId: 'd', lines, cost: Math.round(lines.reduce((s, l) => s + (l.cost ?? 0) * l.qty, 0)), ...extra } as Order;
};

describe('stock', () => {
  it('unit costs: weighted average of purchases, starting price before, batch = ingredients ÷ yield', () => {
    const moves = [mv({ stockId: 'st-chicken', type: 'buy', qty: 10, cost: 9000, day: '2026-12-01' }), mv({ stockId: 'st-chicken', type: 'buy', qty: 10, cost: 11000, day: '2026-12-03' })];
    const c = unitCosts(stock, moves);
    expect(c['st-chicken']).toBe(1000);
    expect(c['st-bun']).toBe(25);
    // chai pot: 2.5 L milk × 220 + 0.1 kg tea × 1600 + 0.4 kg sugar × 160 = 774 → ÷ 20 cups
    expect(c['st-chai']).toBeCloseTo(774 / 20, 5);
  });

  it('a zinger burger uses chicken, a bun and a box; a deal uses its parts; extras add their recipe', () => {
    const z = items.find((i) => i.id === 'hj-zinger')!;
    const u = useOf(z, z.sizes[0].id, [], groups, items);
    expect(u['st-boneless']).toBeCloseTo(0.12);
    expect(u['st-bun']).toBe(1);
    expect(u['st-box']).toBe(1);
    const large = useOf(z, z.sizes[1].id, [], groups, items);
    expect(large['st-boneless']).toBeCloseTo(0.16);
    const d16 = items.find((i) => i.id === 'hj-d16')!; // 2 small pizza, 2 zinger, 1 litre
    expect(useOf(d16, d16.sizes[0].id, [], groups, items)['st-bun']).toBe(2);
    expect(useOf(d16, d16.sizes[0].id, [], groups, items)['st-d1l']).toBe(1);
    const d1 = items.find((i) => i.id === 'hj-d1')!;
    expect(useOf(d1, d1.sizes[0].id, [], groups, items)['st-d300']).toBe(1);
    expect(d1.desc).toContain('Tikka Seena');
  });

  it('stock on hand = last count + buys + batches − waste − sales after it (offline-safe)', () => {
    const costs = unitCosts(stock, []);
    const moves = [
      mv({ stockId: 'st-bun', type: 'count', qty: 50, expected: 54, day: '2026-12-01' }),
      mv({ stockId: 'st-bun', type: 'buy', qty: 100, cost: 2500, day: '2026-12-02' }),
      mv({ stockId: 'st-bun', type: 'waste', qty: 4, day: '2026-12-03', note: 'stale' }),
    ];
    const orders = [order('o1', '2026-12-03', [line('hj-zinger', 10, costs)]), order('o0', '2026-11-30', [line('hj-zinger', 99, costs)])];
    const lv = stockLevels(stock, moves, orders, t('2026-12-04'));
    expect(lv['st-bun'].onHand).toBe(50 + 100 - 4 - 10); // the sale before the count doesn't count
    expect(lv['st-bun'].lastCount?.expected).toBe(54);
    expect(levelsFrom(stock, moves, '2026-12-04')).toBe('2026-12-01');
    expect(countDiffs(moves, { 'st-bun': 25 }, '2026-12-01', '2026-12-31')[0].value).toBe(-100);
  });

  it('cooking a batch adds the product and takes the ingredients', () => {
    const chai = stock.find((s) => s.id === 'st-chai')!;
    let i = 0;
    const ms = batchMoves(chai, 2, { at: t('2026-12-05'), day: '2026-12-05' }, () => `b${++i}`);
    const lv = stockLevels(stock, ms, [], t('2026-12-05', 13));
    expect(lv['st-chai'].onHand).toBe(40);
    expect(lv['st-milk'].onHand).toBe(-5);
    expect(new Set(ms.map((m) => m.group)).size).toBe(1);
  });

  it('shopping list and quantity text', () => {
    const lv = stockLevels(stock, [mv({ stockId: 'st-oil', type: 'count', qty: 4, day: '2026-12-01' })], [], t('2026-12-02'));
    expect(shoppingList(stock, lv).some((x) => x.item.id === 'st-oil')).toBe(true);
    expect(qtyText(0.13, 'kg')).toBe('130 g');
    expect(qtyText(2.5, 'L')).toBe('2.5 litre');
  });
});

describe('insights', () => {
  it('sales, food cost, gross and net profit, waste and count losses, comparisons', () => {
    const costs = unitCosts(stock, []);
    const orders = [
      order('a', '2026-12-05', [line('hj-zinger', 4, costs), line('hj-chburger', 4, costs)], { discount: 100 }),
      order('b', '2026-12-05', [line('hj-p-tikka', 1, costs)], { status: 'cancelled' }),
      order('c', '2026-12-04', [line('hj-zinger', 1, costs)]),
    ];
    const moves = [mv({ stockId: 'st-bun', type: 'waste', qty: 2, day: '2026-12-05' }), mv({ stockId: 'st-chicken', type: 'count', qty: 1, expected: 2, day: '2026-12-05' })];
    const expenses = [{ id: 'e', updatedAt: 1, at: t('2026-12-05'), day: '2026-12-05', cat: 'Gas', amount: 500, pay: 'cash' as const }];
    const r = buildReport({ orders, moves, expenses, items, categories: [], stock, costs, from: '2026-12-05', to: '2026-12-05' });
    expect(r.k.sales).toBe(4 * 350 + 4 * 250 - 100);
    expect(r.k.orders).toBe(1);
    expect(r.k.cancelled).toBe(1);
    expect(r.k.cost).toBe(Math.round(orders[0].lines.reduce((s, l) => s + l.cost! * l.qty, 0)));
    expect(r.k.gross).toBe(r.k.sales - r.k.cost);
    expect(r.k.waste).toBe(50);
    expect(r.k.countLoss).toBe(650);
    expect(r.k.net).toBe(r.k.gross - 50 - 650 - 500);
    expect(r.prev.sales).toBe(350);
    expect(r.items[0].nameEn).toBe('Zinger Burger');
    expect(r.items.find((x) => x.itemId === 'hj-zinger')!.sales).toBeLessThan(1400); // discount spread over lines
    expect(r.notes.some((x) => x.en.includes('up'))).toBe(true);
    const tl = timeline({ orders, moves, expenses, logs: [], stock, from: '2026-12-05', to: '2026-12-05' });
    expect(tl.some((e) => e.kind === 'cancel')).toBe(true);
    expect(tl.some((e) => e.text.startsWith('Counted'))).toBe(true);
    const u = usage(stock, moves, orders, costs, '2026-12-05', '2026-12-05');
    expect(u.find((x) => x.stockId === 'st-bun')!.sold).toBe(8);
  });
});
