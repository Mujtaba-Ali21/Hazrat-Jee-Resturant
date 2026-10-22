/**
 * Tests for the printer bytes (ESC/POS). Run with:  npm test
 */
import { describe, expect, it } from 'vitest';
import { testSlip } from '../core/slips';
import { encodeSlip, padRow, toPrintable } from './encode';

/** Bytes → readable text, control bytes shown as <1b> etc. */
function show(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => (b >= 32 && b < 127 ? String.fromCharCode(b) : `<${b.toString(16)}>`)).join('');
}

describe('slip text', () => {
  it('pads rows to the paper width', () => {
    expect(padRow('Change', 'Rs 560', 32)).toEqual(['Change                    Rs 560']);
    expect(padRow('Change', 'Rs 560', 32)[0]).toHaveLength(32);
  });

  it('wraps a long left side and keeps the amount on the last line', () => {
    const rows = padRow('2 x Extra Large Loaded Cheese Fries Special', '1,240', 32);
    expect(rows.length).toBeGreaterThan(1);
    expect(rows[rows.length - 1].endsWith('1,240')).toBe(true);
    for (const r of rows) expect(r.length).toBeLessThanOrEqual(32);
  });

  it('turns fancy characters into ones every printer has', () => {
    expect(toPrintable('Mujtaba · MJT – “best” café ×2')).toBe('Mujtaba | MJT - "best" cafe x2');
    expect(toPrintable('پوٹیٹو')).toBe('??????');
  });
});

describe('printer bytes', () => {
  const bytes = encodeSlip(testSlip('Hazrat Jee', 58), { paper: 58, feedLines: 3 });
  const text = show(bytes);

  it('starts by resetting the printer', () => {
    expect(bytes[0]).toBe(0x1b);
    expect(bytes[1]).toBe(0x40); // ESC @
  });

  it('prints the shop name, the token and the developer credit', () => {
    expect(text).toContain('HAZRAT JEE');
    expect(text).toContain('57');
    expect(text).toContain('Developed By Mujtaba | MJT Technologies');
    expect(text).toContain('0315-2369281 | mujtaba.dev21@gmail.com');
  });

  it('feeds paper and then cuts', () => {
    const cut = text.lastIndexOf('<1d>V'); // GS V = cut
    expect(cut).toBeGreaterThan(0);
    const before = text.slice(0, cut);
    expect(before.endsWith('<a><a><a>')).toBe(true); // 3 feed lines
  });

  it('uses only plain newlines (no carriage returns that some printers print twice)', () => {
    expect(text).not.toContain('<d>');
  });
});
