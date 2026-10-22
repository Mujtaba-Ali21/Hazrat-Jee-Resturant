/**
 * The app's memory while it runs ("state"), and the actions the screens call.
 *
 * Built with zustand: any screen can read a value with
 *     const total = useApp((s) => s.cart)
 * and React redraws that screen when the value changes.
 *
 * The real data lives in the database (data/repo.ts); this keeps a copy of
 * the menu for fast drawing, plus things like the order being taken now.
 */
import { create } from 'zustand';
import { addLine, cartTotal, defaultChoices, makeLine, removeOneOfItem, setQty, type Pick } from '../core/cart';
import { checkPin } from '../core/pin';
import { buildSlips, type Slip, type TokenState } from '../core/slips';
import type { BaseDoc, Collection, Item, Order, OrderLine, OrderType, PayMethod, PrinterConfig, ShopSettings } from '../core/types';
import { buzz } from '../platform/device';
import * as repo from '../data/repo';
import { printSlips, type PrintProgress } from '../printing/printer';
import { sync } from '../sync/sync';

/* ───────────────────────── Navigation ───────────────────────── */

export type Tab = 'order' | 'tokens' | 'sales' | 'menu';

/** Screens that open on top of the tabs (like pages in a book). */
export type Screen =
  | { name: 'settings' }
  | { name: 'printer' }
  | { name: 'backup' }
  | { name: 'pin' }
  | { name: 'item'; id?: string }
  | { name: 'counters' }
  | { name: 'categories' }
  | { name: 'optionGroups' };

/** What happened to the last order's slips. */
export interface LastOrder {
  order: Order;
  slips: Slip[];
  state: 'printing' | 'printed' | 'failed' | 'preview';
  progress?: PrintProgress;
  /** How many slips reached the printer. */
  sent: number;
  error?: string;
  /** Order was just taken: "Undo" is offered until this time. */
  undoUntil: number;
}

/** Owner screens stay unlocked this long after the last use. */
const UNLOCK_MS = 10 * 60_000;

interface AppState {
  phase: 'loading' | 'setup' | 'ready' | 'error';
  error: string | null;

  shop: ShopSettings | null;
  categories: repo.MenuData['categories'];
  counters: repo.MenuData['counters'];
  optionGroups: repo.MenuData['optionGroups'];
  items: Item[];
  printer: PrinterConfig;

  tab: Tab;
  stack: Screen[];
  /** Owner screens (sales, menu, settings) are open until this time. */
  unlockedUntil: number;
  /** A screen waiting for the PIN to be typed. */
  pinFor: { tab?: Tab; screen?: Screen } | null;

  // The order being taken
  cart: OrderLine[];
  orderType: OrderType;
  /** Table for "Eat here" orders (restaurants with tables), or null. */
  table: number | null;
  pay: PayMethod;
  given: number | null;
  next: { day: string; tokens: TokenState; orderNo: number; first: number };
  last: LastOrder | null;
  /** Skip button for the tear-off pause. */
  skip: { now?: () => void };

  toast: { text: string; kind: 'info' | 'error'; id: number } | null;

  // actions
  start(): Promise<void>;
  reloadMenu(): Promise<void>;
  setupShop(kind: 'sample' | 'blank', nameEn: string, nameUr: string): Promise<void>;
  linkedShop(): Promise<void>;

  go(tab: Tab): void;
  open(screen: Screen): void;
  back(): boolean;
  unlock(pin: string): boolean;
  lockNow(): void;
  touchOwner(): void;
  isUnlocked(): boolean;

  tapItem(item: Item, sizeId?: string): void;
  addPick(p: Pick): void;
  minusItem(itemId: string, sizeId?: string): void;
  setLineQty(key: string, qty: number): void;
  clearCart(): void;
  setOrderType(t: OrderType): void;
  setTable(n: number | null): void;
  setPay(p: PayMethod): void;
  setGiven(n: number | null): void;

  placeOrder(): Promise<void>;
  reprint(order: Order, onlySlip?: number): Promise<void>;
  undoLast(): Promise<void>;
  newOrder(): void;
  refreshNext(): Promise<void>;

  saveShop(patch: Partial<ShopSettings>): Promise<void>;
  saveDocs<T extends BaseDoc>(col: Collection, docs: T[]): Promise<void>;
  deleteDoc<T extends BaseDoc>(col: Collection, doc: T): Promise<void>;
  setPrinter(cfg: PrinterConfig): Promise<void>;

  say(text: string, kind?: 'info' | 'error'): void;
}

export const useApp = create<AppState>()((set, get) => ({
  phase: 'loading',
  error: null,
  shop: null,
  categories: [],
  counters: [],
  optionGroups: [],
  items: [],
  printer: repo.DEFAULT_PRINTER,

  tab: 'order',
  stack: [],
  unlockedUntil: 0,
  pinFor: null,

  cart: [],
  orderType: 'parcel',
  table: null,
  pay: 'cash',
  given: null,
  next: { day: '', tokens: {}, orderNo: 1, first: 1 },
  last: null,
  skip: {},
  toast: null,

  /* ───────────── Start-up ───────────── */

  async start() {
    try {
      await get().reloadMenu();
      set({ printer: await repo.getPrinter() });
      // When the online backup brings in changes (e.g. menu edited on the website), redraw.
      sync.onPulled = (cols) => {
        if (cols.some((c) => c !== 'orders' && c !== 'devices')) void get().reloadMenu();
        else void get().refreshNext();
      };
      await sync.init();
      const shop = get().shop;
      set({ phase: shop ? 'ready' : 'setup' });
      if (shop) await get().refreshNext();
    } catch (e) {
      set({ phase: 'error', error: String((e as Error)?.message ?? e) });
    }
  },

  async reloadMenu() {
    const m = await repo.loadMenu();
    set({ shop: m.shop, categories: m.categories, counters: m.counters, optionGroups: m.optionGroups, items: m.items });
    if (!get().cart.length) set({ orderType: defaultType(m.shop) });
    if (m.shop && get().phase === 'setup') set({ phase: 'ready' });
  },

  async setupShop(kind, nameEn, nameUr) {
    await repo.startShop(kind, nameEn, nameUr);
    await get().reloadMenu();
    set({ phase: 'ready' });
    await get().refreshNext();
    sync.soon();
  },

  /** After linking to an existing shop with its code, the menu arrives from online. */
  async linkedShop() {
    await get().reloadMenu();
    if (get().shop) {
      set({ phase: 'ready' });
      await get().refreshNext();
    }
  },

  /* ───────────── Navigation and owner lock ───────────── */

  go(tab) {
    const needsOwner = tab === 'sales' || tab === 'menu';
    if (needsOwner && !get().isUnlocked()) {
      set({ pinFor: { tab }, stack: [...get().stack, { name: 'pin' }] });
      return;
    }
    if (needsOwner) get().touchOwner();
    set({ tab, stack: [] });
    if (tab === 'order') void get().refreshNext();
  },

  open(screen) {
    // Settings and menu editors are for the owner. The printer screen is open to everyone
    // (a cashier must be able to reconnect the printer).
    const ownerOnly = screen.name !== 'printer' && screen.name !== 'pin';
    if (ownerOnly && !get().isUnlocked()) {
      set({ pinFor: { screen }, stack: [...get().stack, { name: 'pin' }] });
      return;
    }
    if (ownerOnly) get().touchOwner();
    set({ stack: [...get().stack, screen] });
  },

  /** Android back button / "Back" links. Returns false when there was nothing to close. */
  back() {
    const stack = get().stack;
    if (stack.length) {
      const top = stack[stack.length - 1];
      set({ stack: stack.slice(0, -1), ...(top.name === 'pin' ? { pinFor: null } : {}) });
      return true;
    }
    if (get().tab !== 'order') {
      set({ tab: 'order' });
      return true;
    }
    return false;
  },

  unlock(pin) {
    if (!checkPin(pin, get().shop?.pin ?? null)) return false;
    const target = get().pinFor;
    const stack = get().stack.filter((s) => s.name !== 'pin');
    set({ unlockedUntil: Date.now() + UNLOCK_MS, pinFor: null, stack });
    if (target?.tab) set({ tab: target.tab, stack: [] });
    if (target?.screen) set({ stack: [...stack, target.screen] });
    return true;
  },

  lockNow() {
    set({ unlockedUntil: 0, tab: 'order', stack: [] });
  },

  touchOwner() {
    set({ unlockedUntil: Date.now() + UNLOCK_MS });
  },

  isUnlocked() {
    // No PIN set yet → owner screens are open (Settings shows a reminder to set one).
    if (!get().shop?.pin) return true;
    return Date.now() < get().unlockedUntil;
  },

  /* ───────────── Taking an order ───────────── */

  tapItem(item, sizeId) {
    if (!item.available) return;
    buzz('tap');
    get().addPick({
      item,
      sizeId: sizeId ?? item.sizes[0]?.id,
      choiceIds: defaultChoices(item, get().optionGroups),
      qty: 1,
    });
  },

  addPick(p) {
    const line = makeLine(p, get().optionGroups);
    set({ cart: addLine(get().cart, line), given: null });
  },

  minusItem(itemId, sizeId) {
    buzz('tap');
    set({ cart: removeOneOfItem(get().cart, itemId, sizeId), given: null });
  },

  setLineQty(key, qty) {
    set({ cart: setQty(get().cart, key, qty), given: null });
  },

  clearCart() {
    set({ cart: [], given: null, orderType: defaultType(get().shop), table: null, pay: 'cash' });
  },

  setOrderType(orderType) {
    set({ orderType, ...(orderType === 'parcel' ? { table: null } : {}) });
  },

  setTable(table) {
    set({ table });
  },

  setPay(pay) {
    set({ pay, given: pay === 'cash' ? get().given : null });
  },

  setGiven(given) {
    set({ given });
  },

  /** "Print" was pressed: save the order, then print its slips. */
  async placeOrder() {
    const { cart, shop, counters, orderType, table, pay, given, printer } = get();
    if (!cart.length || !shop) return;
    let order: Order;
    try {
      order = await repo.placeOrder({ lines: cart, type: orderType, table: table ?? undefined, pay, given: given ?? undefined }, shop, counters);
    } catch (e) {
      get().say('Could not save the order: ' + String((e as Error)?.message ?? e), 'error');
      return;
    }
    buzz('ok');
    const slips = buildSlips(order, { shop, counters });
    const preview = printer.kind === 'none' || printer.kind === 'preview';
    set({
      cart: [],
      given: null,
      orderType: defaultType(shop),
      table: null,
      pay: 'cash',
      last: { order, slips, state: preview ? 'preview' : 'printing', sent: 0, undoUntil: Date.now() + 10_000 },
    });
    sync.soon();
    void get().refreshNext();
    if (!preview) await runPrint(order, slips);
  },

  async reprint(order, onlySlip) {
    const { shop, counters, printer } = get();
    if (!shop) return;
    const all = buildSlips(order, { shop, counters });
    const slips = onlySlip === undefined ? all : [all[onlySlip]].filter(Boolean);
    if (printer.kind === 'none' || printer.kind === 'preview') {
      get().say('No printer is set up. Choose one in Settings → Printer.', 'error');
      return;
    }
    try {
      await printSlips(slips, printer, { skip: get().skip });
      get().say(slips.length === 1 ? 'Slip printed again' : `${slips.length} slips printed again`);
    } catch (e) {
      get().say(String((e as Error)?.message ?? e), 'error');
    }
  },

  async undoLast() {
    const last = get().last;
    if (!last) return;
    // If any slip came out, someone may hold it: then the numbers must not be used again.
    const printed = last.state === 'printed' || last.state === 'printing' || last.sent > 0;
    await repo.undoOrder(last.order, printed);
    // Put the items back so the cashier can fix the order and print again.
    set({ last: null, cart: last.order.lines, orderType: last.order.type, table: last.order.table ?? null, pay: last.order.pay });
    get().say(printed ? 'Order cancelled. Tear up its slips – the numbers are not used again.' : 'Order undone.');
    sync.soon();
    void get().refreshNext();
  },

  newOrder() {
    set({ last: null, tab: 'order', stack: [] });
  },

  async refreshNext() {
    const shop = get().shop;
    if (!shop) return;
    const n = await repo.nextTokens(shop.dayStartHour);
    set({ next: { day: n.day, tokens: n.next, orderNo: n.orderNo, first: n.first } });
  },

  /* ───────────── Settings and menu changes ───────────── */

  async saveShop(patch) {
    const shop = get().shop;
    if (!shop) return;
    const next = { ...shop, ...patch, updatedAt: Date.now() };
    await repo.saveDocs('settings', [next]);
    set({ shop: next });
    sync.soon();
  },

  async saveDocs(col, docs) {
    await repo.saveDocs(col, docs);
    await get().reloadMenu();
    sync.soon();
  },

  async deleteDoc(col, doc) {
    await repo.deleteDoc(col, doc);
    await get().reloadMenu();
    sync.soon();
  },

  async setPrinter(cfg) {
    await repo.setPrinter(cfg);
    set({ printer: cfg });
  },

  say(text, kind = 'info') {
    set({ toast: { text, kind, id: Date.now() } });
  },
}));

/** Restaurants with tables mostly serve people sitting down; stalls mostly parcel. */
function defaultType(shop: ShopSettings | null): OrderType {
  return shop && shop.tables > 0 ? 'eat' : 'parcel';
}

/** Print the slips of the order that was just taken, and keep the Done screen up to date. */
async function runPrint(order: Order, slips: Slip[]) {
  const { printer, skip } = useApp.getState();
  const update = (patch: Partial<LastOrder>) => {
    const last = useApp.getState().last;
    if (last?.order.id === order.id) useApp.setState({ last: { ...last, ...patch } });
  };
  try {
    await printSlips(slips, printer, { onProgress: (progress) => update({ progress, sent: progress.index }), skip });
    update({ state: 'printed', progress: undefined, sent: slips.length });
  } catch (e) {
    buzz('warn');
    update({ state: 'failed', error: String((e as Error)?.message ?? e), progress: undefined });
  }
}

/** Try printing the last order again after a failure (from the Done screen). */
export async function retryLastPrint(): Promise<void> {
  const last = useApp.getState().last;
  if (!last) return;
  useApp.setState({ last: { ...last, state: 'printing', error: undefined } });
  await runPrint(last.order, last.slips);
}

/** Total of the cart (handy for screens). */
export const useCartTotal = () => useApp((s) => cartTotal(s.cart));
