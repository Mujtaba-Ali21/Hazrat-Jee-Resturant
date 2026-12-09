/**
 * DEMO BUILD ONLY (npm run build:demo): fills a new browser with five weeks of
 * made-up sales (day menu in the day, full menu in the evening), purchases, pots
 * cooked, waste, counts, expenses and udhar, so the Sales, Stock and Udhar screens
 * have something to show. Never used in the real app.
 */
import { makeLine } from '../core/cart';
import { newId } from '../core/ids';
import { batchMoves, stockLevels, unitCosts, useCost, useOf } from '../core/inventory';
import { businessDay } from '../core/time';
import type { Expense, Item, LedgerEntry, OptionGroup, Order, OrderLine, Party, ShopSettings, StockItem, StockMove } from '../core/types';
import { DEMO_PRICES } from '../brand/seed';
import { onShift } from '../core/shifts';

/** Demo only: give the unpriced sample items (drinks, day menu) a price and switch them on. */
export function demoPriced(items: Item[]): Item[] {
  return items.map((i) => {
    const p = DEMO_PRICES[i.id];
    if (!p || i.sizes.some((z) => z.price > 0)) return i;
    return { ...i, available: true, updatedAt: 2, sizes: i.sizes.map((z, k) => ({ ...z, price: p[k] ?? p[0] })) };
  });
}
import { openStore } from './store';

export async function fillDemo(shop: ShopSettings, items: Item[], groups: OptionGroup[], stock: StockItem[]): Promise<void> {
  const db = await openStore();
  if (await db.getMeta('demoFilled')) return;
  let seed = 11;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)];
  const sell = items.filter((i) => i.available && i.sizes[0].price > 0);
  const weight = (i: Item) => (/zinger|deal|broast|pizza|fries|roll|tikka|karahi|biryani|chapati|paratha/i.test(i.nameEn) ? 3 : /drink|pepsi|7up|dew|sting|water/i.test(i.nameEn) ? 2 : 1);
  const bagFor = (shift: 'day' | 'night') => {
    const on = shop.shifts?.on ? sell.filter((i) => onShift(i, shift)) : sell;
    return (on.length ? on : sell).flatMap((i) => Array(weight(i)).fill(i) as Item[]);
  };
  const bags = { day: bagFor('day'), night: bagFor('night') };
  const ledger: LedgerEntry[] = [];
  const P = (id: string, name: string, phone: string, kind: Party['kind'] = 'customer', limit?: number): Party => ({ id, updatedAt: 3, kind, name, phone, ...(limit ? { limit } : {}) });
  const parties: Party[] = [
    P('dp-1', 'Rashid Bhai (shop next door)', '03001234567', 'customer', 5000), P('dp-2', 'Asif Rickshaw', '03111234567'),
    P('dp-3', 'Naveed Teacher', '03211234567'), P('dp-4', 'Office – Patel Traders', '03331234567', 'customer', 20000),
    P('dp-s1', 'Al-Madina Chicken', '03451234567', 'supplier'), P('dp-s2', 'Pepsi distributor', '03461234567', 'supplier'),
  ];
  const moves: StockMove[] = [];
  const orders: Order[] = [];
  const expenses: Expense[] = [];
  const DAY = 86_400_000;
  const today = new Date();
  today.setHours(12, 0, 0, 0);
  const base = (at: number) => ({ at, day: businessDay(at, shop.dayStartHour), by: 'Demo' });
  const buy = (id: string, qty: number, per: number, at: number, supplier: string, group: string) =>
    moves.push({ id: newId(), updatedAt: at, ...base(at), group, stockId: id, type: 'buy', qty, cost: Math.round(qty * per), supplier });

  const start = today.getTime() - 35 * DAY;
  let costs = unitCosts(stock, moves);
  const lineFor = (it: Item): OrderLine => {
    const size = pick(it.sizes);
    const l = makeLine({ item: it, sizeId: size.id, choiceIds: [], qty: 1 }, groups);
    const use = useOf(it, size.id, [], groups, items);
    return Object.keys(use).length ? { ...l, use, cost: useCost(use, costs) } : l;
  };

  let number = 0;
  for (let d = 34; d >= 0; d--) {
    const dayStart = today.getTime() - d * DAY;
    const wd = new Date(dayStart).getDay();
    const n = Math.round((wd === 5 || wd === 6 || wd === 0 ? 46 : 30) * (0.75 + rnd() * 0.5));
    costs = unitCosts(stock, moves.filter((m) => m.at <= dayStart));
    for (let k = 0; k < n; k++) {
      const hour = pick([9, 10, 11, 12, 13, 13, 14, 14, 15, 17, 18, 19, 19, 20, 20, 21, 21, 21, 22, 22, 23]);
      const at = dayStart - 12 * 3600_000 + hour * 3600_000 + Math.floor(rnd() * 3600_000);
      if (at > Date.now()) continue;
      const bag = hour >= 8 && hour < 16 ? bags.day : bags.night;
      const lines: OrderLine[] = [];
      const count = 1 + Math.floor(rnd() * 3);
      for (let j = 0; j < count; j++) {
        const l = lineFor(pick(bag));
        const same = lines.find((x) => x.key === l.key);
        if (same) same.qty++;
        else lines.push(l);
      }
      const sub = lines.reduce((s, l) => s + l.unitPrice * l.qty, 0);
      const type = rnd() < 0.55 ? 'parcel' : rnd() < 0.6 ? 'eat' : 'delivery';
      const discount = rnd() < 0.06 ? Math.round(sub * 0.1) : 0;
      const deliveryFee = type === 'delivery' ? 100 : 0;
      const cancelled = rnd() < 0.015;
      const udhar = !cancelled && rnd() < 0.05 ? pick(parties.filter((p) => p.kind === 'customer')) : null;
      const total = sub - discount + deliveryFee;
      const oid = newId();
      if (udhar) {
        ledger.push({ id: newId(), updatedAt: at, at, day: businessDay(at, shop.dayStartHour), partyId: udhar.id, type: 'udhar', amount: total, orderId: oid, orderNo: number + 1, by: 'Imran' });
        // Most pay back within a week or two
        if (rnd() < 0.75 && at + 6 * DAY < Date.now()) {
          const back = at + (3 + Math.floor(rnd() * 8)) * DAY;
          if (back < Date.now()) ledger.push({ id: newId(), updatedAt: back, at: back, day: businessDay(back, shop.dayStartHour), partyId: udhar.id, type: 'paid', amount: total, pay: rnd() < 0.7 ? 'cash' : 'jazzcash', by: 'Imran' });
        }
      }
      orders.push({
        id: oid,
        updatedAt: at, day: businessDay(at, shop.dayStartHour), createdAt: at, number: ++number, lines,
        sub, discount: discount || undefined, deliveryFee: deliveryFee || undefined, total,
        type, ...(type === 'eat' ? { table: 1 + Math.floor(rnd() * 12) } : {}),
        ...(type === 'delivery' ? { customer: { name: pick(['Ali', 'Bilal', 'Hamza', 'Sana', 'Usman']), phone: '0300' + Math.floor(1000000 + rnd() * 8999999), address: 'Baldia Town' } } : {}),
        pay: udhar ? 'udhar' : rnd() < 0.72 ? 'cash' : pick(['jazzcash', 'easypaisa', 'card'] as const), ...(udhar ? { partyId: udhar.id } : {}), cashier: pick(['Imran', 'Faisal']),
        cost: Math.round(lines.reduce((s, l) => s + (l.cost ?? 0) * l.qty, 0)), tokens: [], status: cancelled ? 'cancelled' : 'done',
        ...(cancelled ? { cancelledAt: at + 120_000 } : {}), deviceId: 'demo',
      });
    }
    // Pots every morning (biryani, pulao, chai – whatever the shop has), some waste.
    for (const id of ['st-biryani', 'st-pulao', 'st-chai']) {
      const pot = stock.find((s) => s.id === id);
      if (pot && sell.some((i) => i.sizes.some((z) => z.recipe?.some((r) => r.stockId === id)))) moves.push(...batchMoves(pot, 1, base(dayStart - 4 * 3600_000), newId));
    }
    if (rnd() < 0.5) moves.push({ id: newId(), updatedAt: dayStart, ...base(dayStart + 11 * 3600_000), stockId: pick(['st-bun', 'st-veg', 'st-fries', 'st-chicken']), type: 'waste', qty: pick([2, 0.5, 0.3, 4]), note: pick(['Spoiled', 'Burnt', 'Left over']) });
    if (d % 3 === 0) expenses.push({ id: newId(), updatedAt: dayStart, ...base(dayStart + 3600_000), cat: pick(['Gas', 'Repairs', 'Rider / delivery', 'Other']), amount: pick([1500, 800, 2500, 600]), pay: 'cash' });
  }
  // Buying: each week, a bit more than that week's sales used (from the recipes), so stock stays real.
  const weekUse: Record<string, number>[] = [];
  for (const o of orders) {
    if (o.status !== 'done') continue;
    const w = Math.min(4, Math.floor((o.createdAt - start) / (7 * DAY)));
    const u = (weekUse[w] ??= {});
    for (const l of o.lines) for (const [id, q] of Object.entries(l.use ?? {})) u[id] = (u[id] ?? 0) + q * l.qty;
  }
  for (const m of moves) if (m.type === 'make' && m.qty < 0) {
    const w = Math.min(4, Math.max(0, Math.floor((m.at - start) / (7 * DAY))));
    const u = (weekUse[w] ??= {});
    u[m.stockId] = (u[m.stockId] ?? 0) - m.qty;
  }
  const openGroup = newId();
  for (const s of stock) if (!s.batch) moves.push({ id: newId(), updatedAt: start, ...base(start - 3600_000), group: openGroup, stockId: s.id, type: 'count', qty: Math.round(Math.max(s.par * 2, (weekUse[0]?.[s.id] ?? 0) * 0.4) * 10) / 10, expected: 0 });
  for (let w = 0; w < 5; w++) {
    const at = start + w * 7 * DAY + 9 * 3600_000;
    const g = newId();
    const up = 1 + w * 0.02; // prices creep up a little
    for (const s of stock) {
      if (s.batch) continue;
      const need = (weekUse[w]?.[s.id] ?? 0) * (1.02 + rnd() * 0.12);
      if (need <= 0) continue;
      const qty = s.unit === 'pcs' ? Math.ceil(need) : Math.round(need * 10) / 10;
      buy(s.id, qty, s.costHint * up * (0.95 + rnd() * 0.1), at, s.group === 'Meat' ? 'Al-Madina Chicken' : s.group === 'Drinks' ? 'Pepsi distributor' : 'Bolton Market', g);
    }
    // Chicken and drinks come on udhar; paid a few days later (the last week still open).
    for (const sup of ['Al-Madina Chicken', 'Pepsi distributor']) {
      const p = parties.find((x) => x.name === sup)!;
      const amount = moves.filter((m) => m.group === g && m.supplier === sup).reduce((t, m) => t + (m.cost ?? 0), 0);
      if (!amount) continue;
      ledger.push({ id: newId(), updatedAt: at, at, day: businessDay(at, shop.dayStartHour), partyId: p.id, type: 'udhar', amount, moveGroup: g, by: 'Demo' });
      const paidAt = at + 4 * DAY;
      if (w < 4 && paidAt < Date.now()) ledger.push({ id: newId(), updatedAt: paidAt, at: paidAt, day: businessDay(paidAt, shop.dayStartHour), partyId: p.id, type: 'paid', amount: Math.round(amount * (w === 3 ? 0.6 : 1)), pay: 'cash', by: 'Demo' });
    }
  }
  // A count last night: a little chicken, cheese and buns missing (what counting is for).
  const lastNight = today.getTime() - 14 * 3600_000;
  const lv = stockLevels(stock, moves, orders.filter((o) => o.createdAt <= lastNight), lastNight);
  const cg = newId();
  for (const [id, lost] of [['st-chicken', 1.2], ['st-cheese', 0.4], ['st-bun', 6], ['st-oil', 0], ['st-fries', 0.5]] as const) {
    const expected = Math.round((lv[id]?.onHand ?? 0) * 1000) / 1000;
    moves.push({ id: newId(), updatedAt: lastNight, ...base(lastNight), group: cg, stockId: id, type: 'count', qty: Math.max(0, Math.round((expected - lost) * 100) / 100), expected });
  }
  expenses.push({ id: newId(), updatedAt: start, ...base(start + 3600_000), cat: 'Rent', amount: 60000, pay: 'cash' });
  expenses.push({ id: newId(), updatedAt: start, ...base(start + 3600_000 * 2), cat: 'Salaries', amount: 90000, pay: 'cash' });

  await db.put('parties', parties, { keepTime: true });
  await db.put('ledger', ledger, { keepTime: true });
  await db.put('moves', moves, { keepTime: true });
  await db.put('orders', orders, { keepTime: true });
  await db.put('expenses', expenses, { keepTime: true });
  await db.setMeta('demoFilled', true);
}
