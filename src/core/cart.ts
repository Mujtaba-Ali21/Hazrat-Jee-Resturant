/**
 * The order being taken right now ("cart") and how lines are built.
 *
 * Everything here is plain functions with no screen or database code,
 * so it can be tested on its own (see cart.test.ts).
 */
import type { ChosenOption, Item, OptionGroup, OrderLine } from './types';

/** What the cashier picked for one line before it is added. */
export interface Pick {
  item: Item;
  sizeId: string;
  /** Selected choice ids across all the item's option groups. */
  choiceIds: string[];
  qty: number;
}

/** The choices that are ticked when an item is tapped normally (no "press and hold"). */
export function defaultChoices(item: Item, groups: OptionGroup[]): string[] {
  const out: string[] = [];
  for (const gid of item.optionGroupIds) {
    const g = groups.find((x) => x.id === gid && !x.deleted);
    if (!g) continue;
    const picked = g.choices.filter((c) => item.defaultChoiceIds.includes(c.id)).map((c) => c.id);
    // A "pick one" group always needs one answer: use the item's default, or the first choice.
    if (g.kind === 'one' && picked.length === 0 && g.choices[0]) picked.push(g.choices[0].id);
    if (g.kind === 'one') out.push(picked[0]);
    else out.push(...picked);
  }
  return out;
}

/** Turn a pick into an order line (copies names and prices in). */
export function makeLine(p: Pick, groups: OptionGroup[]): OrderLine {
  const size = p.item.sizes.find((s) => s.id === p.sizeId) ?? p.item.sizes[0];
  const options: ChosenOption[] = [];
  const usual = defaultChoices(p.item, groups);
  // Keep options in the order of the item's groups, so the same pick always gives the same key.
  for (const gid of p.item.optionGroupIds) {
    const g = groups.find((x) => x.id === gid);
    if (!g) continue;
    for (const c of g.choices) {
      if (p.choiceIds.includes(c.id)) {
        options.push({ groupId: g.id, choiceId: c.id, nameEn: c.nameEn, nameUr: c.nameUr, price: c.price, ...(g.kind === 'one' && usual.includes(c.id) && !c.price ? { def: true } : {}) });
      }
    }
  }
  const unitPrice = size.price + options.reduce((s, o) => s + o.price, 0);
  return {
    key: [p.item.id, size.id, ...options.map((o) => o.choiceId)].join('|'),
    itemId: p.item.id,
    nameEn: p.item.nameEn,
    nameUr: p.item.nameUr,
    sizeId: size.id,
    sizeEn: size.nameEn,
    sizeUr: size.nameUr,
    sizeCount: p.item.sizes.length,
    basePrice: size.price,
    options,
    unitPrice,
    qty: p.qty,
    counterId: p.item.counterId,
    fridge: p.item.fridge,
  };
}

/** Add a line to the cart. If the very same thing is already there, just raise its quantity. */
export function addLine(lines: OrderLine[], line: OrderLine): OrderLine[] {
  const i = lines.findIndex((l) => l.key === line.key);
  if (i === -1) return [...lines, line];
  const copy = lines.slice();
  copy[i] = { ...copy[i], qty: copy[i].qty + line.qty };
  return copy;
}

/** Change a line's quantity; 0 or less removes it. */
export function setQty(lines: OrderLine[], key: string, qty: number): OrderLine[] {
  if (qty <= 0) return lines.filter((l) => l.key !== key);
  return lines.map((l) => (l.key === key ? { ...l, qty } : l));
}

/** Remove one piece of an item (used by the "–" on a menu card): takes it from the newest line. */
export function removeOneOfItem(lines: OrderLine[], itemId: string, sizeId?: string): OrderLine[] {
  for (let i = lines.length - 1; i >= 0; i--) {
    const l = lines[i];
    if (l.itemId === itemId && (sizeId === undefined || l.sizeId === sizeId)) return setQty(lines, l.key, l.qty - 1);
  }
  return lines;
}

export function lineTotal(l: OrderLine): number {
  return l.unitPrice * l.qty;
}

export function cartTotal(lines: OrderLine[]): number {
  return lines.reduce((s, l) => s + lineTotal(l), 0);
}

export function cartCount(lines: OrderLine[]): number {
  return lines.reduce((s, l) => s + l.qty, 0);
}

/** How many of an item (optionally one size) are in the cart – for the badges on menu cards. */
export function qtyInCart(lines: OrderLine[], itemId: string, sizeId?: string): number {
  return lines
    .filter((l) => l.itemId === itemId && (sizeId === undefined || l.sizeId === sizeId))
    .reduce((s, l) => s + l.qty, 0);
}

/**
 * The size part of a line as people say it: "Rs 100" for fries, "Large" for pizza,
 * "" when the item has only one unnamed size (a burger is just a burger).
 */
export function sizeText(nameEn: string, price: number, sizeCount: number): string {
  if (nameEn) return nameEn;
  return sizeCount > 1 ? `Rs ${price}` : '';
}

/** "Rs 100, masala, ketchup" – the small grey text under a line. */
export function lineDetail(l: OrderLine): string {
  const parts: string[] = [];
  const size = sizeText(l.sizeEn, l.basePrice, l.sizeCount);
  if (size) parts.push(size);
  for (const o of l.options) if (!o.def) parts.push(o.price ? `${o.nameEn.toLowerCase()} +${o.price}` : o.nameEn.toLowerCase());
  return parts.join(', ');
}
