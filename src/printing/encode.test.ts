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
  const bytes = encodeSlip(testSlip('Sonu Hair Salon', 58), { paper: 58, feedLines: 3 });
  const text = show(bytes);

  it('starts by resetting the printer', () => {
    expect(bytes[0]).toBe(0x1b);
    expect(bytes[1]).toBe(0x40); // ESC @
  });

  it('prints the shop name, the token and the developer credit', () => {
    expect(text).toContain('SONU HAIR SALON');
    expect(text).toContain('57');
    expect(text).toContain('Software by Vyranium | vyranium.com');
    expect(text).toContain('Mujtaba | 0315-3380250');
  });

  it('feeds the extra lines, then feeds up to the cutter and cuts', () => {
    expect(text.endsWith('<1b>d<3><1b>JP<1d>VB<0>')).toBe(true); // ESC d 3, ESC J 80, GS V 66 0
  });

  it('tear-off printers only feed (no cut command)', () => {
    const t = show(encodeSlip(testSlip('Shop', 58), { paper: 58, feedLines: 4, cut: 'tear' }));
    expect(t.endsWith('<1b>d<4>')).toBe(true);
    expect(t).not.toContain('<1d>V');
  });

  it('blank lines before the slip', () => {
    const t = show(encodeSlip(testSlip('Shop', 58), { paper: 58, feedLines: 0, topLines: 2 }));
    expect(t.startsWith('<1b>@<1b>M<0><1d>!<0><1b>d<2>')).toBe(true);
  });

  it('never prints big text squashed (tall-thin): big means double width and height', () => {
    expect(text).not.toMatch(/<1d>!<1>/); // GS ! 0x01 = double height only
  });

  it('uses only plain newlines (no carriage returns that some printers print twice)', () => {
    expect(text).not.toContain('<d>');
  });
});
