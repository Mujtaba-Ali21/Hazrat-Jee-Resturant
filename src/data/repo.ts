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
import { blankMenu, seedCategories, seedCounters, seedItems, seedOptionGroups, seedShop, seedStock } from '../brand/seed';
import { BLOCK, lastNumbers, type NumberBlock } from '../core/numbers';
import { ORDER_SLIP_KEY, groupLines, issueTokens, releaseTokens, type TokenState } from '../core/slips';
import { businessDay } from '../core/time';
import type {
  BaseDoc,
  Category,
  Collection,
  Counter,
  Expense,
  Item,
  LogEvent,
  OptionGroup,
  Order,
  OrderLine,
  OrderType,
  PayMethod,
  PrinterConfig,
  ShopSettings,
  StockItem,
  StockMove,
  LedgerEntry,
  Party,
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
    await db.put('stock', seedStock(), { keepTime: true });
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

/**
 * "Start fresh" (after training or testing): every sale, udhar entry, stock movement, expense and
 * log entry is deleted – on this device and, through the online backup, on every device of the
 * shop. The menu, settings, stock items and printer stay. With `parties`, customers and suppliers go too.
 * Returns how many records were removed.
 */
export async function resetBusiness(opts: { parties: boolean }): Promise<number> {
  const db = await openStore();
  const cols: Collection[] = ['orders', 'ledger', 'moves', 'expenses', 'logs'];
  if (opts.parties) cols.push('parties');
  let n = 0;
  for (const col of cols) {
    const docs = await db.all<BaseDoc>(col);
    if (!docs.length) continue;
    for (let i = 0; i < docs.length; i += 200) await db.put(col, docs.slice(i, i + 200).map((d) => ({ ...d, deleted: true })));
    n += docs.length;
  }
  return n;
}

/** Token counters of this device for a day back to zero (after "Start fresh"). */
export async function clearDayCounters(day: string): Promise<void> {
  const db = await openStore();
  const own = await getNumberBlock();
  for (const block of [own, { ...own, base: own.base + BLOCK }]) await db.setMeta(dayKey(day, block), { tokens: {}, orderNo: 0 });
}

/* ───────────────────────── This phone only ───────────────────────── */

export { getDeviceId } from './devices';

export const DEFAULT_PRINTER: PrinterConfig = {
  kind: 'none',
  paper: 58,
  cut: 'unknown',
  tearPauseSec: 2,
  feedLines: 3,
  topLines: 0,
  bleSpeed: 'normal',
  mode: 'image',
  bottomMm: 8,
  bottomMmPic: 30,
  v: 5,
};

export async function getPrinter(): Promise<PrinterConfig> {
  const saved = await (await openStore()).getMeta<PrinterConfig>('printer');
  const cfg = { ...DEFAULT_PRINTER, ...saved };
  if (saved && (saved.v ?? 1) < 2) {
    // Printers with a cutter now feed up to the cutter by themselves: the old
    // "extra lines" (often turned up to stop the last line being cut) would only waste paper.
    if (cfg.cut === 'cutter') cfg.feedLines = 0;
    cfg.v = 2;
  }
  if ((cfg.v ?? 1) < 3) {
    // Space below now has a number per mode: start both at what works on the Speed-X.
    cfg.bottomMm = 8;
    cfg.bottomMmPic = 30;
    cfg.v = 3;
  }
  if ((cfg.v ?? 1) < 5) {
    // A test build (settings v4) set picture's space below to 8 mm: the Speed-X then cut into
    // the last line. Back to 30.
    if (cfg.v === 4) cfg.bottomMmPic = 30;
    cfg.v = 5;
  }
  return cfg;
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
async function dayCounters(day: string, multi = false): Promise<DayCounters & { block: NumberBlock }> {
  const db = await openStore();
  const own = await getNumberBlock();
  // A shop with several devices shares 1, 2, 3 … online (sync/tokens.ts); offline each device then
  // counts in the block AFTER its own (first device 501…, second 1001…), which nobody else uses.
  const block = multi ? { ...own, base: own.base + BLOCK } : own;
  const saved = await db.getMeta<DayCounters>(dayKey(day, block));
  const orders = await db.ordersBetween<Order>(day, day);
  return { ...lastNumbers(orders, saved, await getDeviceId(), block), block };
}

/** The next token number of each counter (for the "Next token" pill). */
export async function nextTokens(
  dayStartHour: number,
  shared?: { multi: boolean; peek: (day: string) => Promise<{ tokens: TokenState; orderNo: number } | null> },
): Promise<{ day: string; next: TokenState; orderNo: number; first: number }> {
  const day = businessDay(Date.now(), dayStartHour);
  if (shared?.multi) {
    const s = await shared.peek(day);
    if (s) {
      const next: TokenState = {};
      for (const [k, v] of Object.entries(s.tokens)) next[k] = v + 1;
      return { day, next, orderNo: s.orderNo + 1, first: 1 };
    }
  }
  const c = await dayCounters(day, !!shared?.multi);
  const next: TokenState = {};
  for (const [k, v] of Object.entries(c.tokens)) next[k] = v + 1;
  return { day, next, orderNo: c.orderNo + 1, first: c.block.base + 1 };
}

export interface NewOrder {
  lines: OrderLine[];
  type: OrderType;
  table?: number;
  staff?: string;
  pay: PayMethod;
  given?: number;
  discount?: number;
  discountNote?: string;
  deliveryFee?: number;
  customer?: { name: string; phone: string; address?: string };
  cashier?: string;
  /** Udhar: the customer's khata, and what they paid now (the rest goes on the khata). */
  partyId?: string;
  paidNow?: number;
  paidNowPay?: 'cash' | 'online';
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
export function placeOrder(
  input: NewOrder,
  shop: ShopSettings,
  counters: Counter[],
  /** Several devices: take the numbers from the shared online counter (null back = offline range). */
  shared?: { multi: boolean; take: (day: string, counterIds: string[]) => Promise<{ tokens: TokenState; orderNo: number } | null> },
): Promise<Order> {
  return serial(async () => {
    const db = await openStore();
    const now = Date.now();
    const day = businessDay(now, shop.dayStartHour);
    const c = await dayCounters(day, !!shared?.multi);
    const { groups } = groupLines(input.lines, counters, shop.fridgeSlips, shop.slipMode);
    const ids = groups.filter((g) => g.itemId !== ORDER_SLIP_KEY).map((g) => g.counterId);
    const got = shared?.multi ? await shared.take(day, ids) : null;
    const { tokens, next } = got ? issueTokens(groups, counters, got.tokens, got.orderNo + 1, 0) : issueTokens(groups, counters, c.tokens, c.orderNo + 1, c.block.base);
    const number = got ? got.orderNo + 1 : c.orderNo + 1;
    const sub = cartTotal(input.lines);
    const discount = Math.max(0, Math.min(sub, Math.round(input.discount ?? 0)));
    const deliveryFee = input.type === 'delivery' ? Math.max(0, Math.round(input.deliveryFee ?? 0)) : 0;
    const total = sub - discount + deliveryFee;
    const cost = Math.round(input.lines.reduce((t, l) => t + (l.cost ?? 0) * l.qty, 0));
    const given = input.pay === 'cash' && input.given && input.given > total ? input.given : undefined;
    const paidNow = input.pay === 'udhar' ? Math.max(0, Math.min(total, Math.round(input.paidNow ?? 0))) : 0;
    const order: Order = {
      id: newId(),
      updatedAt: now,
      day,
      createdAt: now,
      number,
      ...(got ? { sharedNo: true } : {}),
      lines: input.lines,
      total,
      type: input.type,
      ...(input.type === 'eat' && input.table ? { table: input.table } : {}),
      ...(input.staff ? { staff: input.staff } : {}),
      pay: input.pay,
      ...(given ? { given, change: given - total } : {}),
      sub,
      ...(discount ? { discount, ...(input.discountNote ? { discountNote: input.discountNote } : {}) } : {}),
      ...(deliveryFee ? { deliveryFee } : {}),
      ...(input.customer && (input.customer.phone || input.customer.name) ? { customer: input.customer } : {}),
      ...(cost ? { cost } : {}),
      ...(input.cashier ? { cashier: input.cashier } : {}),
      ...(input.pay === 'udhar' && input.partyId ? { partyId: input.partyId, ...(paidNow ? { paidNow, paidNowPay: input.paidNowPay ?? 'cash' } : {}) } : {}),
      tokens,
      status: 'done',
      deviceId: await getDeviceId(),
    };
    await db.put('orders', [order]);
    // Shared numbers belong to the shop's online counter, not to this device's own range.
    if (!got) await db.setMeta<DayCounters>(dayKey(day, c.block), { tokens: next, orderNo: order.number });
    // Udhar: the unpaid part goes on the customer's khata.
    if (order.partyId && total - paidNow > 0) {
      await db.put('ledger', [{ id: newId(), updatedAt: now, at: now, day, partyId: order.partyId, type: 'udhar', amount: total - paidNow, orderId: order.id, orderNo: order.number, ...(paidNow ? { note: `Bill Rs ${total.toLocaleString('en-US')}, paid Rs ${paidNow.toLocaleString('en-US')} now` } : {}), ...(input.cashier ? { by: input.cashier } : {}) } as LedgerEntry]);
    }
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
    await reverseUdhar(order, printed ? 'cancel' : 'undo');
    if (printed) {
      await db.put('orders', [{ ...order, status: 'cancelled', cancelledAt: Date.now() } as Order]);
      return;
    }
    await db.put('orders', [{ ...order, deleted: true }]);
    if (order.sharedNo) return; // shared numbers are never given back (another device may be past it)
    // The range the order's number came from (own block, or the offline block after it).
    const own = await getNumberBlock();
    const block = { ...own, base: Math.floor(Math.max(0, order.number - 1) / BLOCK) * BLOCK };
    const saved = (await db.getMeta<DayCounters>(dayKey(order.day, block))) ?? { tokens: {}, orderNo: block.base };
    await db.setMeta<DayCounters>(dayKey(order.day, block), {
      tokens: releaseTokens(saved.tokens, order.tokens),
      orderNo: saved.orderNo === order.number ? order.number - 1 : saved.orderNo,
    });
  });
}

/** Owner cancels an order from the Tokens screen (refund). Numbers are never reused. */
/**
 * A customer comes back: some items returned, or more of an item added (same order, same token).
 * `qtys` = the new number of each line (0 = returned). Prices, discount (scaled), stock used and
 * the profit all follow, because they are all worked out from the order's lines. An udhar order's
 * khata moves by the difference. Returns the changed order and the difference
 * (minus = give that much back to the customer, plus = take that much more).
 */
export async function changeOrder(order: Order, qtys: number[], dayStartHour = 5): Promise<{ order: Order; diff: number }> {
  const lines = order.lines.map((l, i) => ({ ...l, qty: Math.max(0, Math.round(qtys[i] ?? l.qty)) })).filter((l) => l.qty > 0);
  if (!lines.length) throw new Error('Nothing left – cancel the order instead.');
  const oldSub = order.sub ?? order.lines.reduce((s, l) => s + l.unitPrice * l.qty, 0);
  const sub = lines.reduce((s, l) => s + l.unitPrice * l.qty, 0);
  const discount = order.discount ? Math.min(sub, Math.round((order.discount * sub) / Math.max(1, oldSub))) : 0;
  const total = Math.max(0, sub - discount + (order.deliveryFee ?? 0));
  const diff = total - order.total;
  const has = (t: Order['tokens'][number]) =>
    t.itemId === ORDER_SLIP_KEY || (t.itemId.startsWith('stall:') ? lines.some((l) => `stall:${l.counterId}` === t.itemId) : lines.some((l) => l.itemId === t.itemId));
  const now = Date.now();
  const paidNow = order.paidNow ? Math.min(order.paidNow, total) : order.paidNow;
  const o: Order = {
    ...order,
    lines,
    sub,
    ...(order.discount ? { discount } : {}),
    total,
    ...(order.cost !== undefined ? { cost: lines.reduce((s, l) => s + (l.cost ?? 0) * l.qty, 0) } : {}),
    tokens: order.tokens.filter(has),
    ...(order.given ? { given: Math.max(order.given + Math.max(0, diff), total), change: Math.max(0, Math.max(order.given + Math.max(0, diff), total) - total) } : {}),
    ...(paidNow !== undefined ? { paidNow } : {}),
    changes: (order.changes ?? 0) + 1,
    changedAt: now,
    lastDiff: diff,
  };
  const db = await openStore();
  await db.put('orders', [o]);
  if (order.partyId) {
    const owedBefore = order.total - (order.paidNow ?? 0);
    const owedAfter = total - (paidNow ?? 0);
    const d = owedAfter - owedBefore;
    if (d) {
      await db.put('ledger', [
        { id: newId(), updatedAt: now, at: now, day: businessDay(now, dayStartHour), partyId: order.partyId, type: d > 0 ? 'udhar' : 'paid', amount: Math.abs(d), orderId: order.id, orderNo: order.number, note: `Order ${order.number} changed`, adj: true } as LedgerEntry,
      ]);
    }
  }
  return { order: o, diff };
}

export async function cancelOrder(order: Order): Promise<Order> {
  const o: Order = { ...order, status: 'cancelled', cancelledAt: Date.now() };
  await (await openStore()).put('orders', [o]);
  await reverseUdhar(order, 'cancel');
  return o;
}

/** A cancelled / undone udhar order: take its udhar off the khata again. */
async function reverseUdhar(order: Order, why: 'cancel' | 'undo'): Promise<void> {
  if (!order.partyId) return;
  const db = await openStore();
  const lines = (await db.all<LedgerEntry>('ledger')).filter((e) => e.orderId === order.id && !e.deleted);
  if (why === 'undo') {
    await db.put('ledger', lines.map((e) => ({ ...e, deleted: true, updatedAt: Date.now() })));
    return;
  }
  const owed = lines.reduce((s, e) => s + (e.type === 'udhar' ? e.amount : -e.amount), 0);
  if (owed > 0) {
    const now = Date.now();
    await db.put('ledger', [{ id: newId(), updatedAt: now, at: now, day: order.day, partyId: order.partyId, type: 'paid', amount: owed, orderId: order.id, orderNo: order.number, note: `Order ${order.number} cancelled`, adj: true } as LedgerEntry]);
  }
}

/* ───────────────────────── Udhar (khata) ───────────────────────── */

export async function loadKhata(): Promise<{ parties: Party[]; ledger: LedgerEntry[] }> {
  const db = await openStore();
  const [parties, ledger] = await Promise.all([db.all<Party>('parties'), db.all<LedgerEntry>('ledger')]);
  return { parties: parties.filter((p) => !p.deleted).sort((a, b) => a.name.localeCompare(b.name)), ledger: ledger.filter((e) => !e.deleted).sort((a, b) => a.at - b.at) };
}

export async function saveParty(p: Party): Promise<void> {
  await (await openStore()).put('parties', [p]);
}

export async function addLedger(e: LedgerEntry): Promise<void> {
  await (await openStore()).put('ledger', [e]);
}

export async function ordersBetween(from: string, to: string): Promise<Order[]> {
  const list = await (await openStore()).ordersBetween<Order>(from, to);
  return list.sort((a, b) => a.createdAt - b.createdAt);
}

/* ───────────────────────── Stock, expenses, activity log ───────────────────────── */

export interface StockData {
  stock: StockItem[];
  moves: StockMove[];
}

/** The stock list and every stock move (both stay small: a few moves a day). */
export async function loadStock(): Promise<StockData> {
  const db = await openStore();
  const [stock, moves] = await Promise.all([db.all<StockItem>('stock'), db.all<StockMove>('moves')]);
  return { stock: stock.sort((a, b) => a.group.localeCompare(b.group) || a.sort - b.sort), moves: moves.sort((a, b) => a.at - b.at) };
}

export async function saveMoves(moves: StockMove[]): Promise<void> {
  if (moves.length) await (await openStore()).put('moves', moves);
}

export async function between<T extends BaseDoc>(col: Collection, from: string, to: string): Promise<T[]> {
  return (await openStore()).between<T>(col, from, to);
}

export async function saveExpense(e: Expense): Promise<void> {
  await (await openStore()).put('expenses', [e]);
}

/** Write one line to the activity log (never blocks the caller). */
export async function log(e: Omit<LogEvent, 'id' | 'updatedAt' | 'device' | 'day'> & { day?: string }, dayStartHour = 5): Promise<void> {
  try {
    const at = e.at ?? Date.now();
    const doc: LogEvent = { id: newId(), updatedAt: at, device: await getDeviceId(), day: e.day ?? businessDay(at, dayStartHour), ...e, at };
    await (await openStore()).put('logs', [doc]);
  } catch {
    /* the log must never stop the shop */
  }
}
