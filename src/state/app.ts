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
import { BRAND } from '../brand';
import { create } from 'zustand';
import { addLine, cartTotal, defaultChoices, makeLine, removeOneOfItem, setQty, type Pick } from '../core/cart';
import { checkPin, makePin } from '../core/pin';
import { LICENCE } from '../config/licence';
import type { LicenceState, LicenceStatus } from '../core/licence';
import { buildSlips, type Slip, type SlipContext, type TokenState } from '../core/slips';
import { businessDay } from '../core/time';
import type { BaseDoc, Collection, Item, Lang, LedgerEntry, Orient, Order, OrderLine, OrderType, Party, PayMethod, PrinterConfig, Shift, ShopSettings, StockItem, StockMove } from '../core/types';
import { currentShift, nextChange } from '../core/shifts';
import { newId } from '../core/ids';
import { unitCosts, useCost, useOf } from '../core/inventory';
import { heartbeat } from '../data/devices';
import { openStore } from '../data/store';
import { buzz, isNative } from '../platform/device';
import * as lic from '../data/licence';
import * as repo from '../data/repo';
import * as updates from '../data/updates';
import { printSlips, warmUpPrinting, type PrintProgress } from '../printing/printer';
import { isSharedShop, peekShared, resetShared, takeShared } from '../sync/tokens';
import { checkBinding, guarded, lastBinding, overDeviceLimit } from '../sync/licBind';

/**
 * The licence as it may be used HERE: one licence = one shop (checked online), and no more
 * devices than Vyranium allows. Otherwise the shop sees the demo with the reason why.
 */
async function protect(st: LicenceState, check: boolean): Promise<LicenceStatus> {
  const L = lic.statusOf(st);
  if (L.demo || !L.id) return L;
  const demo = lic.statusOf({ ...st, code: undefined, payload: undefined, queue: undefined });
  const b = check ? await checkBinding(L.id, L.name ?? '') : (await lastBinding()) ?? (await checkBinding(L.id, L.name ?? ''));
  return guarded(L, demo, b, await overDeviceLimit(L.features.dev));
}
import { sync } from '../sync/sync';

/* ───────────────────────── Navigation ───────────────────────── */

/** 'sales' is the Insights tab (sales, cost, profit). */
export type Tab = 'order' | 'tokens' | 'sales' | 'stock' | 'menu';

/** Screens that open on top of the tabs (like pages in a book). */
export type Screen =
  | { name: 'settings' }
  | { name: 'printer' }
  | { name: 'backup' }
  | { name: 'pin' }
  | { name: 'item'; id?: string }
  | { name: 'counters' }
  | { name: 'categories' }
  | { name: 'optionGroups' }
  | { name: 'licence' }
  | { name: 'stockItem'; id?: string }
  | { name: 'count' }
  | { name: 'expenses' }
  | { name: 'activity' }
  | { name: 'khata'; kind?: 'customer' | 'supplier' }
  | { name: 'party'; id: string }
  | { name: 'stockHelp' }
  | { name: 'dayMenu' }
  | { name: 'bill' }
  | { name: 'updates' };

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
  /** Who is doing the work (Settings → Staff), or null. */
  staff: string | null;
  pay: PayMethod;
  given: number | null;
  next: { day: string; tokens: TokenState; orderNo: number; first: number };
  last: LastOrder | null;
  /** Skip button for the tear-off pause. */
  skip: { now?: () => void };

  toast: { text: string; kind: 'info' | 'error'; id: number } | null;

  /** Licence (see core/licence.ts): what this device may do right now. */
  licence: LicenceStatus;
  licState: LicenceState | null;

  /** Stock (inventory): items, every move, and the price of one unit of each. */
  stock: StockItem[];
  moves: StockMove[];
  costs: Record<string, number>;
  /** Screen language on THIS device. */
  lang: Lang;
  /** Screen turning on this device. */
  orient: Orient;
  /** Who is at the counter on this device (printed on bills, shown in Insights). */
  cashier: string;
  /** Checkout extras for the order being taken. */
  discount: number;
  discountNote: string;
  deliveryFee: number;
  customer: { name: string; phone: string; address: string };
  /** Orders taken today (for the demo's daily limit). */
  ordersToday: number;

  /** Udhar: people with a khata, and every khata line. */
  parties: Party[];
  ledger: LedgerEntry[];
  /** Udhar at checkout: whose khata, and what they paid now. */
  partyId: string | null;
  paidNow: number;
  /** How the part paid now came in. */
  paidNowPay: 'cash' | 'online';

  /** Day / evening menu: a hand switch on this device (lasts until the clock's next change-over). */
  shiftManual: { shift: Shift; until: number } | null;
  /** Bumped every minute so the menu follows the clock. */
  clockTick: number;

  /** App update over the internet (see data/updates.ts). */
  update: { state: 'idle' | 'checking' | 'downloading' | 'ready' | 'error' | 'needs-app'; version?: string; notes?: string; error?: string };

  // actions
  start(): Promise<void>;
  reloadMenu(): Promise<void>;
  /** Owner / Vyranium: delete every sale, udhar entry, stock movement and expense (all devices). */
  startFresh(parties: boolean): Promise<number>;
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
  setStaff(name: string | null): void;
  setPay(p: PayMethod): void;
  setGiven(n: number | null): void;
  setDiscount(n: number, note?: string): void;
  setDelivery(fee: number, customer: { name: string; phone: string; address: string }): void;
  setLang(l: Lang): Promise<void>;
  setOrient(o: Orient): Promise<void>;
  setCashier(name: string): Promise<void>;
  reloadStock(): Promise<void>;
  addMoves(moves: StockMove[]): Promise<void>;
  reloadKhata(): Promise<void>;
  /** Add (or change) a customer / supplier. Returns the saved record. */
  saveParty(p: Partial<Party> & { kind: Party['kind']; name: string }): Promise<Party>;
  /** Add a line to a khata (udhar or payment). */
  addLedger(e: Omit<LedgerEntry, 'id' | 'updatedAt' | 'at' | 'day'> & { at?: number }): Promise<void>;
  setUdhar(partyId: string | null, paidNow?: number, how?: 'cash' | 'online'): void;
  /** The menu showing now ('day' / 'night'), or null when the shop has one menu. */
  shiftNow(): Shift | null;
  /** Change the shift by hand (Settings → Shifts, after the owner PIN). */
  switchShift(shift: Shift): boolean;
  /** Look for an app update now (and download it). */
  checkUpdate(manual?: boolean): Promise<void>;
  /** Restart into a downloaded update (only when no order is open). */
  applyUpdate(): Promise<void>;

  placeOrder(): Promise<void>;
  refreshLicence(online?: boolean, control?: boolean): Promise<void>;
  enterLicence(code: string): Promise<string | null>;
  /** Settings for building slips, with the licence's DEMO stamp / shop name. */
  slipCtx(): SlipContext;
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
  staff: null,
  pay: 'cash',
  given: null,
  next: { day: '', tokens: {}, orderNo: 1, first: 1 },
  last: null,
  skip: {},
  toast: null,
  licence: lic.statusOf({ firstRun: Date.now(), maxSeen: 0 }),
  stock: [],
  moves: [],
  costs: {},
  lang: 'both',
  orient: 'auto',
  cashier: '',
  discount: 0,
  discountNote: '',
  deliveryFee: 0,
  customer: { name: '', phone: '', address: '' },
  licState: null,
  ordersToday: 0,
  parties: [],
  ledger: [],
  partyId: null,
  paidNow: 0,
  paidNowPay: 'cash',
  shiftManual: null,
  clockTick: 0,
  update: { state: 'idle' },

  /* ───────────── Start-up ───────────── */

  async start() {
    try {
      await get().reloadMenu();
      await get().reloadStock();
      await get().reloadKhata();
      const meta = await openStore();
      // The shop asked for one menu for now (no day shift): switch shifts off once.
      // The owner can turn them back on in Settings → Shifts.
      // (Marked in the shop's own settings, so it happens once per shop, not once per device.)
      {
        const sh = get().shop;
        if (sh && sh.payMethods.some((m) => m === 'jazzcash' || m === 'easypaisa'))
          await get().saveShop({ payMethods: (['cash', 'online', 'card'] as PayMethod[]).filter((m) => m === 'online' || sh.payMethods.includes(m)) });
        if (sh && !sh.shiftsReset1) await get().saveShop({ shiftsReset1: true, ...(sh.shifts?.on ? { shifts: { ...sh.shifts, on: false } } : {}) });
      }
      const manual = await meta.getMeta<{ shift: Shift; until: number }>('shiftManual');
      if (manual) set({ shiftManual: manual });
      setInterval(() => set({ clockTick: Date.now() }), 60_000);
      set({
        printer: await repo.getPrinter(),
        lang: (await meta.getMeta<Lang>('lang')) ?? get().shop?.lang ?? (get().shop?.showUrdu === false ? 'en' : 'both'),
        cashier: (await meta.getMeta<string>('cashier')) ?? '',
      });
      applyLang(get().lang);
      {
        const tablet = Math.min(screen.width, screen.height) >= 600;
        set({ orient: (await meta.getMeta<Orient>('orient')) ?? (tablet ? 'auto' : 'portrait') });
        void applyOrient(get().orient);
      }
      // When the online backup brings in changes (e.g. menu edited on another device), redraw.
      sync.onPulled = (cols) => {
        if (cols.some((c) => ['settings', 'counters', 'categories', 'optionGroups', 'items'].includes(c))) void get().reloadMenu();
        if (cols.some((c) => c === 'stock' || c === 'moves')) void get().reloadStock();
        if (cols.some((c) => c === 'parties' || c === 'ledger')) void get().reloadKhata();
        if (cols.includes('control')) {
          void get().refreshLicence(false, true);
          void get().checkUpdate();
        }
        void get().refreshNext();
      };
      await sync.init();
      await get().refreshLicence();
      // A tapped Vyranium link (…#vyr=CODE) brings a licence / control code.
      {
        const st = get().licState ?? (await lic.loadLicence());
        const r = await lic.fromLink(st);
        if (r.result) {
          if (r.result.ok) {
            set({ licState: r.st, licence: lic.statusOf(r.st) });
            get().say(r.result.how === 'queued' ? 'Vyranium change saved – it starts at the set time.' : 'Vyranium code applied.');
            sync.soon();
          } else get().say(r.result.error, 'error');
        }
      }
      watchLicence();
      watchUpdates();
      // Demo build: open straight into a filled sample shop.
      if (import.meta.env.VITE_DEMO) {
        if (!get().shop) await repo.startShop('sample', BRAND.demoShop.nameEn, BRAND.demoShop.nameUr);
        await get().reloadMenu();
        await get().reloadStock();
        const { fillDemo, demoPriced } = await import('../data/demo');
        const priced = demoPriced(get().items).filter((i, k) => i !== get().items[k]);
        if (priced.length) {
          await repo.saveDocs('items', priced);
          await get().reloadMenu();
        }
        await fillDemo(get().shop!, get().items, get().optionGroups, get().stock);
        await get().reloadStock();
        await get().reloadKhata();
        if (!get().cashier) set({ cashier: 'Imran' });
        if (!get().licState?.payload) {
          const { DEMO_CODE } = await import('../brand/demo-code');
          await get().enterLicence(DEMO_CODE);
        }
      }
      const shop = get().shop;
      set({ phase: shop ? 'ready' : 'setup' });
      if (shop) await get().refreshNext();
      // Fonts and the bill logo ready before the first order (a slow tablet saves a second or two).
      if (shop) setTimeout(() => void warmUpPrinting(get().printer.paper, get().slipCtx().logo ?? undefined), 1500);
    } catch (e) {
      set({ phase: 'error', error: String((e as Error)?.message ?? e) });
    }
  },

  async startFresh(parties) {
    const shop = get().shop;
    const n = await repo.resetBusiness({ parties });
    const day = businessDay(Date.now(), shop?.dayStartHour ?? 5);
    await repo.clearDayCounters(day);
    void resetShared(day);
    const now = Date.now();
    await get().saveShop({ resetAt: now });
    await repo.setMeta('resetSeen', now);
    await repo.log({ at: now, kind: 'settings', text: `Started fresh: ${n} records cleared${parties ? ' (customers and suppliers too)' : ''}` }, shop?.dayStartHour);
    set({ cart: [], last: null });
    await Promise.all([get().reloadStock(), get().reloadKhata(), get().refreshNext(), get().refreshLicence()]);
    sync.soon();
    return n;
  },

  async reloadMenu() {
    const m = await repo.loadMenu();
    set({ shop: m.shop, categories: m.categories, counters: m.counters, optionGroups: m.optionGroups, items: m.items });
    // "Start fresh" done on another device: clear this device's token counters once.
    if (m.shop?.resetAt && m.shop.resetAt > ((await repo.getMeta<number>('resetSeen')) ?? 0)) {
      await repo.clearDayCounters(businessDay(Date.now(), m.shop.dayStartHour));
      await repo.setMeta('resetSeen', m.shop.resetAt);
      void get().refreshNext();
      void get().reloadStock();
      void get().reloadKhata();
    }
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
    const needsOwner = tab === 'sales' || tab === 'menu' || tab === 'stock';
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
    // The udhar khata is open too: the cashier writes down money a customer brings back (it is logged with their name).
    const ownerOnly = !['printer', 'pin', 'licence', 'khata', 'party', 'stockHelp'].includes(screen.name);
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
    set({ cart: [], given: null, orderType: defaultType(get().shop), table: null, staff: null, pay: 'cash', ...clearExtras() });
  },

  setOrderType(orderType) {
    set({
      orderType,
      ...(orderType !== 'eat' ? { table: null } : {}),
      ...(orderType === 'delivery' && !get().deliveryFee ? { deliveryFee: get().shop?.deliveryFee ?? 0 } : {}),
      ...(orderType !== 'delivery' ? { deliveryFee: 0 } : {}),
    });
  },

  setTable(table) {
    set({ table });
  },

  setStaff(staff) {
    set({ staff });
  },

  setPay(pay) {
    set({ pay, given: pay === 'cash' ? get().given : null });
  },

  setGiven(given) {
    set({ given });
  },

  setDiscount(discount, note) {
    set({ discount: Math.max(0, Math.round(discount)), discountNote: note ?? get().discountNote, given: null });
  },

  setDelivery(deliveryFee, customer) {
    set({ deliveryFee: Math.max(0, Math.round(deliveryFee)), customer, given: null });
  },

  async setOrient(orient) {
    await (await openStore()).setMeta('orient', orient);
    set({ orient });
    await applyOrient(orient);
  },

  async setLang(lang) {
    await (await openStore()).setMeta('lang', lang);
    set({ lang });
    applyLang(lang);
  },

  async setCashier(cashier) {
    const name = cashier.trim().slice(0, 24);
    await (await openStore()).setMeta('cashier', name);
    set({ cashier: name });
    void repo.log({ at: Date.now(), kind: 'login', text: name ? `${name} is now at the counter` : 'Counter name cleared', by: name }, get().shop?.dayStartHour);
  },

  async reloadStock() {
    const { stock, moves } = await repo.loadStock();
    set({ stock, moves, costs: unitCosts(stock, moves) });
  },

  async addMoves(moves) {
    await repo.saveMoves(moves);
    await get().reloadStock();
    sync.soon();
  },

  async reloadKhata() {
    const { parties, ledger } = await repo.loadKhata();
    set({ parties, ledger });
  },

  async saveParty(p) {
    const old = p.id ? get().parties.find((x) => x.id === p.id) : undefined;
    const doc: Party = { ...(old ?? {}), ...p, id: p.id ?? newId(), updatedAt: Date.now(), name: p.name.trim().slice(0, 40) } as Party;
    await repo.saveParty(doc);
    await get().reloadKhata();
    sync.soon();
    return doc;
  },

  async addLedger(e) {
    const at = e.at ?? Date.now();
    const doc = { ...e, id: newId(), updatedAt: at, at, day: businessDay(at, get().shop?.dayStartHour ?? 5), ...(get().cashier && !e.by ? { by: get().cashier } : {}) } as LedgerEntry;
    await repo.addLedger(doc);
    const p = get().parties.find((x) => x.id === e.partyId);
    void repo.log({ at, kind: 'expense', text: `Udhar ${e.type === 'paid' ? (p?.kind === 'supplier' ? 'paid to' : 'received from') : 'given to'} ${p?.name ?? '?'}`, amount: e.amount, by: get().cashier || undefined }, get().shop?.dayStartHour);
    await get().reloadKhata();
    sync.soon();
  },

  setUdhar(partyId, paidNow = 0, how) {
    set({ partyId, paidNow: Math.max(0, Math.round(paidNow)), ...(how ? { paidNowPay: how } : {}) });
  },

  async checkUpdate(manual = false) {
    const st = get().update.state;
    if (st === 'downloading' || st === 'checking') return;
    if (!updates.supported()) {
      if (manual) get().say('Updates come by themselves on the website. On the phone app they arrive over WiFi.');
      return;
    }
    set({ update: { state: 'checking' } });
    try {
      const found = await updates.findUpdate(APP_VERSION, get().licence.id);
      if (!found) {
        const ready = await (await openStore()).getMeta<{ v: string; n?: string }>('updateReady');
        set({ update: ready ? { state: 'ready', version: ready.v, notes: ready.n } : { state: 'idle' } });
        if (manual && !ready) get().say(`You have the newest version (${APP_VERSION}).`);
        return;
      }
      void updates.shareNotice(found.raw, found.notice).then(() => sync.soon());
      set({ update: { state: 'downloading', version: found.notice.v, notes: found.notice.note } });
      const r = await updates.downloadUpdate(found.notice);
      set({ update: r.state === 'error' ? { state: 'error', error: r.error } : { state: r.state, version: 'version' in r ? r.version : undefined, notes: 'notes' in r ? r.notes : undefined } });
      if (r.state === 'ready') void repo.log({ at: Date.now(), kind: 'settings', text: `App update ${found.notice.v} downloaded – starts on next open` }, get().shop?.dayStartHour);
    } catch (e) {
      set({ update: { state: 'error', error: String((e as Error)?.message ?? e) } });
    }
  },

  async applyUpdate() {
    if (get().cart.length) {
      get().say('Finish or clear the open order first.', 'error');
      return;
    }
    await updates.applyNow();
  },

  shiftNow() {
    return currentShift(get().shop?.shifts, Date.now(), get().shiftManual);
  },

  switchShift(shift) {
    const s = get().shop?.shifts;
    if (!s?.on) return true;
    const now = Date.now();
    const manual = { shift, until: nextChange(s, now) };
    set({ shiftManual: manual });
    void openStore().then((db) => db.setMeta('shiftManual', manual));
    void repo.log({ at: now, kind: 'menu', text: `Shift changed to ${shift === 'day' ? (s.dayName || 'day shift') : 'evening shift'}`, by: get().cashier || undefined }, get().shop?.dayStartHour);
    return true;
  },

  /** "Print" was pressed: save the order, then print its slips. */
  async placeOrder() {
    const { cart, shop, counters, orderType, table, staff, pay, given, printer } = get();
    if (!cart.length || !shop) return;
    // Licence: locked, or the demo's daily limit reached → no new orders.
    await get().refreshLicence();
    const L = get().licence;
    if (orderType === 'delivery' && !L.features.del) {
      get().say('Delivery orders are switched off for this shop.', 'error');
      return;
    }
    if (!L.usable) {
      get().say('This app is locked. Enter a licence code to continue.', 'error');
      get().open({ name: 'licence' });
      return;
    }
    if (pay === 'udhar' && !get().partyId) {
      get().say('Udhar: choose whose khata it goes on.', 'error');
      return;
    }
    if (L.demo && !import.meta.env.VITE_DEMO && get().ordersToday >= LICENCE.demoOrdersPerDay) {
      get().say(`Demo limit: ${LICENCE.demoOrdersPerDay} orders a day. Get a licence to take more.`, 'error');
      get().open({ name: 'licence' });
      return;
    }
    let order: Order;
    try {
      // Copy each line's recipe and cost into the order (stock goes down, profit is known).
      const { items, optionGroups, costs, discount, discountNote, deliveryFee, customer, cashier } = get();
      const lines = cart.map((l) => {
        const item = items.find((i) => i.id === l.itemId);
        if (!item) return l;
        const use = useOf(item, l.sizeId, l.options.map((o) => o.choiceId), optionGroups, items);
        return Object.keys(use).length ? { ...l, use, cost: useCost(use, costs) } : l;
      });
      order = await repo.placeOrder({
        lines, type: orderType, table: table ?? undefined, staff: staff ?? undefined, pay, given: given ?? undefined,
        discount, discountNote, deliveryFee: orderType === 'delivery' ? deliveryFee : 0,
        customer: orderType === 'delivery' || customer.phone ? customer : undefined, cashier: cashier || undefined,
        ...(pay === 'udhar' ? { partyId: get().partyId ?? undefined, paidNow: get().paidNow, paidNowPay: get().paidNowPay } : {}),
      }, shop, counters, { multi: await isSharedShop(), take: takeShared });
      if (order.partyId) void get().reloadKhata();
    } catch (e) {
      get().say('Could not save the order: ' + String((e as Error)?.message ?? e), 'error');
      return;
    }
    buzz('ok');
    set({ ordersToday: get().ordersToday + 1 });
    const slips = buildSlips(order, get().slipCtx());
    const preview = printer.kind === 'none' || printer.kind === 'preview';
    set({
      cart: [],
      given: null,
      orderType: defaultType(shop),
      table: null,
      staff: null,
      pay: 'cash',
      ...clearExtras(),
      last: { order, slips, state: preview ? 'preview' : 'printing', sent: 0, undoUntil: Date.now() + 10_000 },
    });
    sendHeartbeat();
    sync.soon();
    void get().refreshNext();
    if (!preview) await runPrint(order, slips);
  },

  async reprint(order, onlySlip) {
    const { shop, printer } = get();
    if (!shop) return;
    const all = buildSlips(order, get().slipCtx());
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
    if (last.order.partyId) void get().reloadKhata();
    void repo.log({ at: Date.now(), kind: 'undo', text: `Order ${last.order.number} ${printed ? 'cancelled after printing' : 'undone'}`, amount: -last.order.total, by: get().cashier || undefined }, get().shop?.dayStartHour);
    // Put the items back so the cashier can fix the order and print again.
    set({
      last: null, cart: last.order.lines, orderType: last.order.type, table: last.order.table ?? null, staff: last.order.staff ?? null, pay: last.order.pay,
      discount: last.order.discount ?? 0, discountNote: last.order.discountNote ?? '', deliveryFee: last.order.deliveryFee ?? 0,
      partyId: last.order.partyId ?? null, paidNow: last.order.paidNow ?? 0, paidNowPay: last.order.paidNowPay === 'online' ? 'online' : 'cash',
      customer: { name: last.order.customer?.name ?? '', phone: last.order.customer?.phone ?? '', address: last.order.customer?.address ?? '' },
    });
    get().say(printed ? 'Order cancelled. Tear up its slips – the numbers are not used again.' : 'Order undone.');
    sync.soon();
    void get().refreshNext();
  },

  /** Work out the licence again (and, with internet, look for a newer code). */
  async refreshLicence(online = false, control = false) {
    let st = get().licState ?? (await lic.loadLicence());
    const before = st.payload?.i;
    st = await lic.touchClock(st, sync.serverTime);
    if (control || online) st = await lic.fromControl(st);
    if (online) st = await lic.checkOnline(st);
    if (st.payload?.i !== before && st.payload) {
      void repo.log({ at: Date.now(), kind: 'licence', text: `Vyranium code applied: ${st.payload.r ? 'switched off' : `valid until ${st.payload.u}`}`, detail: st.payload.id }, get().shop?.dayStartHour);
    }
    const shop = get().shop;
    let ordersToday = get().ordersToday;
    if (shop) {
      const day = businessDay(Date.now(), shop.dayStartHour);
      ordersToday = (await repo.ordersBetween(day, day)).filter((o) => o.status === 'done').length;
    }
    set({ licState: st, licence: await protect(st, online || control), ordersToday });
    sendHeartbeat();
  },

  /** The owner entered a code. Returns an error message, or null when it worked. */
  async enterLicence(code) {
    const st = get().licState ?? (await lic.loadLicence());
    const r = await lic.takeCode(st, code);
    if (!r.ok) return r.error;
    set({ licState: r.st, licence: await protect(r.st, true) });
    void repo.log({ at: Date.now(), kind: 'licence', text: r.how === 'queued' ? `Vyranium change saved – starts ${new Date(r.payload.at ?? 0).toLocaleString()}` : `Vyranium code entered (${r.payload.id})` }, get().shop?.dayStartHour);
    sync.soon();
    void get().refreshLicence(true);
    return r.how === 'queued' ? 'QUEUED' : null;
  },

  slipCtx() {
    const { shop, counters, licence, items } = get();
    // The bill logo: the owner's own picture, the app's brand logo, or none.
    const own = shop?.slipLogo;
    const logo = own === '' ? null : own && own !== 'brand' ? own : BRAND.logoMatch.test(shop?.nameEn ?? '') ? BRAND.slipLogoUrl : null;
    const descs = Object.fromEntries(items.filter((i) => i.desc).map((i) => [i.id, i.desc!]));
    return { shop: shop!, counters, demo: licence.demo, licensedName: licence.demo ? undefined : licence.name, rc: licence.rc, logo, descs };
  },

  newOrder() {
    set({ last: null, tab: 'order', stack: [] });
  },

  async refreshNext() {
    const shop = get().shop;
    if (!shop) return;
    const n = await repo.nextTokens(shop.dayStartHour, { multi: await isSharedShop(), peek: peekShared });
    set({ next: { day: n.day, tokens: n.next, orderNo: n.orderNo, first: n.first } });
  },

  /* ───────────── Settings and menu changes ───────────── */

  async saveShop(patch) {
    const shop = get().shop;
    if (!shop) return;
    // Settings Vyranium has locked stay as they are.
    const locked = get().licence.locked;
    const clean = Object.fromEntries(Object.entries(patch).filter(([k]) => !locked.includes(k))) as Partial<ShopSettings>;
    const next = { ...shop, ...clean, updatedAt: Date.now() };
    void repo.log({ at: Date.now(), kind: 'settings', text: 'Settings changed', detail: Object.keys(clean).join(', ') }, shop.dayStartHour);
    await repo.saveDocs('settings', [next]);
    set({ shop: next });
    sync.soon();
  },

  async saveDocs(col, docs) {
    if (col === 'items') {
      const old = get().items;
      for (const d of docs as unknown as Item[]) {
        const o = old.find((x) => x.id === d.id);
        const was = o?.sizes.map((x) => x.price).join('/');
        const now = d.sizes.map((x) => x.price).join('/');
        if (o && was !== now) void repo.log({ at: Date.now(), kind: 'price', text: `Price changed: ${d.nameEn}`, detail: `${was} → ${now}` }, get().shop?.dayStartHour);
      }
    }
    await repo.saveDocs(col, docs);
    if (col === 'stock') await get().reloadStock();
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

/**
 * Look for a newer licence code now and then (renewals and switch-offs from
 * Vyranium arrive by themselves), and whenever the internet comes back.
 */
let watching = false;
function watchLicence() {
  if (watching) return;
  watching = true;
  const check = () => void useApp.getState().refreshLicence(true);
  check();
  setInterval(check, LICENCE.checkEveryHours * 3_600_000);
  // Re-check the clock and the demo days every few minutes (no internet needed).
  setInterval(() => void useApp.getState().refreshLicence(), 5 * 60_000);
  if (typeof window !== 'undefined') window.addEventListener('online', check);
}

/**
 * Look for app updates: soon after start, every 30 minutes, when the internet comes
 * back and when the app comes to the front again. Also confirms that this version
 * started fine (otherwise the phone would go back to the previous one).
 */
let updWatching = false;
function watchUpdates() {
  if (updWatching || !updates.supported()) return;
  updWatching = true;
  const check = () => void useApp.getState().checkUpdate();
  void updates.markStarted().then((r) => {
    if (r) {
      useApp.getState().say(`App updated to version ${r.version}.`);
      void repo.log({ at: Date.now(), kind: 'settings', text: `App updated to ${r.version}` }, useApp.getState().shop?.dayStartHour);
    }
  });
  setTimeout(check, 8_000);
  setInterval(check, 30 * 60_000);
  if (typeof window !== 'undefined') window.addEventListener('online', check);
  void import('@capacitor/app').then(({ App }) => App.addListener('appStateChange', (s) => s.isActive && check())).catch(() => {});
  void import('@capacitor/network').then(({ Network }) => Network.addListener('networkStatusChange', (s) => s.connected && check())).catch(() => {});
}

/** Fast food: most orders are takeaway. */
function defaultType(_shop: ShopSettings | null): OrderType {
  return 'parcel';
}

const clearExtras = () => ({ discount: 0, discountNote: '', deliveryFee: 0, customer: { name: '', phone: '', address: '' }, partyId: null, paidNow: 0, paidNowPay: 'cash' as const });

/** Keep the screen upright, sideways, or let it turn with the device (installed app only). */
async function applyOrient(o: Orient) {
  if (!isNative) return;
  try {
    const { ScreenOrientation } = await import('@capacitor/screen-orientation');
    if (o === 'auto') await ScreenOrientation.unlock();
    else await ScreenOrientation.lock({ orientation: o });
  } catch {
    /* not supported on this device */
  }
}

/** Language on screen: data-lang on <html> drives the CSS (Urdu words read right-to-left; the layout stays put). */
function applyLang(lang: Lang) {
  if (typeof document === 'undefined') return;
  document.documentElement.dataset.lang = lang;
  document.documentElement.lang = lang === 'ur' ? 'ur' : 'en';
}

/** Tell Vyranium's dashboard (through sync) how this device is doing – at most every 15 minutes. */
function sendHeartbeat() {
  const s = useApp.getState();
  const L = s.licence;
  void (async () => {
    try {
      const shop = s.shop;
      if (!shop) return;
      const day = businessDay(Date.now(), shop.dayStartHour);
      const today = (await repo.ordersBetween(day, day)).filter((o) => o.status === 'done');
      await heartbeat({
        appVersion: APP_VERSION,
        lic: { id: L.id, until: L.until, kind: L.kind, i: s.licState?.payload?.i },
        today: { day, sales: today.reduce((t, o) => t + o.total, 0), orders: today.length },
      });
    } catch {
      /* never stop the shop */
    }
  })();
}

/** The web code's version (package.json + build time), shown in Settings and sent to the dashboard. */
export const APP_VERSION: string = __APP_VERSION__;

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

// Demo build only: lets the automatic screen checks switch the language.
if (import.meta.env.VITE_DEMO && typeof window !== 'undefined') {
  (window as unknown as { __setLang: (l: Lang) => void }).__setLang = (l) => void useApp.getState().setLang(l);
  (window as unknown as { __app: typeof useApp }).__app = useApp;
  void import('../printing/printer').then((m) => ((window as unknown as { __slipBytes: typeof m.slipBytes }).__slipBytes = m.slipBytes));
  (window as unknown as { __setPin: (p: string) => void }).__setPin = (p) => void useApp.getState().saveShop({ pin: makePin(p) });
}
