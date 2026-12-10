/**
 * Sales numbers for the Sales screen, worked out from saved orders.
 * Cancelled orders are never counted.
 */
import { lineTotal } from './cart';
import { daysBetween } from './time';
import { orderPayParts } from './money';
import type { Order, PayTotals } from './types';

export interface SalesSummary {
  total: number;
  orders: number;
  average: number;
  items: number;
  /** Sales per hour of the day (index = hour 0–23, local time). */
  byHour: number[];
  /** Sales per business day, in date order. */
  byDay: { day: string; total: number; orders: number }[];
  byPay: PayTotals;
  /** Best sellers by pieces sold (all sizes together). */
  best: { itemId: string; nameEn: string; nameUr: string; qty: number; total: number }[];
  /** Tokens issued per counter (how busy each stall was). */
  byCounter: Record<string, number>;
  /** Salon: sales and customers per stylist (orders without a stylist are left out). */
  byStaff: { name: string; total: number; customers: number }[];
  cancelled: number;
}

export function summarise(orders: Order[], fromDay: string, toDay: string): SalesSummary {
  const done = orders.filter((o) => o.status === 'done' && !o.deleted && o.day >= fromDay && o.day <= toDay);
  const byHour = new Array(24).fill(0) as number[];
  const byDayMap = new Map<string, { total: number; orders: number }>(daysBetween(fromDay, toDay).map((d) => [d, { total: 0, orders: 0 }]));
  const byPay: PayTotals = { cash: 0, online: 0, card: 0, udhar: 0 };
  const best = new Map<string, SalesSummary['best'][number]>();
  const byCounter: Record<string, number> = {};
  const byStaff = new Map<string, { name: string; total: number; customers: number }>();
  let total = 0;
  let items = 0;

  for (const o of done) {
    total += o.total;
    byHour[new Date(o.createdAt).getHours()] += o.total;
    const d = byDayMap.get(o.day);
    if (d) {
      d.total += o.total;
      d.orders += 1;
    }
    for (const [k, v] of orderPayParts(o)) byPay[k as keyof PayTotals] = (byPay[k as keyof PayTotals] ?? 0) + v;
    for (const t of o.tokens) byCounter[t.counterId] = (byCounter[t.counterId] ?? 0) + 1;
    if (o.staff) {
      const st = byStaff.get(o.staff) ?? { name: o.staff, total: 0, customers: 0 };
      st.total += o.total;
      st.customers += 1;
      byStaff.set(o.staff, st);
    }
    for (const l of o.lines) {
      items += l.qty;
      const b = best.get(l.itemId) ?? { itemId: l.itemId, nameEn: l.nameEn, nameUr: l.nameUr, qty: 0, total: 0 };
      b.qty += l.qty;
      b.total += lineTotal(l);
      best.set(l.itemId, b);
    }
  }

  return {
    total,
    orders: done.length,
    average: done.length ? Math.round(total / done.length) : 0,
    items,
    byHour,
    byDay: [...byDayMap.entries()].map(([day, v]) => ({ day, ...v })),
    byPay,
    best: [...best.values()].sort((a, b) => b.qty - a.qty || b.total - a.total),
    byCounter,
    byStaff: [...byStaff.values()].sort((a, b) => b.total - a.total),
    cancelled: orders.filter((o) => o.status === 'cancelled' && o.day >= fromDay && o.day <= toDay).length,
  };
}

/** Sales of a day up to a given time (to compare "today so far" with last week at the same time). */
export function totalUntil(orders: Order[], day: string, untilTs: number): number {
  return orders
    .filter((o) => o.status === 'done' && o.day === day && o.createdAt <= untilTs)
    .reduce((s, o) => s + o.total, 0);
}

/** Whole-number percentages that always add up to exactly 100. */
export function percents(values: number[]): number[] {
  const sum = values.reduce((a, b) => a + b, 0);
  if (!sum) return values.map(() => 0);
  const raw = values.map((v) => (v / sum) * 100);
  const out = raw.map(Math.floor);
  let left = 100 - out.reduce((a, b) => a + b, 0);
  raw
    .map((v, i) => [v - Math.floor(v), i] as const)
    .sort((a, b) => b[0] - a[0])
    .forEach(([, i]) => {
      if (left > 0) {
        out[i]++;
        left--;
      }
    });
  return out;
}
