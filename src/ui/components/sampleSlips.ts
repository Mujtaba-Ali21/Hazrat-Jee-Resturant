/** A made-up order from the real menu, for "Sample slips" in Settings. */
import { useMemo } from 'react';
import { cartTotal, defaultChoices, makeLine } from '../../core/cart';
import { buildSlips, groupLines, issueTokens, type Slip } from '../../core/slips';
import type { Order } from '../../core/types';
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
