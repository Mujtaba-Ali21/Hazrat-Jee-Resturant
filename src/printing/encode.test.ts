/**
 * Tests for the printer bytes (ESC/POS). Run with:  npm test
 */
import { describe, expect, it } from 'vitest';
import { testSlip } from '../core/slips';
import { bottomMmOf, encodeSlip, padRow, toPrintable } from './encode';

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

  it('cutter: feeds the space below (text default 8 mm = 64 dots), then cuts', () => {
    expect(text.endsWith('<1b>J@<1d>VB<0>')).toBe(true); // ESC J 64, GS V 66 0
    // Picture mode keeps its own number (default 30 mm) – setting text's never changes it.
    expect(bottomMmOf({ paper: 80, feedLines: 0, mode: 'image', bottomMm: 8 })).toBe(30);
    expect(bottomMmOf({ paper: 80, feedLines: 0, mode: 'image', bottomMmPic: 22, bottomMm: 8 })).toBe(22);
    expect(bottomMmOf({ paper: 80, feedLines: 0, mode: 'text', bottomMmPic: 22 })).toBe(8);
    const t = show(encodeSlip(testSlip('Shop', 80), { paper: 80, feedLines: 0, cut: 'cutter', bottomMm: 6 }));
    expect(t.endsWith('<1b>J0<1d>VB<0>')).toBe(true); // 6 mm = 48 dots
    const tooSmall = show(encodeSlip(testSlip('Shop', 80), { paper: 80, feedLines: 0, cut: 'cutter', bottomMm: 0 }));
    expect(tooSmall.endsWith('<1b>J <1d>VB<0>')).toBe(true); // never below 4 mm = 32 dots
  });

  it('never uses ESC a / ESC M (the Speed-X mixes them up): print mode only, centred with spaces', () => {
    expect(text).not.toContain('<1b>a');
    expect(text).not.toContain('<1b>M');
    expect(text).toMatch(/<1b>!<8> {10,}TEST PRINT<a>/); // bold, centred by spaces
  });

  it('no blank lines at the start or end of a slip', () => {
    const slip = { ...testSlip('Shop', 80), lines: [{ t: 'gap' as const, n: 2 }, ...testSlip('Shop', 80).lines, { t: 'gap' as const, n: 3 }] };
    const t = show(encodeSlip(slip, { paper: 80, feedLines: 0, cut: 'cutter' }));
    expect(t.startsWith('<1b>@<1b>!<0><1b>!')).toBe(true);
    expect(t).not.toContain('<1b>d<3><1b>JP');
  });

  it('tear-off printers only feed (no cut command)', () => {
    const t = show(encodeSlip(testSlip('Shop', 58), { paper: 58, feedLines: 4, cut: 'tear' }));
    expect(t.endsWith('<1b>d<4>')).toBe(true);
    expect(t).not.toContain('<1d>V');
  });

  it('space above the slip in mm (old setting in lines still works)', () => {
    const t = show(encodeSlip(testSlip('Shop', 58), { paper: 58, feedLines: 0, topMm: 5 }));
    expect(t.startsWith('<1b>@<1b>!<0><1b>J(')).toBe(true); // 5 mm = 40 dots
    const old = show(encodeSlip(testSlip('Shop', 58), { paper: 58, feedLines: 0, topLines: 2 }));
    expect(old.startsWith('<1b>@<1b>!<0><1b>J@')).toBe(true); // 2 lines ≈ 8 mm = 64 dots
  });

  it('never prints big text squashed (tall-thin): big means double width and height', () => {
    expect(text).not.toMatch(/<1d>!<1>/); // GS ! 0x01 = double height only
  });

  it('uses only plain newlines (no carriage returns that some printers print twice)', () => {
    expect(text).not.toContain('<d>');
  });
});
