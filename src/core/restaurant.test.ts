import { describe, expect, it } from 'vitest';
import { balances, udharInPeriod, waNumber } from './khata';
import { currentShift, nextChange, onShift, shiftByClock } from './shifts';
import { buildSlips } from './slips';
import type { LedgerEntry, Order, Party } from './types';
import { newer } from '../data/updates';
import { wrapText } from '../printing/encode';

const S = { on: true, auto: true, dayFrom: 8, dayTo: 16, lock: false };
const at = (h: number, m = 0) => new Date(2026, 11, 9, h, m).getTime();

describe('day menu', () => {
  it('follows the clock', () => {
    expect(shiftByClock(S, at(9))).toBe('day');
    expect(shiftByClock(S, at(16, 30))).toBe('night');
    expect(shiftByClock(S, at(2))).toBe('night');
    expect(shiftByClock({ ...S, dayFrom: 22, dayTo: 3 }, at(1))).toBe('day'); // over midnight
  });
  it('a hand switch lasts until the next change-over', () => {
    const manual = { shift: 'night' as const, until: nextChange(S, at(9)) };
    expect(manual.until).toBe(at(16));
    expect(currentShift(S, at(10), manual)).toBe('night');
    expect(currentShift(S, at(17), manual)).toBe('night');
    expect(currentShift(S, at(9), { shift: 'night', until: at(8, 59) })).toBe('day');
    expect(currentShift({ ...S, on: false }, at(9))).toBeNull();
  });
  it('day menu = day + both; evening = everything but day-only', () => {
    expect(onShift({}, 'day')).toBe(false);
    expect(onShift({}, 'night')).toBe(true);
    expect(onShift({ shift: 'both' }, 'day')).toBe(true);
    expect(onShift({ shift: 'day' }, 'night')).toBe(false);
    expect(onShift({ shift: 'night' }, null)).toBe(true);
  });
});

describe('udhar', () => {
  const parties: Party[] = [{ id: 'c', updatedAt: 1, kind: 'customer', name: 'Asif' }, { id: 's', updatedAt: 1, kind: 'supplier', name: 'Chicken wala' }];
  const e = (partyId: string, type: 'udhar' | 'paid', amount: number, day: string): LedgerEntry => ({ id: `${partyId}${type}${amount}`, updatedAt: 1, at: Date.parse(`${day}T12:00`), day, partyId, type, amount });
  const ledger = [e('c', 'udhar', 500, '2026-12-01'), e('c', 'udhar', 300, '2026-12-03'), e('c', 'paid', 600, '2026-12-05'), e('s', 'udhar', 9000, '2026-12-02')];
  it('balance = udhar − paid; payments clear the oldest first', () => {
    const rows = balances(parties, ledger);
    const c = rows.find((r) => r.party.id === 'c')!;
    expect(c.balance).toBe(200);
    expect(c.oldestOpenAt).toBe(Date.parse('2026-12-03T12:00'));
    expect(rows[0].party.id).toBe('s'); // biggest first
  });
  it('period totals and WhatsApp numbers', () => {
    expect(udharInPeriod(ledger, parties, '2026-12-01', '2026-12-04')).toEqual({ given: 800, received: 0, receivedCash: 0, supplierUdhar: 9000, supplierPaid: 0 });
    // Paid back online is not cash in the drawer.
    const more = [...ledger, { ...e('c', 'paid', 100, '2026-12-05'), id: 'on', pay: 'online' as const }];
    expect(udharInPeriod(more, parties, '2026-12-05', '2026-12-05')).toMatchObject({ received: 700, receivedCash: 600 });
    expect(waNumber('0300-1234567')).toBe('923001234567');
  });
  it('the bill says what is on udhar', () => {
    const o: Order = { id: 'o', updatedAt: 1, day: '2026-12-09', createdAt: at(20), number: 4, total: 900, sub: 900, type: 'parcel', pay: 'udhar', partyId: 'c', paidNow: 200, tokens: [{ itemId: 'order', counterId: '', code: '', number: 4 }], status: 'done', deviceId: 'd',
      lines: [{ key: 'k', itemId: 'hj-d8', nameEn: 'Deal 8', nameUr: '', sizeId: 's', sizeEn: '', sizeUr: '', sizeCount: 1, basePrice: 900, options: [], unitPrice: 900, qty: 1, counterId: 'x', fridge: false }] };
    const slips = buildSlips(o, { shop: { nameEn: 'Hazrat Jee', billSlip: true, fridgeSlips: false, slipMode: 'order' }, counters: [], logo: 'data:logo', descs: { 'hj-d8': 'Tikka Ran, Half Chicken Qeema, 5 Chapati' } });
    const kitchen = slips[0].lines;
    expect(kitchen.some((l) => l.t === 'text' && l.text.includes('Half Chicken Qeema'))).toBe(true); // the cook sees what is inside
    expect(kitchen.some((l) => l.t === 'logo')).toBe(false); // no logo on kitchen slips
    const bill = slips[1].lines;
    expect(bill[0]).toEqual({ t: 'logo', src: 'data:logo' });
    expect(bill.some((l) => l.t === 'row' && l.left.startsWith('UDHAR') && l.right === 'Rs 700')).toBe(true);
  });
});

describe('updates and printing', () => {
  it('compares versions', () => {
    expect(newer('2.0.10', '2.0.9')).toBe(true);
    expect(newer('2.0.0', '2.0.0')).toBe(false);
    expect(newer('1.9', '2.0.0')).toBe(false);
  });
  it('wraps long kitchen lines', () => {
    const w = wrapText('Half Chicken Karahi, Half Plate Malai Boti, 8 Chapati, 4 Paratha, 1 Liter Cold', 32, 3);
    expect(w.every((l) => l.length <= 32 && l.startsWith('   '))).toBe(true);
    expect(w.join(' ').replace(/\s+/g, ' ').trim()).toBe('Half Chicken Karahi, Half Plate Malai Boti, 8 Chapati, 4 Paratha, 1 Liter Cold');
  });
});
