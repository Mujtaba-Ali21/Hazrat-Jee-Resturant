/**
 * Picture mode: draws a slip onto a canvas, dot for dot, as wide as the
 * printer's print head (384 dots on 58 mm paper, 576 dots on 80 mm).
 * encode.ts then turns the canvas into printer dots.
 */
import type { Slip, SlipLine } from '../core/slips';
import { columnsFor, padRow, smallColumnsFor, wrapText, type LogoCanvases } from './encode';

const FONT = '"JetBrains Mono Variable", "JetBrains Mono", "Courier New", monospace';

export function dotsFor(paper: 58 | 80): number {
  return paper === 80 ? 576 : 384;
}

export async function drawSlip(slip: Slip, paper: 58 | 80, logos: LogoCanvases = {}): Promise<HTMLCanvasElement> {
  try {
    await document.fonts?.load(`700 20px ${FONT}`);
  } catch {
    /* use the fallback font */
  }
  const width = dotsFor(paper);
  const cols = columnsFor(paper);
  const cw = width / cols; // width of one character
  const scw = width / smallColumnsFor(paper);
  const lh = Math.round(cw * 2.2); // normal line height

  // First pass: measure the height.
  const heights = slip.lines.map((l) => (l.t === 'logo' ? (logos[l.src]?.height ?? 0) + 8 : lineHeight(l, lh, cols, paper)));
  const height = Math.ceil((heights.reduce((a, b) => a + b, 0) + 16) / 8) * 8;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = '#000';
  ctx.textBaseline = 'middle';

  let y = 8;
  slip.lines.forEach((l, i) => {
    const h = heights[i];
    const mid = y + h / 2;
    if (l.t === 'logo') {
      const c = logos[l.src];
      if (c) ctx.drawImage(c, Math.round((width - c.width) / 2), y + 4);
    } else if (l.t === 'text' && l.wrap) {
      const n = l.small ? smallColumnsFor(paper) : cols;
      const charW = l.small ? scw : cw;
      ctx.font = `${l.bold ? 800 : 500} ${(charW / 0.6).toFixed(1)}px ${FONT}`;
      ctx.textAlign = 'left';
      const rowH = l.small ? lh * 0.85 : lh;
      wrapText(l.text, n, l.indent ?? 0).forEach((r, k) => ctx.fillText(r, 0, y + rowH * k + rowH / 2, width));
    } else if (l.t === 'text') {
      const scale = l.size && l.size > 1 ? l.size : 1;
      const sy = scale > 1 ? scale : l.tall ? 2 : 1;
      const charW = l.small ? scw : cw * scale;
      ctx.font = `${l.bold ? 800 : 500} ${(charW / 0.6).toFixed(1)}px ${FONT}`;
      ctx.textAlign = l.align === 'center' ? 'center' : l.align === 'right' ? 'right' : 'left';
      const x = l.align === 'center' ? width / 2 : l.align === 'right' ? width : 0;
      ctx.save();
      ctx.translate(x, mid);
      ctx.scale(1, sy / (scale > 1 ? scale : 1));
      ctx.fillText(l.text, 0, 0, width);
      ctx.restore();
    } else if (l.t === 'row') {
      ctx.font = `${l.bold ? 800 : 500} ${(cw / 0.6).toFixed(1)}px ${FONT}`;
      ctx.textAlign = 'left';
      const rows = padRow(l.left, l.right, cols);
      const rh = l.tall ? lh * 1.8 : lh;
      rows.forEach((r, k) => {
        ctx.save();
        ctx.translate(0, y + rh * k + rh / 2);
        if (l.tall) ctx.scale(1, 1.8);
        ctx.fillText(r, 0, 0, width);
        ctx.restore();
      });
    } else if (l.t === 'rule') {
      for (let x = 0; x < width; x += 10) ctx.fillRect(x, mid - 1, 6, 2);
    }
    y += h;
  });
  return canvas;
}

function lineHeight(l: SlipLine, lh: number, cols: number, paper: 58 | 80): number {
  switch (l.t) {
    case 'text':
      if (l.wrap) return (l.small ? lh * 0.85 : lh) * wrapText(l.text, l.small ? smallColumnsFor(paper) : cols, l.indent ?? 0).length;
      if (l.size && l.size > 1) return lh * l.size * 0.9;
      if (l.tall) return lh * 1.8;
      return l.small ? lh * 0.85 : lh;
    case 'row':
      return (l.tall ? lh * 1.8 : lh) * padRow(l.left, l.right, cols).length;
    case 'rule':
      return lh * 0.8;
    case 'gap':
      return lh * l.n;
    case 'logo':
      return 0;
  }
}
