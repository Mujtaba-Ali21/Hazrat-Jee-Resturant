/**
 * Tests for the order, token and slip rules. Run with:  npm test
 */
import { describe, expect, it } from 'vitest';
import { addLine, cartTotal, defaultChoices, lineDetail, makeLine, removeOneOfItem } from './cart';
import { lakh, quickCash } from './money';
import { checkPin, makePin, sha256Hex } from './pin';
import { percents, summarise } from './reports';
import { testCounters as seedCounters, testItems as seedItems, testOptionGroups as seedOptionGroups } from './testMenu';
import { buildSlips, groupLines, issueTokens, releaseTokens, tokenLabel, type Slip } from './slips';
import { businessDay, weekStart } from './time';
import type { Order, OrderLine } from './types';

const items = seedItems();
const groups = seedOptionGroups();
const counters = seedCounters();
const byId = (id: string) => items.find((i) => i.id === id)!;

/** Make a line the way the order screen does when an item is tapped. */
function tap(itemId: string, sizeIndex = 0, qty = 1, choiceIds?: string[]): OrderLine {
  const item = byId(itemId);
  return makeLine({ item, sizeId: item.sizes[sizeIndex].id, choiceIds: choiceIds ?? defaultChoices(item, groups), qty }, groups);
}

function order(lines: OrderLine[], extra: Partial<Order> = {}): Order {
  const { groups: g } = groupLines(lines, counters, false);
  const { tokens } = issueTokens(g, counters, { 'ctr-fries': 30, 'ctr-burger': 11 });
  return {
    id: 'o1', updatedAt: 1, day: '2026-10-18', createdAt: new Date(2026, 9, 18, 19, 42).getTime(), number: 57,
    lines, total: cartTotal(lines), type: 'parcel', pay: 'cash', tokens, status: 'done', deviceId: 'd', ...extra,
  };
}

/** All the text of a slip, one string per line, for easy checking. */
function text(s: Slip): string[] {
  return s.lines.map((l) => (l.t === 'text' ? l.text : l.t === 'row' ? `${l.left} | ${l.right}` : l.t === 'rule' ? '---' : ''));
}

describe('cart', () => {
  it('uses the default toppings when an item is tapped', () => {
    const l = tap('item-fries', 1);
    // "Masala" is the usual answer of a pick-one question (Masala / No masala): not repeated on screen or slip.
    expect(lineDetail(l)).toBe('Rs 100, ketchup');
    expect(lineDetail(tap('item-fries', 1, 1, ['ch-nomasala', 'ch-ketchup']))).toContain('no masala');
    expect(l.unitPrice).toBe(100);
  });

  it('adds the same pick to the same line', () => {
    let lines: OrderLine[] = [];
    lines = addLine(lines, tap('item-fries', 1));
    lines = addLine(lines, tap('item-fries', 1));
    lines = addLine(lines, tap('item-fries', 0));
    expect(lines).toHaveLength(2);
    expect(lines[0].qty).toBe(2);
    expect(cartTotal(lines)).toBe(250);
    lines = removeOneOfItem(lines, 'item-fries');
    expect(cartTotal(lines)).toBe(200);
  });

  it('adds the price of extras', () => {
    const l = tap('item-zingerburger', 0, 2, ['ch-normal', 'ch-cheese']);
    expect(l.unitPrice).toBe(510);
    expect(cartTotal([l])).toBe(1020);
  });
});

describe('tokens', () => {
  it('gives each product slip its own token from its own counter', () => {
    const lines = [tap('item-fries', 1, 5), tap('item-fries', 0, 5), tap('item-zingerburger'), tap('item-colddrink', 0, 2)];
    const { groups: g, fridgeLines } = groupLines(lines, counters, false);
    expect(g.map((x) => x.itemId)).toEqual(['item-fries', 'item-zingerburger']);
    expect(fridgeLines).toHaveLength(1);
    const { tokens, next } = issueTokens(g, counters, { 'ctr-fries': 30 });
    expect(tokens.map(tokenLabel)).toEqual(['31', '1']); // each stall counts on its own, numbers only
    expect(next).toEqual({ 'ctr-fries': 31, 'ctr-burger': 1 });
    expect(releaseTokens(next, tokens)).toEqual({ 'ctr-fries': 30, 'ctr-burger': 0 });
  });

  it("doesn't give numbers back if a newer token was issued", () => {
    const t = [{ itemId: 'a', counterId: 'c', code: 'F', number: 5 }];
    expect(releaseTokens({ c: 6 }, t)).toEqual({ c: 6 });
  });

  it('fridge items get their own slip when the switch is on', () => {
    const lines = [tap('item-fries'), tap('item-colddrink')];
    expect(groupLines(lines, counters, true).groups).toHaveLength(2);
  });
});

describe('slips', () => {
  const shopOff = { nameEn: 'Test Shop', billSlip: false, fridgeSlips: false };
  const lines = [tap('item-fries', 1, 5), tap('item-fries', 0, 5), tap('item-zingerburger'), tap('item-colddrink', 0, 2)];

  it('bill off: one slip per product, money and fridge items on the last slip, credit on the customer\'s slip', () => {
    const o = order(lines, { given: 2000, change: 2000 - cartTotal(lines) });
    const slips = buildSlips(o, { shop: shopOff, counters });
    expect(slips.map((s) => s.title)).toEqual(['Token 31 - Fries', 'Token 12 - Zinger Burger']);
    const first = text(slips[0]);
    const last = text(slips[1]);
    expect(first.slice(0, 2)).toEqual(['TOKEN', '31']); // "TOKEN" small, the number huge
    expect(first.join(' ')).not.toContain('F-31');
    expect(first.some((l) => l.includes('Order 57') && l.includes('1/2'))).toBe(true);
    expect(first).toContain('5 x Rs 100');
    expect(first.join(' ')).not.toMatch(/TOTAL|TEST SHOP/); // a kitchen slip: no prices, no shop name
    expect(last[0]).toBe('TEST SHOP'); // the customer's slip starts with the shop
    expect(last).toContain('2 x Cold Drink (Regular) | 240');
    expect(last).toContain('TOTAL (2 slips) | Rs 1,440');
    expect(last).toContain('Cash Rs 2,000 | Change Rs 560');
    expect(last.join(' ')).toContain('Software by Vyranium');
    expect(first.join(' ')).not.toContain('Software by Vyranium');
  });

  it('bill on: stall slips have no prices, the customer copy has everything and the credit', () => {
    const o = order(lines, { pay: 'jazzcash' });
    const slips = buildSlips(o, { shop: { ...shopOff, billSlip: true }, counters });
    expect(slips.map((s) => s.kind)).toEqual(['product', 'product', 'bill']);
    expect(text(slips[0]).join(' ')).not.toMatch(/Rs 750|500|Developed/);
    expect(text(slips[0])).toContain('5 x Rs 100');
    const bill = text(slips[2]);
    expect(bill[0]).toBe('TEST SHOP');
    expect(bill).toContain('Token 31 - Fries');
    expect(bill).toContain('TOTAL | Rs 1,440');
    expect(bill).toContain('Paid by | Online');
    expect(bill.join(' ')).toContain('Software by Vyranium');
  });

  it('a single slip does not say "Slip 1 of 1"', () => {
    const o = order([tap('item-zingerburger')]);
    const slips = buildSlips(o, { shop: shopOff, counters });
    expect(slips).toHaveLength(1);
    expect(text(slips[0]).join(' ')).not.toContain('of 1');
    expect(text(slips[0]).some((l) => l.includes('Order 57'))).toBe(true);
    expect(text(slips[0])).toContain('TOTAL | Rs 450');
  });

  it('only fridge items and bill off: one slip with the total', () => {
    const o = order([tap('item-colddrink', 0, 2)]);
    const slips = buildSlips(o, { shop: shopOff, counters });
    expect(slips).toHaveLength(1);
    expect(slips[0].kind).toBe('total');
    expect(text(slips[0])).toContain('TOTAL | Rs 240');
  });

  it('credit can be switched off in code', () => {
    const o = order(lines);
    const credit = { lines: ['X'], gapLines: 1, placement: 'off' as const };
    const slips = buildSlips(o, { shop: shopOff, counters, credit });
    for (const s of slips) expect(text(s)).not.toContain('X');
  });
});

describe('slip modes (one turn slip per customer)', () => {
  const lines = [tap('item-fries', 1, 2), tap('item-spiral'), tap('item-zingerburger'), tap('item-colddrink', 0, 2)];
  const hj = { nameEn: 'Sonu Hair Salon', billSlip: true, fridgeSlips: false, slipMode: 'order' as const, billHeader: 'Main Bazaar, Lahore\n0300-1234567', billFooter: 'Shukriya! Phir zaroor aaiye.' };

  function orderIn(mode: 'order' | 'stall', extra: Partial<Order> = {}): Order {
    const { groups: g } = groupLines(lines, counters, false, mode);
    const { tokens } = issueTokens(g, counters, { 'ctr-fries': 30, 'ctr-burger': 11 }, 57);
    return {
      id: 'o2', updatedAt: 1, day: '2026-10-22', createdAt: new Date(2026, 9, 22, 20, 5).getTime(), number: 57,
      lines, total: cartTotal(lines), type: 'eat', table: 6, pay: 'cash', given: 2000, change: 2000 - cartTotal(lines),
      tokens, status: 'done', deviceId: 'd', ...extra,
    };
  }

  it("'order' mode: one kitchen slip, the token is the order number, the table is printed big", () => {
    const o = orderIn('order');
    expect(o.tokens).toHaveLength(1);
    expect(o.tokens[0].number).toBe(57);
    const slips = buildSlips(o, { shop: hj, counters });
    expect(slips.map((s) => s.kind)).toEqual(['product', 'bill']);
    const kitchen = text(slips[0]);
    expect(kitchen.slice(0, 2)).toEqual(['TOKEN', '57']);
    expect(kitchen).toContain('TABLE 6');
    expect(kitchen).toContain('2 x Fries (Rs 100)');
    expect(kitchen).toContain('1 x Zinger Burger');
    expect(kitchen.join(' ')).not.toMatch(/Cold Drink|TOTAL|Developed|\| 200/); // no drinks, no prices, no credit
  });

  it("'order' mode bill: big token, header, footer, drinks and money", () => {
    const bill = text(buildSlips(orderIn('order'), { shop: hj, counters })[1]);
    expect(bill).toContain('TOKEN 57');
    expect(bill).toContain('Main Bazaar, Lahore');
    expect(bill).toContain('0300-1234567');
    expect(bill).toContain('TABLE 6 | 8:05 PM');
    expect(bill).toContain('2 x Cold Drink (Regular) | 240');
    expect(bill).toContain('TOTAL | Rs 1,040');
    expect(bill).toContain('Cash Rs 2,000 | Change Rs 960');
    expect(bill).toContain('Shukriya! Phir zaroor aaiye.');
    expect(bill.join(' ')).toContain('Software by Vyranium');
  });

  it("'stall' mode: one slip per stall, each with that stall's own token", () => {
    const o = orderIn('stall');
    expect(o.tokens.map((t) => [t.name, t.number])).toEqual([['Fries', 31], ['Burger & Rolls', 12]]);
    const slips = buildSlips(o, { shop: { ...hj, slipMode: 'stall' }, counters });
    expect(slips.map((s) => s.title)).toEqual(['Token 31 - Fries', 'Token 12 - Burger & Rolls', 'Customer bill']);
    expect(text(slips[0])).toContain('1 x Spiral Potato');
  });

  it("undo never hands back an 'order' token (it is the order number)", () => {
    const o = orderIn('order');
    expect(releaseTokens({ 'ctr-fries': 30 }, o.tokens)).toEqual({ 'ctr-fries': 30 });
  });
});

describe('time, money, pin, reports', () => {
  it('a 1 AM sale belongs to the day before', () => {
    expect(businessDay(new Date(2026, 9, 19, 1, 30).getTime(), 4)).toBe('2026-10-18');
    expect(businessDay(new Date(2026, 9, 19, 4, 1).getTime(), 4)).toBe('2026-10-19');
    expect(weekStart('2026-10-18')).toBe('2026-10-12');
  });

  it('suggests sensible cash notes', () => {
    expect(quickCash(820)).toEqual([1000, 5000]);
    expect(quickCash(3630)).toEqual([4000, 5000]);
    expect(quickCash(1000)).toEqual([1500, 5000]);
    expect(lakh(1450000)).toBe('14.5 lakh');
  });

  it('hashes the PIN correctly', () => {
    expect(sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    const rec = makePin('1234');
    expect(checkPin('1234', rec)).toBe(true);
    expect(checkPin('1235', rec)).toBe(false);
  });

  it('sums sales and percentages', () => {
    const a = order([tap('item-fries', 1)], { id: 'a' });
    const b = order([tap('item-zingerburger')], { id: 'b', pay: 'jazzcash' });
    const c = order([tap('item-spiral')], { id: 'c', status: 'cancelled' });
    const s = summarise([a, b, c], '2026-10-18', '2026-10-18');
    expect(s.total).toBe(550);
    expect(s.orders).toBe(2);
    expect(s.byPay.online).toBe(450);
    expect(s.cancelled).toBe(1);
    expect(percents([1, 1, 1])).toEqual([34, 33, 33]);
  });
});
