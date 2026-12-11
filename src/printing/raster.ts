/**
 * Picture mode: draws a slip onto a canvas, dot for dot, as wide as the
 * printer's print head (384 dots on 58 mm paper, 576 dots on 80 mm).
 * encode.ts then turns the canvas into printer dots.
 *
 * Made for thermal paper: a clean, slightly heavy sans-serif (the app's own
 * font) at sizes where every letter is several dots thick, so nothing
 * comes out thin, broken or blurry. Text is pure black on white.
 */
import type { Slip, SlipLine } from '../core/slips';
import { dotsFor, type LogoCanvases } from './encode';

const SANS = '"Figtree Variable", "Figtree", "Helvetica Neue", Arial, sans-serif';

interface Look {
  w: number;
  pad: number;
  font: (px: number, weight: number) => string;
  base: number;
  small: number;
  big: number;
  lh: (px: number) => number;
}

function look(paper: 58 | 80): Look {
  const k = paper === 80 ? 1 : 0.72;
  return {
    w: dotsFor(paper),
    pad: Math.round(4 * k),
    font: (px, weight) => `${weight} ${Math.round(px)}px ${SANS}`,
    base: 26 * k,
    small: 21 * k,
    big: 38 * k,
    lh: (px) => Math.round(px * 1.28),
  };
}

let fontsReady: Promise<unknown> | null = null;
function loadFonts(): Promise<unknown> {
  if (!fontsReady) {
    fontsReady = Promise.all(
      ['500 24px', '600 24px', '800 24px'].map((f) => document.fonts?.load(`${f} ${SANS}`).catch(() => null)),
    ).catch(() => null);
  }
  return fontsReady;
}

type Ctx = CanvasRenderingContext2D;

/** Split text into lines that fit `width` pixels in the current font. */
function wrapPx(ctx: Ctx, text: string, width: number): string[] {
  const out: string[] = [];
  let cur = '';
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = cur ? `${cur} ${word}` : word;
    if (ctx.measureText(next).width <= width || !cur) cur = next;
    else {
      out.push(cur);
      cur = word;
    }
  }
  if (cur) out.push(cur);
  return out.length ? out : [''];
}

/** Font size and weight for a text line. */
function textStyle(l: Extract<SlipLine, { t: 'text' }>, L: Look): { px: number; weight: number } {
  if (l.size === 3) return { px: L.big * 2.6, weight: 800 };
  if (l.size === 2) return { px: L.big * 1.45, weight: 800 };
  if (l.tall) return { px: L.big, weight: 800 };
  if (l.small) return { px: L.small, weight: l.bold ? 800 : 600 };
  return { px: L.base, weight: l.bold ? 800 : 600 };
}

/**
 * Lay out (and, with `draw`, paint) the slip. Returns the height used.
 * One function for both, so the measured height always matches the drawing.
 */
function layout(ctx: Ctx, slip: Slip, L: Look, logos: LogoCanvases, draw: boolean): number {
  let y = 6;
  const inner = L.w - L.pad * 2;
  for (const l of slip.lines) {
    switch (l.t) {
      case 'logo': {
        const c = logos[l.src];
        if (!c) break;
        if (draw) ctx.drawImage(c, Math.round((L.w - c.width) / 2), y);
        y += c.height + 10;
        break;
      }
      case 'text': {
        const { px, weight } = textStyle(l, L);
        ctx.font = L.font(px, weight);
        const indent = l.indent ? Math.round(l.indent * px * 0.55) : 0;
        const lines = wrapPx(ctx, l.text, inner - indent);
        const lh = l.size === 3 ? Math.round(px * 1.02) : L.lh(px);
        // Big words (TOKEN 6) get a little air above them, so they never touch a dashed line.
        if (px > L.base * 1.3 && y > 12) y += Math.round(px * 0.22);
        for (const r of lines) {
          if (draw) {
            const align = l.align ?? 'left';
            ctx.textAlign = align;
            const x = align === 'center' ? L.w / 2 : align === 'right' ? L.w - L.pad : L.pad + indent;
            ctx.fillText(r, x, y + lh / 2);
          }
          y += lh;
        }
        break;
      }
      case 'row': {
        const px = l.tall ? L.big : L.base;
        const weight = l.bold || l.tall ? 800 : 600;
        ctx.font = L.font(px, weight);
        const rw = ctx.measureText(l.right).width;
        const lh = L.lh(px);
        const lines = wrapPx(ctx, l.left, inner);
        // The amount sits on the last line if there is room, else on a line of its own.
        const lastFits = ctx.measureText(lines[lines.length - 1]).width + rw + 14 <= inner;
        lines.forEach((r, k) => {
          if (draw) {
            ctx.textAlign = 'left';
            ctx.fillText(r, L.pad, y + lh / 2);
            if (k === lines.length - 1 && lastFits) {
              ctx.textAlign = 'right';
              ctx.fillText(l.right, L.w - L.pad, y + lh / 2);
            }
          }
          y += lh;
        });
        if (!lastFits && l.right) {
          if (draw) {
            ctx.textAlign = 'right';
            ctx.fillText(l.right, L.w - L.pad, y + lh / 2);
          }
          y += lh;
        }
        break;
      }
      case 'rule': {
        y += 8;
        if (draw) for (let x = L.pad; x < L.w - L.pad; x += 12) ctx.fillRect(x, y, 7, 2);
        y += 12;
        break;
      }
      case 'gap':
        y += Math.round(L.lh(L.small) * 0.8 * l.n);
        break;
    }
  }
  return y + 4;
}

export async function drawSlip(slip: Slip, paper: 58 | 80, logos: LogoCanvases = {}): Promise<HTMLCanvasElement> {
  await loadFonts();
  const L = look(paper);
  const canvas = document.createElement('canvas');
  canvas.width = L.w;
  const probe = canvas.getContext('2d')!;
  probe.textBaseline = 'middle';
  const height = Math.ceil(layout(probe, slip, L, logos, false) / 8) * 8;
  canvas.height = height; // (resets the context)
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, L.w, height);
  ctx.fillStyle = '#000';
  ctx.textBaseline = 'middle';
  layout(ctx, slip, L, logos, true);
  return canvas;
}
