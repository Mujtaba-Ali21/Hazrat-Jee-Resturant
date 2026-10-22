/**
 * Everyday data jobs on top of the local database:
 * loading the menu, saving changes, taking an order (with its token numbers),
 * undo / cancel, and the settings that belong to this phone only.
 *
 * The screens never talk to the database directly – they call these functions
 * (through the app state in state/app.ts).
 */
import { cartTotal } from '../core/cart';
import { newId } from '../core/ids';
import { blankMenu, seedCategories, seedCounters, seedItems, seedOptionGroups, seedShop } from '../core/seed';
import { lastNumbers, type NumberBlock } from '../core/numbers';
import { groupLines, issueTokens, releaseTokens, type TokenState } from '../core/slips';
import { businessDay } from '../core/time';
import type {
  BaseDoc, Category, Collection, Counter, Item, OptionGroup, Order, OrderLine, OrderType, PayMethod, PrinterConfig, ShopSettings,
} from '../core/types';
import { getDeviceId, getNumberBlock } from './devices';
import { openStore } from './store';

/* ───────────────────────── Menu and settings ───────────────────────── */

export interface MenuData {
  shop: ShopSettings | null;
  categories: Category[];
  counters: Counter[];
  optionGroups: OptionGroup[];
  items: Item[];
}

const bySort = <T extends { sort: number }>(a: T, b: T) => a.sort - b.sort;

/** Everything the order screen needs, sorted for display. */
export async function loadMenu(): Promise<MenuData> {
  const db = await openStore();
  const [settings, categories, counters, optionGroups, items] = await Promise.all([
    db.get<ShopSettings>('settings', 'shop'),
    db.all<Category>('categories'),
    db.all<Counter>('counters'),
    db.all<OptionGroup>('optionGroups'),
    db.all<Item>('items'),
  ]);
  return {
    // New settings added in later versions get their default value.
    shop: settings && !settings.deleted ? { ...seedShop(), ...settings } : null,
    categories: categories.sort(bySort),
    counters: counters.sort(bySort),
    optionGroups: optionGroups.sort(bySort),
    items: items.sort(bySort),
  };
}

/** First start: fill in this shop's sample menu (config/brand.ts), or a blank one. */
export async function startShop(kind: 'sample' | 'blank', nameEn: string, nameUr: string): Promise<void> {
  const db = await openStore();
  const shop: ShopSettings = { ...seedShop(), nameEn: nameEn.trim() || 'My Shop', nameUr: nameUr.trim() };
  await db.put('settings', [shop]);
  if (kind === 'sample') {
    // keepTime: the sample keeps its "very old" timestamps so real edits always win when phones are linked.
    const sample = { counters: seedCounters(), categories: seedCategories(), optionGroups: seedOptionGroups(), items: seedItems() };
    await db.put('counters', sample.counters, { keepTime: true });
    await db.put('categories', sample.categories, { keepTime: true });
    await db.put('optionGroups', sample.optionGroups, { keepTime: true });
    await db.put('items', sample.items, { keepTime: true });
  } else {
    const blank = blankMenu();
    await db.put('counters', blank.counters, { keepTime: true });
    await db.put('categories', blank.categories, { keepTime: true });
  }
}

/** Save menu records or shop settings that were changed on this phone. */
export async function saveDocs(col: Collection, docs: BaseDoc[]): Promise<void> {
  await (await openStore()).put(col, docs);
}

/** Delete = hide and remember the delete, so it reaches the online backup too. */
export async function deleteDoc(col: Collection, doc: BaseDoc): Promise<void> {
  await (await openStore()).put(col, [{ ...doc, deleted: true }]);
}

/* ───────────────────────── This phone only ───────────────────────── */

export { getDeviceId } from './devices';

export const DEFAULT_PRINTER: PrinterConfig = {
  kind: 'none',
  paper: 58,
  cut: 'unknown',
  tearPauseSec: 2,
  feedLines: 3,
  bleSpeed: 'normal',
  mode: 'text',
};

export async function getPrinter(): Promise<PrinterConfig> {
  const saved = await (await openStore()).getMeta<PrinterConfig>('printer');
  return { ...DEFAULT_PRINTER, ...saved };
}

export async function setPrinter(cfg: PrinterConfig): Promise<void> {
  await (await openStore()).setMeta('printer', cfg);
}

export async function getMeta<T>(key: string): Promise<T | undefined> {
  return (await openStore()).getMeta<T>(key);
}

export async function setMeta<T>(key: string, value: T): Promise<void> {
  await (await openStore()).setMeta(key, value);
}

/* ───────────────────────── Orders ───────────────────────── */

/** Token numbers and order number used so far on one business day (this device). */
interface DayCounters {
  tokens: TokenState;
  orderNo: number;
}

/** Saved per day AND per number block, so changing the block starts fresh. */
const dayKey = (day: string, block: NumberBlock) => `day:${day}@${block.base}`;

/**
 * Last numbers this device used today (see core/numbers.ts: each device counts
 * in its own block, so the website and a phone never give out the same token,
 * not even without internet).
 */
async function dayCounters(day: string): Promise<DayCounters & { block: NumberBlock }> {
  const db = await openStore();
  const block = await getNumberBlock();
  const saved = await db.getMeta<DayCounters>(dayKey(day, block));
  const orders = await db.ordersBetween<Order>(day, day);
  return { ...lastNumbers(orders, saved, await getDeviceId(), block), block };
}

/** The next token number of each counter (for the "Next token" pill). */
export async function nextTokens(dayStartHour: number): Promise<{ day: string; next: TokenState; orderNo: number; first: number }> {
  const day = businessDay(Date.now(), dayStartHour);
  const c = await dayCounters(day);
  const next: TokenState = {};
  for (const [k, v] of Object.entries(c.tokens)) next[k] = v + 1;
  return { day, next, orderNo: c.orderNo + 1, first: c.block.base + 1 };
}

export interface NewOrder {
  lines: OrderLine[];
  type: OrderType;
  table?: number;
  pay: PayMethod;
  given?: number;
}

/**
 * Orders are taken one at a time (a queue), so two quick taps can never
 * get the same token number.
 */
let queue: Promise<unknown> = Promise.resolve();
function serial<T>(job: () => Promise<T>): Promise<T> {
  const run = queue.then(job, job);
  queue = run.catch(() => {});
  return run;
}

/** Save a new order: gives it the order number and one token per product slip. */
export function placeOrder(input: NewOrder, shop: ShopSettings, counters: Counter[]): Promise<Order> {
  return serial(async () => {
    const db = await openStore();
    const now = Date.now();
    const day = businessDay(now, shop.dayStartHour);
    const c = await dayCounters(day);
    const { groups } = groupLines(input.lines, counters, shop.fridgeSlips, shop.slipMode);
    const { tokens, next } = issueTokens(groups, counters, c.tokens, c.orderNo + 1, c.block.base);
    const total = cartTotal(input.lines);
    const given = input.pay === 'cash' && input.given && input.given > total ? input.given : undefined;
    const order: Order = {
      id: newId(),
      updatedAt: now,
      day,
      createdAt: now,
      number: c.orderNo + 1,
      lines: input.lines,
      total,
      type: input.type,
      ...(input.type === 'eat' && input.table ? { table: input.table } : {}),
      pay: input.pay,
      ...(given ? { given, change: given - total } : {}),
      tokens,
      status: 'done',
      deviceId: await getDeviceId(),
    };
    await db.put('orders', [order]);
    await db.setMeta<DayCounters>(dayKey(day, c.block), { tokens: next, orderNo: order.number });
    return order;
  });
}

/**
 * Undo an order straight after taking it.
 *   printed = false → nobody holds a slip: the order is removed and its
 *                     numbers are given back (if no newer order took numbers).
 *   printed = true  → slips exist, so the numbers are NOT reused; the order is
 *                     marked cancelled instead (and left out of sales).
 */
export function undoOrder(order: Order, printed: boolean): Promise<void> {
  return serial(async () => {
    const db = await openStore();
    if (printed) {
      await db.put('orders', [{ ...order, status: 'cancelled', cancelledAt: Date.now() } as Order]);
      return;
    }
    await db.put('orders', [{ ...order, deleted: true }]);
    const block = await getNumberBlock();
    const saved = (await db.getMeta<DayCounters>(dayKey(order.day, block))) ?? { tokens: {}, orderNo: block.base };
    await db.setMeta<DayCounters>(dayKey(order.day, block), {
      tokens: releaseTokens(saved.tokens, order.tokens),
      orderNo: saved.orderNo === order.number ? order.number - 1 : saved.orderNo,
    });
  });
}

/** Owner cancels an order from the Tokens screen (refund). Numbers are never reused. */
export async function cancelOrder(order: Order): Promise<Order> {
  const o: Order = { ...order, status: 'cancelled', cancelledAt: Date.now() };
  await (await openStore()).put('orders', [o]);
  return o;
}

export async function ordersBetween(from: string, to: string): Promise<Order[]> {
  const list = await (await openStore()).ordersBetween<Order>(from, to);
  return list.sort((a, b) => a.createdAt - b.createdAt);
}
