/**
 * A tiny ESC/POS writer: only the commands every Epson-compatible receipt
 * printer understands (Speed-X, Xprinter, Hoin, Rongta, Epson…).
 *
 * Kept deliberately small – every command here was checked against cheap
 * printers. Unknown commands make some printers print stray letters, so we
 * never send anything "nice to have".
 */
export class EscPos {
  private parts: number[] = [];
  /** The font and size asked for last: sent again with every line (see line()). */
  private cur = { font: 0, size: 0 };

  /** ESC @ – reset the printer to its defaults (font A, left, normal size). */
  init(): this {
    return this.raw(0x1b, 0x40);
  }

  raw(...bytes: number[]): this {
    for (const b of bytes) this.parts.push(b & 0xff);
    return this;
  }

  bytes(data: Uint8Array | number[]): this {
    for (const b of data) this.parts.push(b);
    return this;
  }

  /** ESC a n – 0 left, 1 centre, 2 right. Applies to text and pictures. */
  align(a: 'left' | 'center' | 'right'): this {
    return this.raw(0x1b, 0x61, a === 'center' ? 1 : a === 'right' ? 2 : 0);
  }

  /** ESC E n – bold on / off. */
  bold(on: boolean): this {
    return this.raw(0x1b, 0x45, on ? 1 : 0);
  }

  /** GS ! n – character width and height multipliers (1–8 each). */
  size(w: number, h: number): this {
    const cw = Math.min(8, Math.max(1, w)) - 1;
    const ch = Math.min(8, Math.max(1, h)) - 1;
    this.cur.size = (cw << 4) | ch;
    return this.raw(0x1d, 0x21, this.cur.size);
  }

  /** ESC M n – font A (12×24, normal) or B (9×17, small). */
  font(f: 'A' | 'B'): this {
    this.cur.font = f === 'B' ? 1 : 0;
    return this.raw(0x1b, 0x4d, this.cur.font);
  }

  /** Plain ASCII text (anything else must be swapped out before – see toPrintable). */
  text(s: string): this {
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      this.parts.push(c >= 0x20 && c < 0x7f ? c : 0x3f);
    }
    return this;
  }

  line(s = ''): this {
    return this.text(s).raw(0x0a);
  }

  /**
   * ESC ! n – the oldest "print mode" command: font A, bold, double width / height in ONE byte.
   * Text mode uses only this (no ESC a / ESC M): on the Speed-X SP-90A those two undo each
   * other (alignment dropped the font, the font dropped the alignment), so slips came out
   * 3/4 wide or not centred. Centring is done with spaces instead.
   */
  mode(o: { bold?: boolean; wide?: boolean; tall?: boolean; small?: boolean } = {}): this {
    return this.raw(0x1b, 0x21, (o.small ? 0x01 : 0) | (o.bold ? 0x08 : 0) | (o.tall ? 0x10 : 0) | (o.wide ? 0x20 : 0));
  }

  /** ESC d n – print and feed n lines. */
  feedLines(n: number): this {
    let left = Math.max(0, Math.round(n));
    while (left > 0) {
      const k = Math.min(left, 255);
      this.raw(0x1b, 0x64, k);
      left -= k;
    }
    return this;
  }

  /** ESC J n – feed n dots (1 dot = 1/8 mm on 203 dpi printers). */
  feedDots(n: number): this {
    let left = Math.max(0, Math.round(n));
    while (left > 0) {
      const k = Math.min(left, 255);
      this.raw(0x1b, 0x4a, k);
      left -= k;
    }
    return this;
  }

  /**
   * GS v 0 – a black-and-white picture.
   * `rows` is 1 bit per dot, `widthBytes` bytes per row, most significant bit = leftmost dot.
   */
  raster(rows: Uint8Array, widthBytes: number, height: number): this {
    if (!height || !widthBytes) return this;
    this.raw(0x1d, 0x76, 0x30, 0, widthBytes & 0xff, widthBytes >> 8, height & 0xff, height >> 8);
    return this.bytes(rows.subarray(0, widthBytes * height));
  }

  /**
   * GS V 66 0 – feed the paper up to the cutter, then cut (leaving a tiny hinge).
   * The printer itself knows how far the cutter is, so the last line is never cut through.
   */
  feedAndCut(): this {
    return this.raw(0x1d, 0x56, 0x42, 0);
  }

  encode(): Uint8Array {
    return Uint8Array.from(this.parts);
  }
}

/** 1-bit rows from a canvas: dark dots (below `threshold`) become black. Transparent = white. */
export function canvasBits(canvas: HTMLCanvasElement, threshold = 150): { bits: Uint8Array; widthBytes: number; height: number } {
  const w = canvas.width;
  const h = canvas.height;
  const widthBytes = Math.ceil(w / 8);
  const data = canvas.getContext('2d')!.getImageData(0, 0, w, h).data;
  const bits = new Uint8Array(widthBytes * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const a = data[i + 3];
      const lum = (data[i] * 299 + data[i + 1] * 587 + data[i + 2] * 114) / 1000;
      const v = (lum * a) / 255 + 255 - a; // on white
      if (v < threshold) bits[y * widthBytes + (x >> 3)] |= 0x80 >> (x & 7);
    }
  }
  return { bits, widthBytes, height: h };
}

/**
 * Write a whole picture (a full slip in picture mode, or a logo) efficiently.
 *
 * Learned on real printers (Speed-X SP-90A and other Hoin-based ones): after a
 * GS v 0 picture the paper only moves on in steps of 24 dots, so a strip
 * 20 dots tall doesn't move the paper at all and the next one prints on top
 * of it. So every strip is a multiple of 24 dots tall.
 *
 *  • Blank stretches of 24 dots or more are not sent as dots – the paper is just
 *    fed (ESC J). That makes a slip 30–50 % less data, so it prints faster.
 *  • The rest goes in strips of at most `band` rows, so printers with little
 *    memory never get more than they can hold.
 */
export function writePicture(p: EscPos, bits: Uint8Array, widthBytes: number, height: number, band = 240, trimTop = false): void {
  const STEP = 24;
  const blank = (y: number) => {
    if (y >= height) return true;
    const row = bits.subarray(y * widthBytes, (y + 1) * widthBytes);
    for (let i = 0; i < row.length; i++) if (row[i]) return false;
    return true;
  };
  let y = 0;
  // At the very top of a slip: white rows of the picture are just skipped (no paper fed).
  if (trimTop) while (y < height && blank(y)) y++;
  while (y < height) {
    let b = y;
    while (b < height && blank(b)) b++;
    if (b === height) break; // only white left: the finish feeds the paper anyway
    if (b - y >= STEP) {
      const feed = Math.floor((b - y) / STEP) * STEP;
      p.feedDots(feed);
      y += feed;
      continue;
    }
    // A strip: up to `band` rows, ending where a white gap of a full step starts.
    let end = y;
    let lastInk = y;
    while (end < height && end - y < band) {
      if (!blank(end)) lastInk = end;
      else if (end - lastInk >= STEP) break;
      end++;
    }
    const h = Math.min(band, Math.ceil((lastInk + 1 - y) / STEP) * STEP);
    const rows = new Uint8Array(widthBytes * h); // padded with white past the picture's end
    rows.set(bits.subarray(y * widthBytes, Math.min(height, y + h) * widthBytes));
    p.raster(rows, widthBytes, h);
    y += h;
  }
}
