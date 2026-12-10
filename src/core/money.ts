/**
 * Money helpers. Prices are whole rupees.
 */

/** 1450 → "Rs 1,450" */
export function rs(amount: number): string {
  return 'Rs ' + amount.toLocaleString('en-US');
}

/** 1450 → "1,450" */
export function num(amount: number): string {
  return amount.toLocaleString('en-US');
}

/** 1450000 → "14.5 lakh" (how shop owners in Pakistan talk about big numbers). */
export function lakh(amount: number): string | null {
  if (amount < 100000) return null;
  return (amount / 100000).toFixed(1).replace(/\.0$/, '') + ' lakh';
}

/**
 * Suggested "customer gave" amounts for the cash buttons.
 * For a total of 820 → [1000, 5000]; for 3630 → [4000, 5000].
 * Always the next round 500, then the next note above that.
 */
export function quickCash(total: number): number[] {
  if (total <= 0) return [];
  const out: number[] = [];
  let first = Math.ceil(total / 500) * 500;
  if (first === total) first += 500;
  out.push(first);
  const notes = [1000, 5000, 10000, 20000, 50000];
  const next = notes.find((n) => n > first && n >= total);
  if (next) out.push(next);
  return out;
}

/** Old JazzCash / Easypaisa payments count as Online. */
export function payKey<P extends string>(p: P): P | 'online' {
  return p === 'jazzcash' || p === 'easypaisa' ? 'online' : p;
}

/**
 * How much of an order came in by each way of paying. An udhar order with part paid now
 * is split: the part paid now under its way of paying, the rest under udhar.
 */
export function orderPayParts(o: { pay: string; total: number; paidNow?: number; paidNowPay?: string }): [string, number][] {
  if (o.pay === 'udhar' && o.paidNow) return [[payKey(o.paidNowPay ?? 'cash'), o.paidNow], ['udhar', o.total - o.paidNow]];
  return [[payKey(o.pay), o.total]];
}
