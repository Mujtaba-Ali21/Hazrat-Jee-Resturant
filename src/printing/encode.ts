/**
 * Turns a slip (see core/slips.ts) into the bytes a receipt printer understands.
 *
 * Almost every cheap receipt printer (58 mm and 80 mm, Bluetooth / USB / WiFi)
 * speaks "ESC/POS", the command language made popular by Epson. We use the
 * open-source receipt-printer-encoder library to write it.
 *
 * Two ways to print, chosen in Settings → Printer:
 *   text  – letters are sent as text and the printer draws them with its own
 *           font. Fast and sharp. (default)
 *   image – the slip is drawn as a picture here and sent as dots
 *           (see raster.ts). Slower, but works on printers that print
 *           strange characters, and could print Urdu.
 */
import ReceiptPrinterEncoder from '@point-of-sale/receipt-printer-encoder';
import type { Slip, SlipLine } from '../core/slips';
import type { PrinterConfig } from '../core/types';

/** Characters per line in the normal font. */
export function columnsFor(paper: 58 | 80): number {
  return paper === 80 ? 48 : 32;
}

/** Characters per line in the small font ("font B"). */
export function smallColumnsFor(paper: 58 | 80): number {
  return paper === 80 ? 64 : 42;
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
    .replace(/ /g, ' ')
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

function newEncoder(cfg: Pick<PrinterConfig, 'paper'>) {
  return new ReceiptPrinterEncoder({
    language: 'esc-pos',
    columns: columnsFor(cfg.paper),
    newline: '\n',
    feedBeforeCut: 0, // we add our own feed (cfg.feedLines)
    createCanvas: null,
  });
}

/** The bytes for one slip, ending with paper feed and a cut command. */
export function encodeSlip(slip: Slip, cfg: Pick<PrinterConfig, 'paper' | 'feedLines'>, logos: LogoCanvases = {}): Uint8Array {
  const cols = columnsFor(cfg.paper);
  const e = newEncoder(cfg).initialize();

  for (const line of slip.lines) {
    if (line.t === 'logo') {
      const c = logos[line.src];
      if (c) {
        e.align('center');
        e.image(c, c.width, c.height, 'threshold', 128);
        e.align('left');
      }
      continue;
    }
    writeLine(e, line, cols, cfg.paper);
  }

  finish(e, cfg.feedLines);
  return e.encode();
}

function writeLine(e: ReceiptPrinterEncoder, l: SlipLine, cols: number, paper: 58 | 80) {
  switch (l.t) {
    case 'text': {
      const text = toPrintable(l.text);
      e.align(l.align ?? 'left');
      if (l.small) e.size('small');
      if (l.size && l.size > 1) e.size(l.size, l.size);
      else if (l.tall) e.size(1, 2);
      if (l.bold) e.bold(true);
      if (l.wrap) for (const w of wrapText(text, l.small ? smallColumnsFor(paper) : cols, l.indent ?? 0)) e.line(w);
      else e.line(text);
      if (l.bold) e.bold(false);
      if ((l.size && l.size > 1) || l.tall) e.size(1, 1);
      if (l.small) e.size('normal');
      e.align('left');
      break;
    }
    case 'row': {
      if (l.bold) e.bold(true);
      if (l.tall) e.size(1, 2);
      for (const s of padRow(toPrintable(l.left), toPrintable(l.right), cols)) e.line(s);
      if (l.tall) e.size(1, 1);
      if (l.bold) e.bold(false);
      break;
    }
    case 'rule':
      e.line('-'.repeat(cols));
      break;
    case 'gap':
      e.newline(l.n);
      break;
    case 'logo':
      break;
  }
}

/**
 * Feed the paper so the last line clears the tear bar / cutter, then cut.
 * Printers without a cutter simply ignore the cut command.
 */
function finish(e: ReceiptPrinterEncoder, feedLines: number) {
  e.newline(Math.max(0, feedLines));
  e.cut('partial');
}

/**
 * Picture mode: the slip arrives as a canvas (drawn by raster.ts) and is
 * sent as black-and-white dots, in strips so small printers don't choke.
 */
export function encodeCanvas(canvas: HTMLCanvasElement, cfg: Pick<PrinterConfig, 'paper' | 'feedLines'>): Uint8Array {
  const e = newEncoder(cfg).initialize();
  const width = canvas.width;
  const band = 240; // 240 dots tall per strip (multiple of 8 and 24)
  for (let y = 0; y < canvas.height; y += band) {
    const h = Math.min(band, canvas.height - y);
    const part = document.createElement('canvas');
    part.width = width;
    part.height = Math.ceil(h / 8) * 8;
    const ctx = part.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, part.width, part.height);
    ctx.drawImage(canvas, 0, y, width, h, 0, 0, width, h);
    e.image(part, width, part.height, 'threshold', 160);
  }
  finish(e, cfg.feedLines);
  return e.encode();
}
