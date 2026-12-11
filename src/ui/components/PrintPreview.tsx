/**
 * Live print preview (Settings → Printer): the sample order's slips exactly as the bytes we
 * send would print them – space above, the slip, space below, the cut – redrawn whenever a
 * printer setting changes. See printing/emulate.ts for how close it is.
 */
import { useEffect, useMemo, useState } from 'react';
import { cartTotal, defaultChoices, makeLine } from '../../core/cart';
import { buildSlips, groupLines, issueTokens, type Slip } from '../../core/slips';
import type { Order, PrinterConfig } from '../../core/types';
import { dotsFor } from '../../printing/encode';
import { emulate } from '../../printing/emulate';
import { slipBytes } from '../../printing/printer';
import { useApp } from '../../state/app';

/** A made-up order from the real menu (two kitchen items + a cold drink), as slips. */
export function useSampleSlips(enabled = true): Slip[] {
  const shop = useApp((s) => s.shop);
  const items = useApp((s) => s.items);
  const counters = useApp((s) => s.counters);
  const groups = useApp((s) => s.optionGroups);
  return useMemo(() => {
    if (!enabled || !shop) return [];
    const food = items.filter((i) => !i.fridge && i.available);
    const fridge = items.find((i) => i.fridge);
    const pick = [food[0], food.find((f) => f.counterId !== food[0]?.counterId) ?? food[1], fridge].filter((x): x is NonNullable<typeof x> => !!x);
    const lines = pick.map((item, k) => makeLine({ item, sizeId: item.sizes[Math.min(1, item.sizes.length - 1)].id, choiceIds: defaultChoices(item, groups), qty: k === 0 ? 2 : 1 }, groups));
    if (!lines.length) return [];
    const total = cartTotal(lines);
    const { groups: g } = groupLines(lines, counters, shop.fridgeSlips, shop.slipMode);
    const { tokens } = issueTokens(g, counters, {}, 1);
    const given = Math.ceil((total + 1) / 500) * 500;
    const order: Order = {
      id: 'sample', updatedAt: 0, day: '2026-01-01', createdAt: Date.now(), number: 1, lines, total,
      type: 'eat' as const,
      ...(shop.staff?.length ? { staff: shop.staff[0] } : {}),
      pay: 'cash', given, change: given - total, tokens, status: 'done', deviceId: '',
    };
    return buildSlips(order, { ...useApp.getState().slipCtx(), shop, counters });
  }, [enabled, items, counters, groups, shop]);
}

/** The gap a printer with a cutter always leaves above each slip (head to cutter), measured on the Speed-X. */
const HEAD_GAP_MM = 15;

export function PrintPreview({ cfg, slips }: { cfg: PrinterConfig; slips: Slip[] }) {
  const [pics, setPics] = useState<{ url: string; h: number; cut: number }[]>([]);
  const key = JSON.stringify([cfg.mode, cfg.paper, cfg.topMm, cfg.topLines, cfg.bottomMm, cfg.cut, cfg.feedLines, cfg.logo]);
  useEffect(() => {
    let live = true;
    void (async () => {
      const out: { url: string; h: number; cut: number }[] = [];
      const gap = cfg.cut === 'cutter' ? HEAD_GAP_MM * 8 : 0;
      for (const s of slips) {
        const strip = emulate(await slipBytes(s, cfg), dotsFor(cfg.paper), gap);
        out.push({ url: strip.canvas.toDataURL('image/png'), h: strip.canvas.height, cut: strip.cuts[0] ?? strip.canvas.height });
      }
      if (live) setPics(out);
    })();
    return () => {
      live = false;
    };
  }, [key, slips]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!slips.length) return null;
  const w = dotsFor(cfg.paper);
  const gapPct = cfg.cut === 'cutter' ? (HEAD_GAP_MM * 8) : 0;
  return (
    <div className={`pp pp-${cfg.paper}`}>
      {pics.map((p, i) => (
        <div className="pp-slip" key={i} style={{ aspectRatio: `${w} / ${p.cut}` }}>
          <img src={p.url} alt="" style={{ height: `${(p.h / p.cut) * 100}%` }} />
          {gapPct > 0 && <div className="pp-gap" style={{ height: `${(gapPct / p.cut) * 100}%` }}><span>printer's own gap</span></div>}
          <div className="pp-cut"><span>{cfg.cut === 'cutter' ? 'cut' : 'tear here'}</span></div>
        </div>
      ))}
    </div>
  );
}
