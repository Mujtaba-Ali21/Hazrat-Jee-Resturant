/**
 * Slips: which slips an order prints, which token each gets, and what is on them.
 *
 *  ┌─ How an order is split ─────────────────────────────────────────────────┐
 *  │ • One slip per PRODUCT. All sizes of the same product share a slip:     │
 *  │   5 × Rs 100 fries + 5 × Rs 50 fries → one "Fries" slip.                │
 *  │ • Each slip gets its OWN token from its counter (stall):                │
 *  │   fries slip → 31 (fries stall), burger slip → 12 (burger stall).       │
 *  │ • Fridge items (cold drinks, ice cream) don't get a slip unless the     │
 *  │   "fridge slips" switch is on. They're listed on the slip with the      │
 *  │   total instead.                                                        │
 *  │ • "Customer bill" switch OFF: the LAST product slip also carries the    │
 *  │   fridge items, the order total, the cash given and the change.         │
 *  │ • "Customer bill" switch ON: product slips are plain kitchen slips (no  │
 *  │   prices) and one extra "customer copy" has everything with prices.     │
 *  └─────────────────────────────────────────────────────────────────────────┘
 *
 * A slip is described as a list of simple lines (text, left/right row, rule,
 * gap). The same description is turned into printer commands
 * (printing/encode.ts) and into the on-screen preview (ui/components/SlipView).
 */
import { DEVELOPER_CREDIT } from '../config/developer';
import type { ReceiptControl } from './licence';
import { lineTotal, sizeText } from './cart';
import { rs } from './money';
import { clock, dmy } from './time';
import type { Counter, IssuedToken, Order, OrderLine, ShopSettings, SlipMode } from './types';

/* ───────────────────────────── Slip description ───────────────────────────── */

export type SlipLine =
  /**
   * A line of text.
   *   size 2 / 3 – double / triple width and height (used for the token number)
   *   tall       – double height, normal width (easy to read but still fits the paper)
   *   small      – the printer's small font
   */
  | { t: 'text'; text: string; align?: 'left' | 'center' | 'right'; bold?: boolean; size?: 1 | 2 | 3; tall?: boolean; small?: boolean; wrap?: boolean; indent?: number }
  /** Text on the left, amount on the right. */
  | { t: 'row'; left: string; right: string; bold?: boolean; tall?: boolean }
  /** A dashed line across the paper. */
  | { t: 'rule' }
  /** Empty lines. */
  | { t: 'gap'; n: number }
  /** The shop's logo (a black-and-white picture), centred. Printers that can't print pictures skip it. */
  | { t: 'logo'; src: string };

export interface Slip {
  kind: 'product' | 'total' | 'bill' | 'test';
  /** Short name for the screen, e.g. "Token 31 - Fries" or "Customer bill". */
  title: string;
  lines: SlipLine[];
}

/* ───────────────────────────── Grouping and tokens ───────────────────────────── */

/**
 * The lines that go on one slip.
 *   itemId    – the slip's key: product id ('product' mode), "stall:<id>" ('stall') or "order" ('order')
 *   counterId – the stall that makes it ('' for the one kitchen slip in 'order' mode)
 *   nameEn    – what the slip is for: "Fries", "BBQ & Tandoor", "Kitchen"
 */
export interface ProductGroup {
  itemId: string;
  counterId: string;
  nameEn: string;
  lines: OrderLine[];
}

export const ORDER_SLIP_KEY = 'order';

/**
 * Split order lines into slips (and the fridge lines that ride along with the total).
 *   mode 'product' – one slip per product (all its sizes together)
 *   mode 'stall'   – one slip per stall (counter)
 *   mode 'order'   – one kitchen slip with everything (the salon)
 */
export function groupLines(
  lines: OrderLine[],
  counters: Counter[],
  fridgeSlips: boolean,
  mode: SlipMode = 'product',
): { groups: ProductGroup[]; fridgeLines: OrderLine[] } {
  const fridgeLines = fridgeSlips ? [] : lines.filter((l) => l.fridge);
  const slipLines = fridgeSlips ? lines : lines.filter((l) => !l.fridge);

  if (mode === 'order') {
    const groups = slipLines.length ? [{ itemId: ORDER_SLIP_KEY, counterId: '', nameEn: 'Kitchen', lines: slipLines }] : [];
    return { groups, fridgeLines };
  }

  const keyOf = (l: OrderLine) => (mode === 'stall' ? `stall:${l.counterId}` : l.itemId);
  const groups: ProductGroup[] = [];
  for (const l of slipLines) {
    let g = groups.find((x) => x.itemId === keyOf(l));
    if (!g) {
      const name = mode === 'stall' ? (counters.find((c) => c.id === l.counterId)?.name ?? 'Kitchen') : l.nameEn;
      g = { itemId: keyOf(l), counterId: l.counterId, nameEn: name, lines: [] };
      groups.push(g);
    }
    g.lines.push(l);
  }
  // Print stall by stall (counter order from settings); within a stall, in the order they were added.
  const sortOf = (id: string) => counters.find((c) => c.id === id)?.sort ?? 999;
  const firstIndex = (g: ProductGroup) => slipLines.findIndex((l) => keyOf(l) === g.itemId);
  groups.sort((a, b) => sortOf(a.counterId) - sortOf(b.counterId) || firstIndex(a) - firstIndex(b));
  return { groups, fridgeLines };
}

/** Last token number used today for each counter: { counterId: 30, … } */
export type TokenState = Record<string, number>;

/**
 * Give every slip its token.
 *   Stall / product slips: the next number of that slip's stall (each stall counts on its own).
 *   The one kitchen slip ('order' mode): the order number itself – simple for everyone.
 * Returns the tokens and the new "last used" numbers (the input isn't changed).
 */
export function issueTokens(
  groups: ProductGroup[],
  counters: Counter[],
  last: TokenState,
  orderNumber = 0,
  /** Where this device's numbers start (0, 500 … – see numbers.ts). */
  base = 0,
): { tokens: IssuedToken[]; next: TokenState } {
  const next = { ...last };
  const tokens = groups.map((g): IssuedToken => {
    if (g.itemId === ORDER_SLIP_KEY) return { itemId: g.itemId, counterId: '', code: '', number: orderNumber, name: g.nameEn };
    const n = (next[g.counterId] ?? base) + 1;
    next[g.counterId] = n;
    const code = counters.find((c) => c.id === g.counterId)?.code ?? '';
    return { itemId: g.itemId, counterId: g.counterId, code, number: n, name: g.nameEn };
  });
  return { tokens, next };
}

/**
 * Undo: give the token numbers back, but only if no newer token was issued
 * on that counter in the meantime (otherwise numbers would repeat).
 */
export function releaseTokens(last: TokenState, tokens: IssuedToken[]): TokenState {
  const next = { ...last };
  const byCounter = new Map<string, number[]>();
  for (const t of tokens) {
    if (t.itemId === ORDER_SLIP_KEY) continue; // that number is the order number
    byCounter.set(t.counterId, [...(byCounter.get(t.counterId) ?? []), t.number]);
  }
  for (const [counterId, nums] of byCounter) {
    if (next[counterId] === Math.max(...nums)) next[counterId] = Math.min(...nums) - 1;
  }
  return next;
}

/**
 * The token as printed and shown: just the number ("31").
 * Each stall still counts on its own (the fries stall and the burger stall
 * both have their own 1, 2, 3…); the stall's name is printed under the number.
 * (A letter like "F-31" used to be printed in front – dropped to keep it simple.)
 */
export function tokenLabel(t: Pick<IssuedToken, 'code' | 'number'>): string {
  return String(t.number);
}

/** What a token's slip is for ("Hair cut", "Your turn"), also for orders saved before names were stored. */
export function tokenName(order: Pick<Order, 'lines'>, t: IssuedToken): string {
  if (t.itemId === ORDER_SLIP_KEY) return 'Your turn';
  if (t.name) return t.name;
  return order.lines.find((l) => l.itemId === t.itemId)?.nameEn ?? '';
}

/** "TAKEAWAY", "DINE-IN" / "TABLE 4" or "DELIVERY". */
export function orderTypeText(order: Pick<Order, 'type' | 'table'>): string {
  if (order.type === 'parcel') return 'TAKEAWAY';
  if (order.type === 'delivery') return 'DELIVERY';
  return order.table ? `TABLE ${order.table}` : 'DINE-IN';
}

/** The demo / licence line printed at the top and bottom of every slip (see core/licence.ts). */
export const DEMO_STAMP = '** DEMO - NOT FOR BUSINESS **';

/* ───────────────────────────── Building slips ───────────────────────────── */

export interface SlipContext {
  shop: Pick<ShopSettings, 'nameEn' | 'billSlip' | 'fridgeSlips'> & Partial<Pick<ShopSettings, 'slipMode' | 'billHeader' | 'billFooter'>>;
  counters: Counter[];
  /** Override for tests; normally comes from config/developer.ts */
  credit?: typeof DEVELOPER_CREDIT;
  /**
   * Licence (core/licence.ts): demo → every slip says DEMO at the top and the
   * bottom; licensedName → the shop name on slips is the one in the licence
   * (so one licence code can't be passed around to other shops).
   */
  demo?: boolean;
  licensedName?: string;
  /** What Vyranium decides about bills (from the licence code). */
  rc?: ReceiptControl;
  /** Logo picture for the top of the bill (data URL / file URL), or none. */
  logo?: string | null;
  /** Item descriptions ("what's inside" for deals), printed small on kitchen slips. */
  descs?: Record<string, string>;
}

const PAY_NAMES: Record<Order['pay'], string> = {
  cash: 'Cash',
  online: 'Online',
  jazzcash: 'Online',
  easypaisa: 'Online',
  card: 'Card',
  udhar: 'Udhar',
};

/**
 * Build every slip an order prints, in printing order.
 *
 * Made to be clean and short (thermal paper costs money):
 *  • Kitchen slips: the token big, the order type and time on one line, then what to make.
 *    No shop name, no prices (unless they are also the customer's slip).
 *  • The customer's bill: logo (or the shop name), the token, one line for order / time,
 *    the items with prices, the total big, cash and change on one line, a short footer.
 */
export function buildSlips(order: Order, ctx: SlipContext): Slip[] {
  const mode = ctx.shop.slipMode ?? 'product';
  const { groups, fridgeLines } = groupLines(order.lines, ctx.counters, ctx.shop.fridgeSlips, mode);
  const rc = ctx.rc ?? {};
  const hide = new Set(rc.hide ?? []);
  const credit = rc.cr ? { lines: rc.cr, gapLines: DEVELOPER_CREDIT.gapLines, placement: placementOf(rc.cp) } : (ctx.credit ?? DEVELOPER_CREDIT);
  const bill = ctx.shop.billSlip;
  const headerLines = hide.has('header') ? [] : rc.hd ?? textLines(ctx.shop.billHeader);
  const footerLines = [...(hide.has('footer') ? [] : rc.ft ?? textLines(ctx.shop.billFooter)), ...(rc.ad ? [rc.ad] : [])];
  const time = (t: number) => (hide.has('time') ? '' : clock(t));
  const money = (o: Order, n: number) => moneyBlock(o, n, hide);
  const shopName = ctx.licensedName || ctx.shop.nameEn;
  const logo = !hide.has('logo') && ctx.logo ? ctx.logo : null;
  const descs = ctx.descs ?? {};
  const slips: Slip[] = [];

  groups.forEach((g, i) => {
    const token = order.tokens.find((t) => t.itemId === g.itemId);
    const counter = ctx.counters.find((c) => c.id === g.counterId);
    const isLast = i === groups.length - 1;
    const kitchen = g.itemId === ORDER_SLIP_KEY;
    // Bill OFF: the last slip is also the customer's – it gets the logo, prices and money.
    const customers = !bill && isLast;
    const lines: SlipLine[] = [];

    if (customers) lines.push(...header(shopName, headerLines, logo));
    // The token: big and in the middle, so the kitchen can call it out.
    if (token) lines.push(...tokenBlock(tokenLabel(token)));
    else lines.push({ t: 'text', text: 'ORDER', align: 'center', bold: true, size: 2 });
    if (kitchen) {
      lines.push({ t: 'text', text: orderTypeText(order), align: 'center', bold: true });
      lines.push({ t: 'text', text: [`Order ${order.number}`, time(order.createdAt), order.staff ? `Waiter ${order.staff}` : ''].filter(Boolean).join(' | '), align: 'center', small: true });
    } else {
      if (counter?.name) lines.push({ t: 'text', text: counter.name.toUpperCase(), align: 'center', bold: true });
      lines.push({ t: 'text', text: [orderTypeText(order), `Order ${order.number}`, groups.length > 1 ? `${i + 1}/${groups.length}` : '', time(order.createdAt)].filter(Boolean).join(' | '), align: 'center', small: true });
      if (order.staff) lines.push({ t: 'text', text: `Waiter ${order.staff}`, align: 'center', small: true });
    }
    lines.push({ t: 'rule' });

    // What to make. With the customer bill on, these slips carry no prices.
    if (mode === 'product') lines.push(...productBlock(g, customers, descs));
    else {
      lines.push(...lineRows(g.lines, customers, true, descs, !customers));
      if (customers && !kitchen && g.lines.length > 1) lines.push({ t: 'row', left: 'This slip', right: rs(sum(g.lines)), bold: true });
    }

    if (customers) {
      if (fridgeLines.length) lines.push(...lineRows(fridgeLines, true, true, descs));
      lines.push({ t: 'rule' }, ...money(order, kitchen ? 0 : groups.length));
      if (footerLines.length) lines.push(...centred(footerLines, true));
    }

    if (creditOn('product', isLast, bill, credit.placement)) lines.push(...creditLines(credit));
    const title = kitchen ? `Kitchen slip - token ${token ? tokenLabel(token) : ''}` : token ? `Token ${tokenLabel(token)} - ${g.nameEn}` : g.nameEn;
    slips.push({ kind: 'product', title, lines });
  });

  // Only fridge items and no bill: still print one slip with the items and the total.
  if (!bill && groups.length === 0 && fridgeLines.length) {
    const lines: SlipLine[] = [...header(shopName, headerLines, logo)];
    lines.push({ t: 'row', left: `Order ${order.number}`, right: time(order.createdAt) });
    lines.push({ t: 'rule' }, ...lineRows(fridgeLines, true, true, descs), { t: 'rule' }, ...money(order, 0));
    if (footerLines.length) lines.push(...centred(footerLines, true));
    if (credit.placement !== 'off') lines.push(...creditLines(credit));
    slips.push({ kind: 'total', title: 'Products', lines });
  }

  // The customer's bill: everything, with prices and the change.
  if (bill) {
    const lines: SlipLine[] = [...header(shopName, headerLines, logo)];
    // One kitchen slip → one token: print it big, the customer listens for it.
    const only = order.tokens.length === 1 && order.tokens[0].itemId === ORDER_SLIP_KEY ? order.tokens[0] : null;
    if (only) lines.push({ t: 'text', text: `TOKEN ${tokenLabel(only)}`, align: 'center', bold: true, size: 2 }, { t: 'gap', n: 0.5 });
    lines.push({ t: 'row', left: orderTypeText(order), right: time(order.createdAt), bold: true });
    lines.push({
      t: 'row',
      left: [hide.has('orderNo') ? '' : `Order ${order.number}`, order.cashier && !hide.has('cashier') ? order.cashier : ''].filter(Boolean).join(' | '),
      right: dmy(order.day),
    });
    if (order.customer && (order.customer.name || order.customer.phone)) {
      lines.push({ t: 'row', left: order.customer.name || 'Customer', right: order.customer.phone });
      if (order.customer.address) lines.push({ t: 'text', text: order.customer.address, small: true, wrap: true });
    }
    if (order.staff) lines.push({ t: 'row', left: 'Waiter', right: order.staff });
    lines.push({ t: 'rule' });
    for (const g of groups) {
      const token = order.tokens.find((t) => t.itemId === g.itemId);
      if (!only) lines.push({ t: 'text', text: token ? `Token ${tokenLabel(token)} - ${g.nameEn}` : g.nameEn, bold: true });
      lines.push(...lineRows(g.lines, true, true));
    }
    if (fridgeLines.length) lines.push(...lineRows(fridgeLines, true, true));
    lines.push({ t: 'rule' }, ...money(order, -1));
    if (footerLines.length) lines.push(...centred(footerLines, true));
    if (credit.placement !== 'off') lines.push(...creditLines(credit));
    slips.push({ kind: 'bill', title: 'Customer bill', lines });
  }

  // Demo: stamp every slip at the top and the bottom.
  if (ctx.demo) for (const s of slips) s.lines.unshift(demoLine()), s.lines.push(demoLine());

  return slips;
}

/** "TOKEN" small, the number huge – the first thing the kitchen and the customer see. */
function tokenBlock(label: string): SlipLine[] {
  return [
    { t: 'text', text: 'TOKEN', align: 'center', bold: true },
    { t: 'text', text: label, align: 'center', bold: true, size: 3 },
  ];
}

const demoLine = (): SlipLine => ({ t: 'text', text: DEMO_STAMP, align: 'center', bold: true });

const sum = (lines: OrderLine[]) => lines.reduce((s, l) => s + lineTotal(l), 0);

/** Owner-typed text (bill header / footer) → trimmed, non-empty lines. */
function textLines(text?: string): string[] {
  return (text ?? '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
}

function centred(lines: string[], small = false): SlipLine[] {
  return lines.map((text): SlipLine => ({ t: 'text', text, align: 'center', ...(small ? { small: true } : {}) }));
}

/** Should the developer credit go on this slip? */
function creditOn(kind: 'product', isLast: boolean, bill: boolean, placement: typeof DEVELOPER_CREDIT.placement): boolean {
  void kind;
  switch (placement) {
    case 'off':
      return false;
    case 'every-slip':
      return true;
    case 'customer-only':
      return !bill && isLast; // with the bill on, it goes on the bill instead
    case 'auto':
    default:
      return !bill && isLast; // bill off → on the customer's slip only; bill on → only the bill
  }
}

/** Top of the customer's slip: the logo (or the shop name in big letters), then the address lines, small. */
function header(shopName: string, below: string[] = [], logo: string | null = null): SlipLine[] {
  const top: SlipLine[] = logo ? [{ t: 'logo', src: logo }] : [{ t: 'text', text: shopName.toUpperCase(), align: 'center', bold: true, tall: true }];
  return [...top, ...centred(below, true), { t: 'rule' }];
}

/** The product block of a product slip. */
function productBlock(g: ProductGroup, withPrices: boolean, descs: Record<string, string>): SlipLine[] {
  const out: SlipLine[] = [];
  const multiSize = g.lines.some((l) => sizeText(l.sizeEn, l.basePrice, l.sizeCount) !== '');
  // Products with sizes get a heading ("FRIES") and lines like "5 x Rs 100".
  if (multiSize) out.push({ t: 'text', text: g.nameEn.toUpperCase(), bold: true, tall: true });
  out.push(...lineRows(g.lines, withPrices, !multiSize, descs, !withPrices));
  // A sub-total only helps when the slip has more than one row.
  if (withPrices && g.lines.length > 1) out.push({ t: 'row', left: 'This slip', right: rs(sum(g.lines)), bold: true });
  return out;
}

/**
 * Rows for order lines.
 * withName = write the product name in the row ("2 x Zinger Burger"),
 * otherwise just the size ("5 x Rs 100") because the heading already says "FRIES".
 * descs (kitchen) = what's inside a deal, printed small under it.
 */
function lineRows(lines: OrderLine[], withPrices: boolean, withName: boolean, descs: Record<string, string> = {}, kitchen = false): SlipLine[] {
  const out: SlipLine[] = [];
  for (const l of lines) {
    const size = sizeText(l.sizeEn, l.basePrice, l.sizeCount);
    const what = withName ? (size ? `${l.nameEn} (${size})` : l.nameEn) : size || l.nameEn;
    const left = `${l.qty} x ${what}`;
    if (withPrices) out.push({ t: 'row', left, right: lineTotal(l).toLocaleString('en-US'), bold: true });
    else out.push({ t: 'text', text: left, bold: true, tall: true });
    // The usual free choice ("normal" spice) is what everyone gets – printing it is only noise.
    const extras = l.options.filter((o) => !o.def).map((o) => (o.price ? `+ ${o.nameEn.toLowerCase()}` : o.nameEn.toLowerCase()));
    if (extras.length) out.push({ t: 'text', text: extras.join(', '), small: kitchen ? false : true, wrap: true, indent: 3 });
    if (kitchen && descs[l.itemId]) out.push({ t: 'text', text: descs[l.itemId], small: true, wrap: true, indent: 3 });
  }
  return out;
}

/**
 * Total, payment and change – as few lines as possible.
 * slipCount > 0 → "ORDER TOTAL (2 slips)"; 0 → "TOTAL"; -1 (bill) → "TOTAL".
 */
function moneyBlock(order: Order, slipCount: number, hide: Set<string> = new Set()): SlipLine[] {
  const out: SlipLine[] = [];
  const label = slipCount > 1 ? `TOTAL (${slipCount} slips)` : 'TOTAL';
  if (order.changes) out.push({ t: 'text', text: 'CHANGED ORDER', align: 'center', bold: true });
  if (order.discount || order.deliveryFee) out.push({ t: 'row', left: 'Items', right: rs(order.sub ?? order.total) });
  if (order.discount) out.push({ t: 'row', left: `Discount${order.discountNote ? ` (${order.discountNote})` : ''}`, right: '- ' + rs(order.discount) });
  if (order.deliveryFee) out.push({ t: 'row', left: 'Delivery', right: rs(order.deliveryFee) });
  out.push({ t: 'row', left: label, right: rs(order.total), bold: true, tall: true });
  if (hide.has('pay')) return out;
  if (order.pay === 'cash') {
    if (order.given && order.given > order.total) out.push({ t: 'row', left: `Cash ${rs(order.given)}`, right: `Change ${rs(order.given - order.total)}` });
    else out.push({ t: 'row', left: 'Paid', right: 'Cash' });
  } else if (order.pay === 'udhar') {
    if (order.paidNow) out.push({ t: 'row', left: order.paidNowPay === 'online' ? 'Paid now (online)' : 'Paid now', right: rs(order.paidNow) });
    out.push({ t: 'row', left: 'UDHAR (pay later)', right: rs(order.total - (order.paidNow ?? 0)), bold: true });
  } else {
    out.push({ t: 'row', left: 'Paid by', right: PAY_NAMES[order.pay] });
  }
  return out;
}

function placementOf(cp?: ReceiptControl['cp']): typeof DEVELOPER_CREDIT.placement {
  return cp === 'every' ? 'every-slip' : cp === 'customer' ? 'customer-only' : cp === 'off' ? 'off' : 'auto';
}

/** The developer credit: a gap so it stands apart, then small centred lines. */
function creditLines(credit: typeof DEVELOPER_CREDIT): SlipLine[] {
  return [
    { t: 'gap', n: Math.min(1, credit.gapLines) },
    ...credit.lines.map((text): SlipLine => ({ t: 'text', text, align: 'center', small: true })),
  ];
}

/** A short test slip for Settings → Printer → "Print test slip". */
export function testSlip(shopName: string, paper: 58 | 80, credit = DEVELOPER_CREDIT): Slip {
  return {
    kind: 'test',
    title: 'Test slip',
    lines: [
      ...header(shopName),
      { t: 'text', text: 'TEST PRINT', align: 'center', bold: true },
      { t: 'text', text: '57', align: 'center', bold: true, size: 3 },
      { t: 'row', left: `Paper ${paper} mm`, right: 'OK' },
      { t: 'row', left: '1 x Zinger Burger', right: '400', bold: true },
      { t: 'text', text: '   + cheese slice, extra spicy' },
      { t: 'rule' },
      { t: 'text', text: 'If you can read this, the', align: 'center' },
      { t: 'text', text: 'printer is working.', align: 'center' },
      ...creditLines(credit),
    ],
  };
}
