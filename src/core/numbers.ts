/**
 * TOKEN NUMBERS ON SEVERAL DEVICES (website + phone) – how they never clash.
 *
 * Each device counts in its own "block" of numbers:
 *
 *     the website (the main device)   1, 2, 3 …      (start 0)
 *     a phone linked later          501, 502 …      (start 500)
 *     a third device               1001, 1002 …     (start 1000)
 *
 * So even when the internet is down and both are taking orders, no two orders
 * ever get the same token. When the internet comes back the online backup
 * simply copies each device's orders to the other: the sales add up and every
 * order keeps its number. Nothing has to be fixed by hand.
 *
 * A device linked with a shop code picks the next free block by itself; the
 * owner can change it in Settings → Backup ("Token numbers on this device").
 * Every day each device starts again at its first number (1, or 501…).
 *
 * Which orders count towards THIS device's next number:
 *   • every order (from any device) whose number is inside this device's
 *     block – so two devices that share a block still share one sequence
 *     while they are online, like before;
 *   • this device's own orders past the end of the block (a very busy day:
 *     order 501 on the website) – but only ones made since the block was
 *     chosen, so changing the block starts fresh.
 */
import type { Order } from './types';
import { ORDER_SLIP_KEY, type TokenState } from './slips';

/** Numbers per device per day before the next device's block starts. */
export const BLOCK = 500;

/** This device's block: numbers start after `base`. `since` = when it was chosen. */
export interface NumberBlock {
  base: number;
  since: number;
}

export const DEFAULT_BLOCK: NumberBlock = { base: 0, since: 0 };

type OrderLike = Pick<Order, 'number' | 'deviceId' | 'createdAt' | 'tokens'>;

/** Is `n` (a number on order `o`) part of this device's sequence? */
export function isMine(n: number, o: Pick<Order, 'deviceId' | 'createdAt'>, me: string, block: NumberBlock): boolean {
  if (n <= block.base) return false;
  if (n <= block.base + BLOCK) return true;
  return o.deviceId === me && o.createdAt >= block.since;
}

/**
 * The last order number and last token of each stall used so far today on
 * this device (worked out from the saved numbers AND the day's orders, so
 * numbers never repeat – not even after a restore or a sync).
 */
export function lastNumbers(
  orders: OrderLike[],
  saved: { tokens: TokenState; orderNo: number } | undefined,
  me: string,
  block: NumberBlock,
): { tokens: TokenState; orderNo: number } {
  const tokens: TokenState = { ...(saved?.tokens ?? {}) };
  let orderNo = Math.max(saved?.orderNo ?? 0, block.base);
  for (const o of orders) {
    if (isMine(o.number, o, me, block)) orderNo = Math.max(orderNo, o.number);
    for (const t of o.tokens) {
      if (t.itemId === ORDER_SLIP_KEY) continue; // that token is just the order number
      if (isMine(t.number, o, me, block)) tokens[t.counterId] = Math.max(tokens[t.counterId] ?? block.base, t.number);
    }
  }
  return { tokens, orderNo };
}

/** The first block no other device uses (never 0 – that is the main device's). */
export function freeBase(taken: number[]): number {
  let base = BLOCK;
  while (taken.includes(base)) base += BLOCK;
  return base;
}

/** "1", "501", "1001" – the first token number of a block, as shown to the owner. */
export const firstNumber = (base: number) => base + 1;
