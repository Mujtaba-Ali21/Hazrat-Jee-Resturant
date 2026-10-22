/**
 * Token numbers on two devices (website + phone) – see numbers.ts.
 * Run with: npm test
 */
import { describe, expect, it } from 'vitest';
import { freeBase, isMine, lastNumbers, type NumberBlock } from './numbers';
import { ORDER_SLIP_KEY, issueTokens } from './slips';
import type { IssuedToken, Order } from './types';

const WEB = 'web-device';
const PHONE = 'phone-device';
const webBlock: NumberBlock = { base: 0, since: 0 };
const phoneBlock: NumberBlock = { base: 500, since: 0 };

/** An order as one-kitchen-slip mode makes it: the token is the order number. */
function o(number: number, deviceId: string, createdAt = 1000): Pick<Order, 'number' | 'deviceId' | 'createdAt' | 'tokens'> {
  const t: IssuedToken = { itemId: ORDER_SLIP_KEY, counterId: '', code: '', number };
  return { number, deviceId, createdAt, tokens: [t] };
}

describe('number blocks', () => {
  it('website counts 1, 2, 3… and the phone 501, 502… – even with each other’s orders synced in', () => {
    // Internet was down: both took orders, then the sync brought them together.
    const day = [o(1, WEB), o(2, WEB), o(501, PHONE), o(3, WEB), o(502, PHONE), o(503, PHONE)];
    expect(lastNumbers(day, undefined, WEB, webBlock).orderNo).toBe(3); // next on the website: 4
    expect(lastNumbers(day, undefined, PHONE, phoneBlock).orderNo).toBe(503); // next on the phone: 504
  });

  it('a fresh day starts at the block’s first number', () => {
    expect(lastNumbers([], undefined, WEB, webBlock).orderNo + 1).toBe(1);
    expect(lastNumbers([], undefined, PHONE, phoneBlock).orderNo + 1).toBe(501);
  });

  it('two devices on the same block share one sequence while online (like before)', () => {
    const day = [o(1, WEB), o(2, 'other-browser'), o(3, WEB)];
    expect(lastNumbers(day, undefined, 'other-browser', webBlock).orderNo).toBe(3);
  });

  it('a very busy website carries on past 500 without stealing the phone’s numbers', () => {
    const day = [o(500, WEB), o(501, WEB, 2000), o(501, PHONE)];
    // The website's own 501 counts for the website…
    expect(lastNumbers(day, undefined, WEB, webBlock).orderNo).toBe(501);
    // …and the phone's numbers are inside its own block anyway.
    expect(isMine(501, { deviceId: PHONE, createdAt: 1 }, WEB, webBlock)).toBe(false);
  });

  it('changing the block starts fresh (older orders of this device are not counted)', () => {
    const day = [o(1, PHONE), o(2, PHONE)]; // the phone used 1, 2 before it was linked
    expect(lastNumbers(day, undefined, PHONE, { base: 500, since: 5000 }).orderNo).toBe(500);
  });

  it('stall tokens use the block too', () => {
    const counters = [{ id: 'k', updatedAt: 1, name: 'Kitchen', code: '', sort: 1 }];
    const groups = [{ itemId: 'stall:k', counterId: 'k', nameEn: 'Kitchen', lines: [] }];
    const { tokens } = issueTokens(groups as never, counters, {}, 501, 500);
    expect(tokens[0].number).toBe(501);
  });

  it('a newly linked device takes the next free block', () => {
    expect(freeBase([0])).toBe(500);
    expect(freeBase([0, 500])).toBe(1000);
    expect(freeBase([0, 1000])).toBe(500);
  });
});
