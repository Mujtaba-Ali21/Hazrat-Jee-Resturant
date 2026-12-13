/**
 * Turns a slip (see core/slips.ts) into the bytes a receipt printer understands.
 *
 * Almost every cheap receipt printer (58 mm and 80 mm, Bluetooth / USB / WiFi)
 * speaks "ESC/POS", the command language made popular by Epson. We write it
 * ourselves (escpos.ts) with only the commands every such printer knows.
 *
 * Two ways to print, chosen in Settings → Printer:
 *   text    – letters are sent as text and the printer draws them with its own
 *             font. Very little data, so it is the fastest, especially on
 *             Bluetooth. Logo and lines are small pictures.
 *   picture – the whole slip is drawn here (raster.ts) with the app's font
 *             and sent as dots. Looks exactly like the preview; more data.
 */
import type { Slip, SlipLine } from '../core/slips';
import type { PrinterConfig } from '../core/types';
import { EscPos, canvasBits, writePicture } from './escpos';

/** Characters per line in the normal font (font A, 12 dots wide). */
export function columnsFor(paper: 58 | 80): number {
  return paper === 80 ? 48 : 32;
}

/**
 * Characters per line we allow in the small font (font B). Printers differ
 * (9 or 10 dots wide), so we stay below the smallest real width.
 */
export function smallColumnsFor(paper: 58 | 80): number {
  return paper === 80 ? 56 : 38;
}

/** Print-head width in dots (203 dpi): 72 mm on 80 mm paper, 48 mm on 58 mm. */
export function dotsFor(paper: 58 | 80): number {
  return paper === 80 ? 576 : 384;
}

/**
 * Most printers only know plain English letters, numbers and symbols.
 * Swap fancy characters for plain ones; anything else becomes "?".
 */
export function toPrintable(text: string): string {
  return text
    .replace(/[‘’‛]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—−]/g, '-')
    .replace(/[·•]/g, '|')
    .replace(/×/g, 'x')
    .replace(/…/g, '...')
    .replace(/ /g, ' ')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '') // é → e
    .replace(/[^\x20-\x7E]/g, '?');
}

/** "Left text ........ right" padded to exactly `cols` characters (wrapping the left part if needed). */
export function padRow(left: string, right: string, cols: number): string[] {
  const room = cols - right.length - 1;
  if (left.length <= room) return [left + ' '.repeat(cols - left.length - right.length) + right];
  // Too long: wrap the left text at spaces, put the amount on the last line.
  const words = left.split(' ');
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    if ((cur + ' ' + w).trim().length > cols) {
      lines.push(cur.trim());
      cur = w;
    } else cur = (cur + ' ' + w).trim();
  }
  if (cur.length <= room) lines.push(cur + ' '.repeat(cols - cur.length - right.length) + right);
  else lines.push(cur, ' '.repeat(cols - right.length) + right);
  return lines;
}

/** Break text into lines of at most `cols` characters (at spaces), each starting with `indent` spaces. */
export function wrapText(text: string, cols: number, indent = 0): string[] {
  const pad = ' '.repeat(indent);
  const room = Math.max(8, cols - indent);
  const out: string[] = [];
  let cur = '';
  for (const w of text.split(/\s+/).filter(Boolean)) {
    if (!cur) cur = w;
    else if ((cur + ' ' + w).length <= room) cur += ' ' + w;
    else {
      out.push(cur);
      cur = w;
    }
    while (cur.length > room) {
      out.push(cur.slice(0, room));
      cur = cur.slice(room);
    }
  }
  if (cur) out.push(cur);
  return out.map((l) => pad + l);
}

/** Logo pictures, ready to print: black-and-white canvases keyed by their src (see printer.ts). */
export type LogoCanvases = Record<string, HTMLCanvasElement>;

export type SlipPrintConfig = Pick<PrinterConfig, 'paper' | 'feedLines'> & Partial<Pick<PrinterConfig, 'cut' | 'topLines' | 'topMm' | 'bottomMm' | 'bottomMmPic' | 'mode'>>;

/** Space above the first line, in mm (the old setting was in lines of about 4 mm). */
export function topMmOf(cfg: SlipPrintConfig): number {
  return Math.max(0, cfg.topMm ?? (cfg.topLines ?? 0) * 4);
}

/**
 * Space under the last line before the cut, in mm (printers with a cutter). Each mode has its
 * own number: the Speed-X needs far more after a picture slip (30) than after text (8).
 */
export function bottomMmOf(cfg: SlipPrintConfig): number {
  if (cfg.mode === 'image') return Math.min(MAX_BOTTOM_MM, Math.max(MIN_BOTTOM_MM, cfg.bottomMmPic ?? 30));
  return Math.min(MAX_BOTTOM_MM, Math.max(MIN_BOTTOM_MM, cfg.bottomMm ?? 8));
}
export const MAX_BOTTOM_MM = 40;
/** Below this the Speed-X cut through the last line. */
export const MIN_BOTTOM_MM = 4;

/** Blank lines at the very start or end of a slip only waste paper (the settings decide that space). */
function trimGaps(lines: SlipLine[]): SlipLine[] {
  let a = 0;
  let b = lines.length;
  while (a < b && lines[a].t === 'gap') a++;
  while (b > a && lines[b - 1].t === 'gap') b--;
  return lines.slice(a, b);
}

/** The bytes for one slip in text mode, ending with paper feed and a cut. */
export function encodeSlip(slip: Slip, cfg: SlipPrintConfig, logos: LogoCanvases = {}): Uint8Array {
  const cols = columnsFor(cfg.paper);
  const p = new EscPos().init().mode();
  const top = topMmOf(cfg);
  if (top) p.feedDots(top * 8);

  const lines = trimGaps(slip.lines);
  lines.forEach((line, i) => {
    if (line.t === 'logo') {
      const c = logos[line.src];
      if (c) {
        // Centred inside a full-width picture (no ESC a – see EscPos.mode).
        const { bits, widthBytes, height } = canvasBits(c, 128);
        const full = dotsFor(cfg.paper) / 8;
        const off = Math.max(0, Math.floor((full - widthBytes) / 2));
        const wide = new Uint8Array(full * height);
        for (let y = 0; y < height; y++) wide.set(bits.subarray(y * widthBytes, y * widthBytes + Math.min(widthBytes, full)), y * full + off);
        writePicture(p, wide, full, height, 240, i === 0);
      }
      return;
    }
    writeLine(p, line, cols);
  });

  finish(p, cfg);
  return p.encode();
}

/** Text placed in a line of `room` characters: left, centred or right (with spaces). */
export function placeText(text: string, room: number, align: 'left' | 'center' | 'right' = 'left'): string {
  if (align === 'left' || text.length >= room) return text;
  const pad = room - text.length;
  return ' '.repeat(align === 'center' ? Math.floor(pad / 2) : pad) + text;
}

function writeLine(p: EscPos, l: SlipLine, cols: number) {
  switch (l.t) {
    case 'text': {
      const text = toPrintable(l.text);
      // Big text: double (or more) width AND height, never "tall and thin" – that looks squashed.
      const n = l.size && l.size > 1 ? Math.min(4, l.size) : l.tall ? 2 : 1;
      const small = !!l.small && n === 1;
      // Font B is 9 dots wide: 64 characters on 80 mm, 42 on 58 mm (Speed-X self-test: 64).
      const room = small ? (cols === 48 ? 64 : 42) : Math.floor(cols / n);
      p.mode({ bold: l.bold, wide: n === 2, tall: n === 2, small });
      if (n > 2) p.size(n, n);
      const rows = l.wrap || text.length > room ? wrapText(text, room, n > 1 ? 0 : (l.indent ?? 0)) : [text];
      for (const r of rows) p.line(placeText(r, room, l.align));
      if (n > 2) p.size(1, 1);
      p.mode();
      break;
    }
    case 'row': {
      const left = toPrintable(l.left);
      const right = toPrintable(l.right);
      const half = Math.floor(cols / 2);
      if (l.tall && left.length + right.length + 1 <= half) {
        // The total: both sides double size – easy to read across the counter.
        p.mode({ bold: l.bold, wide: true, tall: true });
        for (const s of padRow(left, right, half)) p.line(s);
      } else {
        p.mode({ bold: l.bold });
        for (const s of padRow(left, right, cols)) p.line(s);
      }
      p.mode();
      break;
    }
    case 'rule':
      p.mode().line('-'.repeat(cols));
      break;
    case 'gap':
      p.feedLines(Math.max(1, Math.round(l.n)));
      break;
    case 'logo':
      break;
  }
}

/**
 * End of a slip. Printers with a cutter: feed exactly up to the cutter and cut
 * (the printer knows the distance, so the last line is never cut through).
 * Tear-off printers: feed the chosen number of lines past the tear bar.
 */
function finish(p: EscPos, cfg: SlipPrintConfig, extraDots = 0) {
  if (cfg.cut === 'tear') {
    p.feedLines(cfg.feedLines > 0 ? cfg.feedLines : 3);
  } else {
    // The Speed-X does not feed up to its cutter by itself (the cut went through the last
    // line), so we feed the chosen space (default 10 mm, about the head-to-cutter distance) first.
    p.feedDots(bottomMmOf(cfg) * 8 + extraDots).feedAndCut();
  }
}

/**
 * Picture mode: the slip arrives as a canvas (drawn by raster.ts) and is
 * sent as black-and-white dots; blank stretches are fed, not sent.
 */
export function encodeCanvas(canvas: HTMLCanvasElement, cfg: SlipPrintConfig): Uint8Array {
  return encodeBits(canvasBits(canvas, 150), cfg);
}

/** Picture mode from dots already made (see printer.ts: drawn once, used for screen and paper). */
export function encodeBits({ bits, widthBytes, height }: { bits: Uint8Array; widthBytes: number; height: number }, cfgIn: SlipPrintConfig): Uint8Array {
  const cfg: SlipPrintConfig = { ...cfgIn, mode: 'image' };
  const p = new EscPos().init();
  const top = topMmOf(cfg);
  if (top) p.feedDots(top * 8);
  writePicture(p, bits, widthBytes, height, 240, true);
  // A picture stops right under its last dots, while text mode's last line feed already moves
  // the paper on. On the Speed-X a picture slip ended right at the cut with the same setting that
  // left ≈ 9 mm under text – so pictures get 10 mm more, and "Space below" looks the same in both modes.
  finish(p, cfg, 80);
  return p.encode();
}
