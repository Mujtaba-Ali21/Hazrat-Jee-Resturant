/**
 * Slips as a web page, for the phone's / browser's own print screen
 * ("system print": AirPrint on iPhone, print services on Android, any
 * printer installed on a computer). One slip per page.
 */
import type { Slip, SlipLine } from '../core/slips';
import { columnsFor, padRow, smallColumnsFor, wrapText } from './encode';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export function slipsToHtml(slips: Slip[], paper: 58 | 80): string {
  const cols = columnsFor(paper);
  const widthMm = paper === 80 ? 72 : 48; // printable width
  const pages = slips.map((s) => `<section class="slip">${s.lines.map((l) => lineHtml(l, cols, paper)).join('')}</section>`).join('');
  return `<!doctype html><html><head><meta charset="utf-8"><title>Slips</title><style>
  @page { size: ${paper}mm auto; margin: 3mm ${(paper - widthMm) / 2}mm; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; background: #fff; color: #000; }
  body { font-family: "Courier New", Courier, monospace; }
  .slip { width: ${widthMm}mm; page-break-after: always; break-after: page; padding: 0 0 6mm; }
  .slip:last-child { page-break-after: auto; break-after: auto; }
  .l { white-space: pre; overflow: hidden; font-size: ${(widthMm / cols / 0.6).toFixed(2)}mm; line-height: 1.35; }
  .b { font-weight: 700; }
  .c { text-align: center; } .r { text-align: right; }
  .tall { transform: scaleY(1.8); transform-origin: top; margin-bottom: 0.8em; }
  .x2 { font-size: ${((widthMm / cols / 0.6) * 2).toFixed(2)}mm; }
  .x3 { font-size: ${((widthMm / cols / 0.6) * 3).toFixed(2)}mm; line-height: 1.1; }
  .sm { font-size: ${(widthMm / smallColumnsFor(paper) / 0.6).toFixed(2)}mm; }
  .logo { text-align: center; padding: 1mm 0 2mm; } .logo img { width: ${paper === 80 ? 48 : 36}mm; image-rendering: pixelated; }
</style></head><body>${pages}</body></html>`;
}

function lineHtml(l: SlipLine, cols: number, paper: 58 | 80): string {
  void paper;
  switch (l.t) {
    case 'text': {
      const cls = ['l', l.bold && 'b', l.align === 'center' && 'c', l.align === 'right' && 'r', l.tall && 'tall', l.size === 2 && 'x2', l.size === 3 && 'x3', l.small && 'sm']
        .filter(Boolean)
        .join(' ');
      if (l.wrap) return wrapText(l.text, l.small ? smallColumnsFor(paper) : cols, l.indent ?? 0).map((w) => `<div class="${cls}">${esc(w)}</div>`).join('');
      return `<div class="${cls}">${esc(l.text) || '&nbsp;'}</div>`;
    }
    case 'row':
      return padRow(l.left, l.right, cols).map((r) => `<div class="l${l.bold ? ' b' : ''}${l.tall ? ' tall' : ''}">${esc(r)}</div>`).join('');
    case 'rule':
      return `<div class="l">${'-'.repeat(cols)}</div>`;
    case 'gap':
      return '<div class="l">&nbsp;</div>'.repeat(l.n);
    case 'logo':
      return `<div class="logo"><img src="${esc(l.src)}" alt=""></div>`;
  }
}
