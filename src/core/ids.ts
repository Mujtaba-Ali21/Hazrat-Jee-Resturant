/**
 * Random ids and codes.
 */

/** A random id for a new record, e.g. "k3f9x0a2b7c1d8e4". Made on the phone, works offline. */
export function newId(): string {
  const bytes = randomBytes(10);
  return Array.from(bytes, (b) => (b % 36).toString(36)).join('') + Date.now().toString(36).slice(-4);
}

/**
 * The secret "shop code" used for the online backup, e.g. "PK7Q-M3XD-9TWA-HF2C".
 * Anyone who knows it can open the shop's data, so it is long and random
 * (16 characters from 31 symbols ≈ 79 bits). Easy-to-confuse characters
 * (0/O, 1/I/L) are left out so it's easy to read out over the phone.
 */
export function newShopCode(): string {
  const alphabet = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
  const bytes = randomBytes(16);
  const chars = Array.from(bytes, (b) => alphabet[b % alphabet.length]);
  return [0, 4, 8, 12].map((i) => chars.slice(i, i + 4).join('')).join('-');
}

/** Clean up a shop code typed by hand: upper case, no spaces, dashes in the right places. */
export function normaliseShopCode(input: string): string {
  const raw = input.toUpperCase().replace(/[^0-9A-Z]/g, '');
  return raw.match(/.{1,4}/g)?.join('-') ?? '';
}

function randomBytes(n: number): Uint8Array {
  const out = new Uint8Array(n);
  if (globalThis.crypto?.getRandomValues) globalThis.crypto.getRandomValues(out);
  else for (let i = 0; i < n; i++) out[i] = Math.floor(Math.random() * 256);
  return out;
}
