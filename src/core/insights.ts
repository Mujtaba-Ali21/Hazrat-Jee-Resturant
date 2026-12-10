/**
 * INSIGHTS – sales, cost and profit, worked out on the device from saved data.
 *
 *   Sales          = what customers paid (after discount, with delivery charge)
 *   Food cost      = what the sold items used from stock, at the prices paid for it
 *                    (copied into every order line when it was sold)
 *   Gross profit   = Sales − Food cost
 *   Net profit     = Gross profit − waste − stock missing at counts − expenses (rent, salaries, bills…)
 *
 * Items without a recipe have no known cost; "cost known for N% of sales" says how
 * complete the profit numbers are.
 */
import { lineTotal } from './cart';
import { countDiffs, type CountDiff } from './inventory';
import { orderPayParts } from './money';
import type { Category, Expense, ID, Item, LogEvent, Order, OrderType, PayTotals, StockItem, StockMove } from './types';

export interface Kpis {
  sales: number;
  orders: number;
  avgOrder: number;
  items: number;
  discounts: number;
  deliveryFees: number;
  /** Food cost of what was sold (only orders/items with recipes). */
  cost: number;
  /** Sales whose cost is known (has a recipe). */
  costedSales: number;
  gross: number;
  /** Gross profit as % of the sales whose cost is known. */
  margin: number;
  waste: number;
  countLoss: number;
  expenses: number;
  net: number;
  /** Cash spent buying stock (not a cost until it's used – shown for cash flow). */
  purchases: number;
  cancelled: number;
  cancelledValue: number;
  byPay: PayTotals;
  byType: Record<OrderType, { orders: number; sales: number }>;
}

export interface ItemRow {
  itemId: ID;
  nameEn: string;
  nameUr: string;
  categoryId: string;
  qty: number;
  sales: number;
  cost: number;
  profit: number;
  margin: number;
  costKnown: boolean;
  /** Menu engineering: star (sells a lot, good profit) · workhorse (sells a lot, low profit) · puzzle (low sales, good profit) · dog (both low). */
  label: 'star' | 'workhorse' | 'puzzle' | 'dog' | 'none';
}

export interface DayRow {
  day: string;
  orders: number;
  sales: number;
  cost: number;
  gross: number;
  expenses: number;
  waste: number;
  net: number;
}

export interface Insight {
  tone: 'good' | 'bad' | 'info';
  en: string;
  ur: string;
}

export interface Report {
  from: string;
  to: string;
  k: Kpis;
  prev: Kpis;
  days: DayRow[];
  byHour: number[];
  /** [weekday 0=Sun][hour] → sales */
  heat: number[][];
  items: ItemRow[];
  cats: { id: string; nameEn: string; nameUr: string; sales: number; profit: number }[];
  cashiers: { name: string; orders: number; sales: number; discounts: number; cancelled: number }[];
  expenseCats: { cat: string; amount: number }[];
  counts: CountDiff[];
  notes: Insight[];
}

const inRange = (d: string, from: string, to: string) => d >= from && d <= to;
const pct = (a: number, b: number) => (b ? ((a - b) / Math.abs(b)) * 100 : 0);
const rsTxt = (n: number) => 'Rs ' + Math.round(n).toLocaleString('en-US');

function kpis(orders: Order[], moves: StockMove[], expenses: Expense[], costs: Record<ID, number>, from: string, to: string, until = Infinity): Kpis {
  if (until !== Infinity) {
    orders = orders.filter((o) => o.createdAt <= until);
    moves = moves.filter((m) => m.at <= until);
    expenses = expenses.filter((e) => e.at <= until);
  }
  const done = orders.filter((o) => !o.deleted && o.status === 'done' && inRange(o.day, from, to));
  const cancelledList = orders.filter((o) => !o.deleted && o.status === 'cancelled' && inRange(o.day, from, to));
  const byPay = { cash: 0, online: 0, card: 0, udhar: 0 } as PayTotals;
  const byType = { parcel: { orders: 0, sales: 0 }, eat: { orders: 0, sales: 0 }, delivery: { orders: 0, sales: 0 } } as Record<OrderType, { orders: number; sales: number }>;
  let sales = 0, cost = 0, costedSales = 0, items = 0, discounts = 0, deliveryFees = 0;
  for (const o of done) {
    sales += o.total;
    discounts += o.discount ?? 0;
    deliveryFees += o.deliveryFee ?? 0;
    for (const [k, v] of orderPayParts(o)) byPay[k as keyof PayTotals] = (byPay[k as keyof PayTotals] ?? 0) + v;
    const t = (byType[o.type] ??= { orders: 0, sales: 0 });
    t.orders++;
    t.sales += o.total;
    const sub = o.sub ?? o.lines.reduce((s, l) => s + lineTotal(l), 0);
    const share = sub ? (o.total - (o.deliveryFee ?? 0)) / sub : 1; // discount spread over lines
    for (const l of o.lines) {
      items += l.qty;
      if (l.use && Object.keys(l.use).length) {
        cost += (l.cost ?? 0) * l.qty;
        costedSales += lineTotal(l) * share;
      }
    }
  }
  const waste = moves.filter((m) => !m.deleted && m.type === 'waste' && inRange(m.day, from, to)).reduce((s, m) => s + Math.abs(m.qty) * (costs[m.stockId] ?? 0), 0);
  const countLoss = -countDiffs(moves, costs, from, to).reduce((s, d) => s + Math.min(0, d.value), 0);
  const purchases = moves.filter((m) => !m.deleted && m.type === 'buy' && inRange(m.day, from, to)).reduce((s, m) => s + (m.cost ?? 0), 0);
  const exp = expenses.filter((e) => !e.deleted && inRange(e.day, from, to)).reduce((s, e) => s + e.amount, 0);
  const gross = costedSales - cost + (sales - costedSales); // unknown-cost sales count as fully profit only in "gross"…
  // …so show gross on costed sales separately: margin is honest about what's known.
  const margin = costedSales ? ((costedSales - cost) / costedSales) * 100 : 0;
  return {
    sales, orders: done.length, avgOrder: done.length ? sales / done.length : 0, items, discounts, deliveryFees,
    cost: Math.round(cost), costedSales: Math.round(costedSales), gross: Math.round(gross), margin,
    waste: Math.round(waste), countLoss: Math.round(countLoss), expenses: exp,
    net: Math.round(gross - waste - countLoss - exp), purchases: Math.round(purchases),
    cancelled: cancelledList.length, cancelledValue: cancelledList.reduce((s, o) => s + o.total, 0), byPay, byType,
  };
}

const daysList = (from: string, to: string) => {
  const out: string[] = [];
  const d = new Date(`${from}T12:00:00`);
  for (let i = 0; i < 400; i++) {
    const s = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    if (s > to) break;
    out.push(s);
    d.setDate(d.getDate() + 1);
  }
  return out;
};

export function previousRange(from: string, to: string): { from: string; to: string } {
  const n = daysList(from, to).length;
  const f = new Date(`${from}T12:00:00`);
  f.setDate(f.getDate() - n);
  const t = new Date(`${from}T12:00:00`);
  t.setDate(t.getDate() - 1);
  const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return { from: ymd(f), to: ymd(t) };
}

export function buildReport(input: {
  orders: Order[];
  moves: StockMove[];
  expenses: Expense[];
  items: Item[];
  categories: Category[];
  stock: StockItem[];
  costs: Record<ID, number>;
  from: string;
  to: string;
  /** When the period ends today: compare with the period before only up to the same time of day. */
  now?: number;
  today?: string;
}): Report {
  const { orders, moves, expenses, items, categories, costs, from, to } = input;
  const prevR = previousRange(from, to);
  const k = kpis(orders, moves, expenses, costs, from, to);
  const span = daysList(from, to).length;
  const prevUntil = input.now && input.today && to >= input.today ? input.now - span * 86_400_000 : Infinity;
  const prev = kpis(orders, moves, expenses, costs, prevR.from, prevR.to, prevUntil);
  const done = orders.filter((o) => !o.deleted && o.status === 'done' && inRange(o.day, from, to));

  // Day by day
  const days: DayRow[] = daysList(from, to).map((d) => {
    const x = kpis(orders, moves, expenses, costs, d, d);
    return { day: d, orders: x.orders, sales: x.sales, cost: x.cost, gross: x.gross, expenses: x.expenses, waste: x.waste + x.countLoss, net: x.net };
  });

  // When
  const byHour = new Array(24).fill(0) as number[];
  const heat = Array.from({ length: 7 }, () => new Array(24).fill(0) as number[]);
  for (const o of done) {
    const d = new Date(o.createdAt);
    byHour[d.getHours()] += o.total;
    heat[d.getDay()][d.getHours()] += o.total;
  }

  // Items: sales after discount, cost and profit
  const rows = new Map<ID, ItemRow>();
  for (const o of done) {
    const sub = o.sub ?? o.lines.reduce((s, l) => s + lineTotal(l), 0);
    const share = sub ? (o.total - (o.deliveryFee ?? 0)) / sub : 1;
    for (const l of o.lines) {
      const it = items.find((i) => i.id === l.itemId);
      const r = rows.get(l.itemId) ?? { itemId: l.itemId, nameEn: l.nameEn, nameUr: l.nameUr, categoryId: it?.categoryId ?? '', qty: 0, sales: 0, cost: 0, profit: 0, margin: 0, costKnown: false, label: 'none' as const };
      r.qty += l.qty;
      r.sales += lineTotal(l) * share;
      if (l.use && Object.keys(l.use).length) {
        r.cost += (l.cost ?? 0) * l.qty;
        r.costKnown = true;
      }
      rows.set(l.itemId, r);
    }
  }
  const itemRows = [...rows.values()].map((r) => ({ ...r, sales: Math.round(r.sales), cost: Math.round(r.cost), profit: Math.round(r.sales - r.cost), margin: r.sales ? ((r.sales - r.cost) / r.sales) * 100 : 0 }));
  const costed = itemRows.filter((r) => r.costKnown);
  if (costed.length >= 4) {
    const avgQty = costed.reduce((s, r) => s + r.qty, 0) / costed.length;
    const avgUnitProfit = costed.reduce((s, r) => s + r.profit, 0) / Math.max(1, costed.reduce((s, r) => s + r.qty, 0));
    for (const r of costed) {
      const popular = r.qty >= avgQty * 0.7;
      const good = r.profit / Math.max(1, r.qty) >= avgUnitProfit;
      r.label = popular && good ? 'star' : popular ? 'workhorse' : good ? 'puzzle' : 'dog';
    }
  }
  itemRows.sort((a, b) => b.sales - a.sales);

  const cats = categories.map((c) => {
    const rs = itemRows.filter((r) => r.categoryId === c.id);
    return { id: c.id, nameEn: c.nameEn, nameUr: c.nameUr, sales: rs.reduce((s, r) => s + r.sales, 0), profit: rs.reduce((s, r) => s + (r.costKnown ? r.profit : 0), 0) };
  }).filter((c) => c.sales > 0).sort((a, b) => b.sales - a.sales);

  const cashiersMap = new Map<string, Report['cashiers'][number]>();
  for (const o of orders.filter((x) => !x.deleted && inRange(x.day, from, to))) {
    const name = o.cashier || 'Not named';
    const c = cashiersMap.get(name) ?? { name, orders: 0, sales: 0, discounts: 0, cancelled: 0 };
    if (o.status === 'done') {
      c.orders++;
      c.sales += o.total;
      c.discounts += o.discount ?? 0;
    } else c.cancelled++;
    cashiersMap.set(name, c);
  }

  const expMap = new Map<string, number>();
  for (const e of expenses) if (!e.deleted && inRange(e.day, from, to)) expMap.set(e.cat, (expMap.get(e.cat) ?? 0) + e.amount);

  const report: Report = {
    from, to, k, prev, days, byHour, heat, items: itemRows, cats,
    cashiers: [...cashiersMap.values()].sort((a, b) => b.sales - a.sales),
    expenseCats: [...expMap.entries()].map(([cat, amount]) => ({ cat, amount })).sort((a, b) => b.amount - a.amount),
    counts: countDiffs(moves, costs, from, to),
    notes: [],
  };
  report.notes = notesFor(report, input.stock);
  return report;
}

/** Plain-language findings, in English and Urdu. */
function notesFor(r: Report, stock: StockItem[]): Insight[] {
  const n: Insight[] = [];
  const { k, prev } = r;
  if (prev.sales > 0 && k.sales > 0) {
    const ch = pct(k.sales, prev.sales);
    if (Math.abs(ch) >= 3)
      n.push({ tone: ch > 0 ? 'good' : 'bad', en: `Sales are ${ch > 0 ? 'up' : 'down'} ${Math.abs(ch).toFixed(0)}% on the period before (${rsTxt(k.sales)} vs ${rsTxt(prev.sales)}).`, ur: `سیل پچھلے عرصے سے ${Math.abs(ch).toFixed(0)}٪ ${ch > 0 ? 'زیادہ' : 'کم'} ہے۔` });
  }
  if (k.costedSales > 0) {
    n.push({ tone: k.margin >= 55 ? 'good' : k.margin >= 40 ? 'info' : 'bad', en: `Food cost is ${(100 - k.margin).toFixed(0)}% of sales – you keep Rs ${Math.round(k.margin)} of every Rs 100 before rent, salaries and bills.`, ur: `ہر 100 روپے کی سیل میں سے ${Math.round(k.margin)} روپے بچتے ہیں (کرایہ، تنخواہ اور بلوں سے پہلے)۔` });
    const cover = (k.costedSales / Math.max(1, k.sales - k.deliveryFees)) * 100;
    if (cover < 90) n.push({ tone: 'info', en: `Cost is known for ${cover.toFixed(0)}% of sales. Add recipes to the other items for exact profit.`, ur: `صرف ${cover.toFixed(0)}٪ سیل کی لاگت معلوم ہے۔ باقی آئٹمز کی ریسیپی ڈالیں۔` });
  } else if (k.sales > 0) {
    n.push({ tone: 'info', en: 'Add recipes to menu items (Menu → item → Recipe) to see food cost and profit.', ur: 'منافع دیکھنے کے لیے مینو آئٹمز میں ریسیپی ڈالیں۔' });
  }
  const best = r.items.filter((i) => i.costKnown).sort((a, b) => b.profit - a.profit)[0];
  if (best) n.push({ tone: 'good', en: `${best.nameEn} makes the most profit: ${rsTxt(best.profit)} from ${best.qty} sold.`, ur: `سب سے زیادہ منافع ${best.nameUr || best.nameEn} سے: ${rsTxt(best.profit)}۔` });
  const thin = r.items.filter((i) => i.costKnown && i.qty >= 5 && i.margin < 35).sort((a, b) => a.margin - b.margin)[0];
  if (thin) n.push({ tone: 'bad', en: `${thin.nameEn} sells well but keeps only ${thin.margin.toFixed(0)}% – check its price or portion.`, ur: `${thin.nameUr || thin.nameEn} بکتا تو ہے مگر منافع صرف ${thin.margin.toFixed(0)}٪ ہے – قیمت یا مقدار دیکھیں۔` });
  const peak = r.byHour.indexOf(Math.max(...r.byHour));
  if (k.orders >= 10 && r.byHour[peak] > 0) {
    const h = (x: number) => `${((x + 11) % 12) + 1} ${x < 12 ? 'am' : 'pm'}`;
    n.push({ tone: 'info', en: `Busiest hour: ${h(peak)} – ${h((peak + 1) % 24)}. Have enough staff and stock ready before it.`, ur: `سب سے مصروف وقت: ${h(peak)} سے ${h((peak + 1) % 24)}۔` });
  }
  if (k.discounts > 0 && k.discounts / (k.sales + k.discounts) > 0.05) n.push({ tone: 'bad', en: `Discounts were ${rsTxt(k.discounts)} (${((k.discounts / (k.sales + k.discounts)) * 100).toFixed(0)}% of sales). See who gave them under Cashiers.`, ur: `ڈسکاؤنٹ ${rsTxt(k.discounts)} دیا گیا۔` });
  if (k.waste > 0) n.push({ tone: k.waste > k.sales * 0.03 ? 'bad' : 'info', en: `Waste cost ${rsTxt(k.waste)}${k.cost ? ` (${((k.waste / k.cost) * 100).toFixed(0)}% of food cost)` : ''}.`, ur: `ضائع شدہ مال: ${rsTxt(k.waste)}۔` });
  if (k.countLoss > 0) {
    const worst = r.counts[0];
    const s = worst && stock.find((x) => x.id === worst.stockId);
    n.push({ tone: 'bad', en: `Counting found ${rsTxt(k.countLoss)} of stock missing${s ? ` – most in ${s.nameEn}` : ''}. Check portions, waste and who handles it.`, ur: `گنتی میں ${rsTxt(k.countLoss)} کا مال کم نکلا${s ? ` – سب سے زیادہ ${s.nameUr || s.nameEn}` : ''}۔` });
  }
  if (k.cancelled > 0) n.push({ tone: k.cancelled > Math.max(2, k.orders * 0.03) ? 'bad' : 'info', en: `${k.cancelled} order${k.cancelled > 1 ? 's were' : ' was'} cancelled (${rsTxt(k.cancelledValue)}).`, ur: `${k.cancelled} آرڈر کینسل ہوئے (${rsTxt(k.cancelledValue)})۔` });
  if (k.expenses > 0 && k.sales > 0) n.push({ tone: k.net >= 0 ? 'good' : 'bad', en: `After expenses (${rsTxt(k.expenses)}) the ${k.net >= 0 ? 'profit' : 'loss'} is ${rsTxt(Math.abs(k.net))}.`, ur: `اخراجات کے بعد ${k.net >= 0 ? 'منافع' : 'نقصان'}: ${rsTxt(Math.abs(k.net))}۔` });
  const del = k.byType.delivery;
  if (del.orders >= 3) n.push({ tone: 'info', en: `Delivery: ${del.orders} orders, ${rsTxt(del.sales)} (${((del.sales / Math.max(1, k.sales)) * 100).toFixed(0)}% of sales).`, ur: `ڈیلیوری: ${del.orders} آرڈر، ${rsTxt(del.sales)}۔` });
  return n;
}

/* ───────────────────────────── Activity log ───────────────────────────── */

export interface TimelineEvent {
  at: number;
  kind: LogEvent['kind'];
  text: string;
  detail?: string;
  amount?: number;
  by?: string;
}

/** Everything that happened, newest first: orders, cancels, stock, expenses and logged events. */
export function timeline(input: { orders: Order[]; moves: StockMove[]; expenses: Expense[]; logs: LogEvent[]; stock: StockItem[]; from: string; to: string }): TimelineEvent[] {
  const { orders, moves, expenses, logs, stock, from, to } = input;
  const name = (id: ID) => stock.find((s) => s.id === id)?.nameEn ?? 'stock item';
  const out: TimelineEvent[] = [];
  for (const o of orders) {
    if (o.deleted || !inRange(o.day, from, to)) continue;
    const what = o.lines.map((l) => `${l.qty}× ${l.nameEn}${l.sizeEn ? ` (${l.sizeEn})` : ''}`).join(', ');
    const type = o.type === 'delivery' ? 'Delivery' : o.type === 'eat' ? (o.table ? `Table ${o.table}` : 'Dine-in') : 'Takeaway';
    out.push({ at: o.createdAt, kind: 'order', text: `Order ${o.number} · ${type} · ${o.pay}`, detail: what + (o.discount ? ` · discount ${rsTxt(o.discount)}` : '') + (o.cost ? ` · cost ${rsTxt(o.cost)}` : ''), amount: o.total, by: o.cashier });
    if (o.status === 'cancelled') out.push({ at: o.cancelledAt ?? o.updatedAt, kind: 'cancel', text: `Order ${o.number} cancelled`, detail: what, amount: -o.total, by: o.cashier });
  }
  const groups = new Map<string, StockMove[]>();
  for (const m of moves) {
    if (m.deleted || !inRange(m.day, from, to)) continue;
    const key = m.group ?? m.id;
    groups.set(key, [...(groups.get(key) ?? []), m]);
  }
  for (const ms of groups.values()) {
    const m = ms[0];
    const t = { buy: 'Bought', waste: 'Wasted', count: 'Counted', make: 'Cooked a batch', used: 'Used' }[m.type];
    const main = m.type === 'make' ? ms.find((x) => x.qty > 0) ?? m : m;
    out.push({
      at: m.at, kind: 'stock', by: m.by,
      text: ms.length > 1 && m.type !== 'make' ? `${t} ${ms.length} items` : `${t}: ${name(main.stockId)}`,
      detail: ms.map((x) => `${name(x.stockId)} ${x.qty}${x.type === 'count' && x.expected !== undefined ? ` (expected ${Math.round(x.expected * 100) / 100})` : ''}${x.supplier ? ` from ${x.supplier}` : ''}${x.note ? ` – ${x.note}` : ''}`).join(' · '),
      amount: m.type === 'buy' ? -ms.reduce((s, x) => s + (x.cost ?? 0), 0) : undefined,
    });
  }
  for (const e of expenses) if (!e.deleted && inRange(e.day, from, to)) out.push({ at: e.at, kind: 'expense', text: `Expense: ${e.cat}`, detail: e.note, amount: -e.amount, by: e.by });
  for (const l of logs) if (!l.deleted && inRange(l.day, from, to)) out.push({ at: l.at, kind: l.kind, text: l.text, detail: l.detail, amount: l.amount, by: l.by });
  return out.sort((a, b) => b.at - a.at);
}
