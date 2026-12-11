/**
 * A pretend receipt printer: reads the very bytes we send (ESC/POS) and draws what the
 * printer would print, dot for dot, on an 80 mm / 58 mm strip – for the live preview in
 * Settings → Printer.
 *
 * Exact for pictures (logo, picture mode) and for the paper fed (space above / below, cut).
 * Text mode is drawn with a monospace font in the printer's character cells (12 × 24 dots,
 * small 9 × 17), so line breaks, alignment and sizes match; the letter shapes are the
 * printer's own on paper.
 */

export interface PrintedStrip {
  canvas: HTMLCanvasElement;
  /** Dots from the top to where the paper is cut (one per slip). */
  cuts: number[];
}

const LINE = 30; // default line spacing (dots) of Epson-type printers: 1/6 inch at 203 dpi ≈ 3.75 mm

interface Op {
  y: number;
  draw: (ctx: CanvasRenderingContext2D) => void;
}

export function emulate(bytes: Uint8Array, widthDots: number, topGapDots = 0): PrintedStrip {
  const ops: Op[] = [];
  const cuts: number[] = [];
  let y = topGapDots;
  let mode = 0; // ESC ! bits
  let gw = 1;
  let gh = 1; // GS ! size
  let align = 0;
  let fontB = false;
  let bold = false;
  let buf = '';
  let afterPicture = false; // last thing printed was a picture (see the cut)
  let lineMode = { fontB, bold, w: 1, h: 1, align };

  const cur = () => {
    const small = fontB || (mode & 0x01) === 1;
    return {
      fontB: small,
      bold: bold || (mode & 0x08) !== 0,
      w: Math.max(gw, mode & 0x20 ? 2 : 1),
      h: Math.max(gh, mode & 0x10 ? 2 : 1),
      align,
    };
  };
  const flush = () => {
    const m = buf ? lineMode : cur();
    const cw = (m.fontB ? 9 : 12) * m.w;
    const ch = (m.fontB ? 17 : 24) * m.h;
    const adv = Math.max(LINE, ch + 6);
    if (buf) {
      const text = buf;
      const top = y;
      const width = text.length * cw;
      const x0 = m.align === 1 ? Math.max(0, (widthDots - width) / 2) : m.align === 2 ? Math.max(0, widthDots - width) : 0;
      ops.push({
        y: top + adv,
        draw: (ctx) => {
          // A monospace face sized so one character fills one printer cell.
          const px = (m.fontB ? 9 : 12) / 0.6;
          ctx.save();
          ctx.translate(x0, top + adv - 6 - ch);
          ctx.scale(m.w, m.h);
          ctx.font = `${m.bold ? 700 : 500} ${px}px "JetBrains Mono Variable", ui-monospace, monospace`;
          ctx.textBaseline = 'alphabetic';
          ctx.fillStyle = '#111';
          for (let i = 0; i < text.length; i++) ctx.fillText(text[i], i * (cw / m.w), (ch / m.h) * 0.82);
          ctx.restore();
        },
      });
    }
    y += adv;
    buf = '';
  };

  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i];
    if (b === 0x0a) {
      flush();
      continue;
    }
    if (b === 0x1b) {
      const c = bytes[i + 1];
      if (c === 0x40) { mode = 0; gw = gh = 1; align = 0; fontB = false; bold = false; i += 1; }
      else if (c === 0x21) { mode = bytes[i + 2]; i += 2; }
      else if (c === 0x61) { align = bytes[i + 2] % 48; i += 2; }
      else if (c === 0x4d) { fontB = bytes[i + 2] % 48 === 1; i += 2; }
      else if (c === 0x45) { bold = bytes[i + 2] % 48 === 1; i += 2; }
      else if (c === 0x64) { if (buf) flush(); y += bytes[i + 2] * LINE; i += 2; }
      else if (c === 0x4a) { if (buf) flush(); y += bytes[i + 2]; i += 2; }
      else i += 2;
      continue;
    }
    if (b === 0x1d) {
      const c = bytes[i + 1];
      if (c === 0x21) { const n = bytes[i + 2]; gw = (n >> 4) + 1; gh = (n & 15) + 1; i += 2; }
      else if (c === 0x76 && bytes[i + 2] === 0x30) {
        const wb = bytes[i + 4] | (bytes[i + 5] << 8);
        const h = bytes[i + 6] | (bytes[i + 7] << 8);
        const data = bytes.slice(i + 8, i + 8 + wb * h);
        const top = y;
        ops.push({
          y: top + h,
          draw: (ctx) => {
            const img = ctx.createImageData(wb * 8, h);
            for (let r = 0; r < h; r++)
              for (let x = 0; x < wb * 8; x++) {
                if (!(data[r * wb + (x >> 3)] & (0x80 >> (x & 7)))) continue;
                const k = (r * wb * 8 + x) * 4;
                img.data[k] = img.data[k + 1] = img.data[k + 2] = 17;
                img.data[k + 3] = 255;
              }
            const off = align === 1 ? Math.max(0, (widthDots - wb * 8) / 2) : 0;
            const tmp = document.createElement('canvas');
            tmp.width = wb * 8;
            tmp.height = h;
            tmp.getContext('2d')!.putImageData(img, 0, 0);
            ctx.drawImage(tmp, off, top);
          },
        });
        y += h;
        afterPicture = true;
        i += 7 + wb * h;
      } else if (c === 0x56) {
        const m = bytes[i + 2];
        if (buf) flush();
        // Measured on the Speed-X: after a picture the paper is cut about 10 mm sooner than the
        // bytes say (picture slips came out cut right under the last line). encodeCanvas adds those
        // 10 mm, so here they are taken off again – the preview shows what really comes out.
        cuts.push(afterPicture ? Math.max(0, y - 80) : y);
        i += m === 65 || m === 66 ? 3 : 2;
      } else i += 2;
      continue;
    }
    if (!buf) lineMode = cur();
    afterPicture = false;
    buf += String.fromCharCode(b);
  }
  if (buf) flush();

  const canvas = document.createElement('canvas');
  canvas.width = widthDots;
  canvas.height = Math.max(y, ...cuts, 1);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  for (const o of ops) o.draw(ctx);
  return { canvas, cuts };
}
