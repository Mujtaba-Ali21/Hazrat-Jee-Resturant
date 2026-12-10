/**
 * Shows a slip on screen the way the printer will print it
 * (same lines, same widths – see core/slips.ts).
 */
import { useEffect, useState } from 'react';
import type { Slip, SlipLine } from '../../core/slips';
import { columnsFor, padRow, smallColumnsFor, wrapText } from '../../printing/encode';
import { slipPictureUrl } from '../../printing/printer';

/** Caption above a slip on screen, matching what's printed on it. */
export function slipCaption(slips: Slip[], i: number): string {
  const s = slips[i];
  if (s.kind === 'bill') return 'Customer copy – customer keeps this';
  if (s.kind === 'total') return 'Slip with the total';
  if (s.kind === 'test') return 'Test slip';
  const products = slips.filter((x) => x.kind === 'product');
  if (products.length === 1) return s.title; // no "Slip 1 of 1"
  return `Slip ${products.indexOf(s) + 1} of ${products.length} – ${s.title}`;
}

/**
 * The slip as the exact black-and-white dots that go to the printer (picture
 * mode), on "paper". Until that picture is ready (a few milliseconds) – or if
 * it can't be made – a text version is shown.
 */
export function SlipView({ slip, paper = 58 }: { slip: Slip; paper?: 58 | 80 }) {
  const [url, setUrl] = useState<string | null>(null);
  const key = JSON.stringify(slip.lines) + paper;
  useEffect(() => {
    let live = true;
    slipPictureUrl(slip, paper)
      .then((u) => live && setUrl(u))
      .catch(() => live && setUrl(null));
    return () => {
      live = false;
    };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  if (url) {
    return (
      <div className={`slip pic p${paper}`}>
        <img src={url} alt={slip.title} />
      </div>
    );
  }
  const cols = columnsFor(paper);
  return (
    <div className={`slip p${paper}`} style={{ ['--cols' as string]: cols, ['--scols' as string]: smallColumnsFor(paper) }}>
      {slip.lines.map((l, i) => (
        <SlipRow key={i} l={l} cols={cols} paper={paper} />
      ))}
    </div>
  );
}

function SlipRow({ l, cols, paper }: { l: SlipLine; cols: number; paper: 58 | 80 }) {
  switch (l.t) {
    case 'text': {
      const cls = ['sl', l.bold && 'b', l.align === 'center' && 'c', l.align === 'right' && 'r', l.tall && 'tall', l.size === 2 && 'x2', l.size === 3 && 'x3', l.small && 'sm']
        .filter(Boolean)
        .join(' ');
      if (l.wrap) return <>{wrapText(l.text, l.small ? smallColumnsFor(paper) : cols, l.indent ?? 0).map((w, i) => <div key={i} className={cls}>{w}</div>)}</>;
      return <div className={cls}>{l.text || ' '}</div>;
    }
    case 'row':
      return (
        <>
          {padRow(l.left, l.right, cols).map((r, i) => (
            <div key={i} className={`sl ${l.bold ? 'b' : ''} ${l.tall ? 'tall' : ''}`}>
              {r}
            </div>
          ))}
        </>
      );
    case 'rule':
      return <div className="sl dash">{'-'.repeat(cols)}</div>;
    case 'logo':
      return (
        <div className="sl-logo">
          <img src={l.src} alt="" />
        </div>
      );
    case 'gap':
      return (
        <>
          {Array.from({ length: l.n }, (_, i) => (
            <div key={i} className="sl">
              {' '}
            </div>
          ))}
        </>
      );
  }
}
