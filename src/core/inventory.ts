/**
 * STOCK (inventory) – pure maths, no storage.
 *
 * The plan in one breath:
 *   1. List the stock that matters (chicken, buns, cheese, oil, drinks, milk, chana…).
 *   2. Give each menu item (each size) a recipe: what ONE piece uses.
 *   3. Every sale copies that recipe into the order line – so stock goes down by itself.
 *   4. Enter what you BUY (with the price) – stock goes up and the cost per unit is known.
 *   5. Enter what you THROW AWAY, and COOK in batches (chai pot, chana pot, paratha dough).
 *   6. COUNT the shelf now and then – the app shows the difference in kg and in rupees
 *      (theft, waste nobody wrote down, or recipes that are too small/big).
 *
 * Stock on hand is never stored as one number that devices could overwrite: it is
 * worked out from the last count + everything after it (moves and sales). So two
 * phones selling offline at the same time can never make it wrong.
 */
import type { ID, Item, OptionGroup, Order, RecipeLine, StockItem, StockMove, StockUnit } from './types';

/* ───────────────────────────── Units ───────────────────────────── */

export const UNITS: Record<StockUnit, { en: string; ur: string; small?: { en: string; ur: string; per: number } }> = {
  kg: { en: 'kg', ur: 'کلو', small: { en: 'g', ur: 'گرام', per: 1000 } },
  L: { en: 'litre', ur: 'لیٹر', small: { en: 'ml', ur: 'ملی لیٹر', per: 1000 } },
  pcs: { en: 'pcs', ur: 'عدد' },
  dozen: { en: 'dozen', ur: 'درجن' },
  pack: { en: 'pack', ur: 'پیکٹ' },
};

const round = (n: number, d = 3) => Math.round(n * 10 ** d) / 10 ** d;

/** "2.5 kg", "750 g", "12 pcs". Small amounts of kg/L are shown in g/ml. */
export function qtyText(qty: number, unit: StockUnit): string {
  const u = UNITS[unit];
  const neg = qty < 0 ? '−' : '';
  const a = Math.abs(qty);
  if (u.small && a > 0 && a < 1) return `${neg}${round(a * u.small.per, 0)} ${u.small.en}`;
  return `${neg}${round(a, 2).toLocaleString('en-US')} ${u.en}`;
}

/** Recipe amounts are typed in g / ml for kg / L items. */
export const recipeUnit = (unit: StockUnit) => UNITS[unit].small ?? { en: UNITS[unit].en, ur: UNITS[unit].ur, per: 1 };
export const toRecipeInput = (qty: number, unit: StockUnit) => round(qty * recipeUnit(unit).per, 3);
export const fromRecipeInput = (v: number, unit: StockUnit) => v / recipeUnit(unit).per;

/* ───────────────────────────── Cost per unit ───────────────────────────── */

/**
 * Price of one unit of each stock item:
 *   bought items – weighted average of everything bought (what you really paid),
 *                  or the starting price until the first purchase is entered;
 *   batch items  – the cost of one batch's ingredients ÷ what the batch makes.
 */
export function unitCosts(stock: StockItem[], moves: StockMove[]): Record<ID, number> {
  const paid: Record<ID, { qty: number; cost: number }> = {};
  for (const m of moves) {
    if (m.deleted || m.type !== 'buy' || !(m.qty > 0) || !(m.cost! >= 0)) continue;
    const p = (paid[m.stockId] ??= { qty: 0, cost: 0 });
    p.qty += m.qty;
    p.cost += m.cost!;
  }
  const out: Record<ID, number> = {};
  const byId = new Map(stock.map((s) => [s.id, s]));
  const costOf = (id: ID, depth = 0): number => {
    if (out[id] !== undefined) return out[id];
    const s = byId.get(id);
    if (!s) return 0;
    let c = 0;
    if (paid[id]?.qty) c = paid[id].cost / paid[id].qty;
    else if (s.batch?.yield && depth < 4) c = s.batch.recipe.reduce((t, r) => t + r.qty * costOf(r.stockId, depth + 1), 0) / s.batch.yield;
    else c = s.costHint || 0;
    out[id] = c;
    return c;
  };
  stock.forEach((s) => costOf(s.id));
  return out;
}

/* ───────────────────────────── What a sale uses ───────────────────────────── */

const addRecipe = (into: Record<ID, number>, recipe: RecipeLine[] | undefined, times: number) => {
  for (const r of recipe ?? []) if (r.stockId && r.qty > 0) into[r.stockId] = (into[r.stockId] ?? 0) + r.qty * times;
};

/**
 * Stock used by ONE piece of an item: its size's recipe + the chosen extras' recipes.
 * Deals use their parts' recipes (each part's size), so a deal's real cost is known.
 */
export function useOf(item: Item, sizeId: string, choiceIds: string[], groups: OptionGroup[], items: Item[]): Record<ID, number> {
  const use: Record<ID, number> = {};
  if (item.parts?.length) {
    for (const p of item.parts) {
      const part = items.find((i) => i.id === p.itemId);
      if (!part) continue;
      const size = part.sizes.find((s) => s.id === p.sizeId) ?? part.sizes[0];
      addRecipe(use, size?.recipe, p.qty || 1);
    }
  } else {
    const size = item.sizes.find((s) => s.id === sizeId) ?? item.sizes[0];
    addRecipe(use, size?.recipe, 1);
  }
  for (const g of groups) for (const c of g.choices) if (choiceIds.includes(c.id)) addRecipe(use, c.recipe, 1);
  for (const k of Object.keys(use)) use[k] = round(use[k], 4);
  return use;
}

export function useCost(use: Record<ID, number> | undefined, costs: Record<ID, number>): number {
  if (!use) return 0;
  let c = 0;
  for (const [id, q] of Object.entries(use)) c += q * (costs[id] ?? 0);
  return Math.round(c * 100) / 100;
}

/** Does this item have a recipe at all (else its profit can't be known)? */
export function hasRecipe(item: Item, items: Item[]): boolean {
  if (item.parts?.length) return item.parts.every((p) => {
    const part = items.find((i) => i.id === p.itemId);
    return !!part && hasRecipe(part, items);
  });
  return item.sizes.some((s) => (s.recipe?.length ?? 0) > 0);
}

/* ───────────────────────────── Stock on hand ───────────────────────────── */

export interface StockLevel {
  stockId: ID;
  onHand: number;
  value: number;
  /** Last count (if any). */
  lastCount?: { at: number; qty: number; expected?: number };
  /** Used by sales per day, average of the last 7 days. */
  perDay: number;
  /** Days until it runs out at that rate (Infinity when not used). */
  daysLeft: number;
  low: boolean;
}

interface Ev {
  at: number;
  kind: 'set' | 'add';
  qty: number;
}

const moveEvent = (m: StockMove): Ev => {
  switch (m.type) {
    case 'count':
      return { at: m.at, kind: 'set', qty: m.qty };
    case 'buy':
    case 'make':
      return { at: m.at, kind: 'add', qty: m.qty }; // batch ingredients are stored negative
    default:
      return { at: m.at, kind: 'add', qty: -Math.abs(m.qty) }; // waste, used
  }
};

/**
 * Stock on hand of every item = last count, then every buy / batch / waste / sale after it.
 * `orders` must cover at least the time since the oldest last count (repo loads that).
 */
export function stockLevels(stock: StockItem[], moves: StockMove[], orders: Order[], now = Date.now(), costs = unitCosts(stock, moves)): Record<ID, StockLevel> {
  const evs: Record<ID, Ev[]> = {};
  const push = (id: ID, e: Ev) => (evs[id] ??= []).push(e);
  for (const m of moves) if (!m.deleted) push(m.stockId, moveEvent(m));
  const weekAgo = now - 7 * 86_400_000;
  const used7: Record<ID, number> = {};
  for (const o of orders) {
    if (o.status !== 'done' || o.deleted) continue;
    for (const l of o.lines) {
      if (!l.use) continue;
      for (const [id, q] of Object.entries(l.use)) {
        push(id, { at: o.createdAt, kind: 'add', qty: -q * l.qty });
        if (o.createdAt >= weekAgo) used7[id] = (used7[id] ?? 0) + q * l.qty;
      }
    }
  }
  const out: Record<ID, StockLevel> = {};
  for (const s of stock) {
    const list = (evs[s.id] ?? []).sort((a, b) => a.at - b.at || (a.kind === 'set' ? 1 : -1));
    let onHand = 0;
    let lastCount: StockLevel['lastCount'];
    for (const e of list) {
      if (e.kind === 'set') {
        onHand = e.qty;
        lastCount = { at: e.at, qty: e.qty };
      } else onHand += e.qty;
    }
    const lc = moves.filter((m) => m.stockId === s.id && m.type === 'count' && !m.deleted).sort((a, b) => b.at - a.at)[0];
    if (lc && lastCount) lastCount.expected = lc.expected;
    onHand = round(onHand, 3);
    const perDay = round((used7[s.id] ?? 0) / 7, 3);
    out[s.id] = {
      stockId: s.id,
      onHand,
      value: Math.round(Math.max(0, onHand) * (costs[s.id] ?? 0)),
      lastCount,
      perDay,
      daysLeft: perDay > 0 ? Math.max(0, onHand) / perDay : Infinity,
      low: onHand <= (s.par || 0),
    };
  }
  return out;
}

/** The first day whose sales are needed to work out stock now (the oldest "last count"). */
export function levelsFrom(stock: StockItem[], moves: StockMove[], today: string, maxDays = 120): string {
  const lastCount: Record<ID, string> = {};
  const firstMove: Record<ID, string> = {};
  for (const m of moves) {
    if (m.deleted) continue;
    if (!firstMove[m.stockId] || m.day < firstMove[m.stockId]) firstMove[m.stockId] = m.day;
    if (m.type === 'count' && (!lastCount[m.stockId] || m.day > lastCount[m.stockId])) lastCount[m.stockId] = m.day;
  }
  let from = today;
  for (const s of stock) {
    const d = lastCount[s.id] ?? firstMove[s.id];
    if (d && d < from) from = d;
  }
  const limit = new Date(`${today}T12:00:00`);
  limit.setDate(limit.getDate() - maxDays);
  const lim = `${limit.getFullYear()}-${String(limit.getMonth() + 1).padStart(2, '0')}-${String(limit.getDate()).padStart(2, '0')}`;
  return from < lim ? lim : from;
}

/* ───────────────────────────── Batches, counts, usage ───────────────────────────── */

/** The moves for cooking `batches` batches of a batch item (chai pot, chana pot…). */
export function batchMoves(item: StockItem, batches: number, base: Omit<StockMove, 'id' | 'updatedAt' | 'stockId' | 'type' | 'qty'>, newId: () => string): StockMove[] {
  if (!item.batch?.yield || batches <= 0) return [];
  const group = base.group ?? newId();
  const now = base.at;
  const out: StockMove[] = [{ ...base, id: newId(), updatedAt: now, group, stockId: item.id, type: 'make', qty: round(item.batch.yield * batches, 3) }];
  for (const r of item.batch.recipe) {
    if (!r.stockId || !(r.qty > 0)) continue;
    out.push({ ...base, id: newId(), updatedAt: now, group, stockId: r.stockId, type: 'make', qty: -round(r.qty * batches, 3), note: `for ${item.nameEn}` });
  }
  return out;
}

export interface CountDiff {
  stockId: ID;
  at: number;
  day: string;
  expected: number;
  counted: number;
  diff: number;
  /** Rupees: negative = missing stock (a loss). */
  value: number;
}

/** Differences found when counting, between two days. */
export function countDiffs(moves: StockMove[], costs: Record<ID, number>, from: string, to: string): CountDiff[] {
  return moves
    .filter((m) => !m.deleted && m.type === 'count' && m.expected !== undefined && m.day >= from && m.day <= to)
    .map((m) => {
      const diff = round(m.qty - (m.expected ?? 0), 3);
      return { stockId: m.stockId, at: m.at, day: m.day, expected: m.expected ?? 0, counted: m.qty, diff, value: Math.round(diff * (costs[m.stockId] ?? 0)) };
    })
    .sort((a, b) => a.value - b.value);
}

export interface Usage {
  stockId: ID;
  sold: number;
  wasted: number;
  bought: number;
  boughtCost: number;
  /** Rupees of stock used by sales (at today's unit costs). */
  soldCost: number;
  wastedCost: number;
}

/** Stock used by sales, wasted and bought in a period. */
export function usage(stock: StockItem[], moves: StockMove[], orders: Order[], costs: Record<ID, number>, from: string, to: string): Usage[] {
  const u: Record<ID, Usage> = {};
  const get = (id: ID) => (u[id] ??= { stockId: id, sold: 0, wasted: 0, bought: 0, boughtCost: 0, soldCost: 0, wastedCost: 0 });
  for (const o of orders) {
    if (o.status !== 'done' || o.deleted || o.day < from || o.day > to) continue;
    for (const l of o.lines) for (const [id, q] of Object.entries(l.use ?? {})) get(id).sold += q * l.qty;
  }
  for (const m of moves) {
    if (m.deleted || m.day < from || m.day > to) continue;
    if (m.type === 'waste') get(m.stockId).wasted += Math.abs(m.qty);
    if (m.type === 'buy') {
      get(m.stockId).bought += m.qty;
      get(m.stockId).boughtCost += m.cost ?? 0;
    }
  }
  const known = new Set(stock.map((s) => s.id));
  return Object.values(u)
    .filter((x) => known.has(x.stockId))
    .map((x) => ({ ...x, sold: round(x.sold), wasted: round(x.wasted), soldCost: Math.round(x.sold * (costs[x.stockId] ?? 0)), wastedCost: Math.round(x.wasted * (costs[x.stockId] ?? 0)) }))
    .sort((a, b) => b.soldCost - a.soldCost);
}

/** A shopping list: everything at or below its warning level, with how much to buy to reach a week's use (or 2× par). */
export function shoppingList(stock: StockItem[], levels: Record<ID, StockLevel>): { item: StockItem; level: StockLevel; buy: number }[] {
  return stock
    .filter((s) => !s.batch && levels[s.id]?.low)
    .map((s) => {
      const l = levels[s.id];
      const target = Math.max(s.par * 2, l.perDay * 7);
      return { item: s, level: l, buy: round(Math.max(0, target - l.onHand), 2) };
    })
    .sort((a, b) => a.level.daysLeft - b.level.daysLeft);
}
