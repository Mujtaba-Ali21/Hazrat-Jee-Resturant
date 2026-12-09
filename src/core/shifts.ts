/**
 * Day menu / evening menu.
 *
 * Some items are only sold in the day (biryani, pulao, halwa puri…) and some only
 * in the evening; everything else is on both. With "switch by the clock" on, the
 * order screen shows the day menu from `dayFrom` to `dayTo` and the evening menu
 * the rest of the time. The cashier can switch by hand (unless the owner locked
 * it); a hand switch lasts until the clock's next change-over.
 */
import type { Item, Shift, ShiftSettings } from './types';

export const DEFAULT_SHIFTS: ShiftSettings = { on: false, auto: true, dayFrom: 8, dayTo: 16, lock: false, dayName: 'Day menu', dayNameUr: 'دن کا مینو' };

/** Which menu the clock says it is. */
export function shiftByClock(s: ShiftSettings, at: number): Shift {
  const h = new Date(at).getHours() + new Date(at).getMinutes() / 60;
  const { dayFrom, dayTo } = s;
  const inDay = dayFrom <= dayTo ? h >= dayFrom && h < dayTo : h >= dayFrom || h < dayTo;
  return inDay ? 'day' : 'night';
}

/** The next time the clock changes the menu (ms), or Infinity when the clock isn't used. */
export function nextChange(s: ShiftSettings, at: number): number {
  if (!s.auto) return Infinity;
  const d = new Date(at);
  const cands: number[] = [];
  for (const h of [s.dayFrom, s.dayTo]) {
    for (const add of [0, 1]) {
      const c = new Date(d.getFullYear(), d.getMonth(), d.getDate() + add, Math.floor(h), Math.round((h % 1) * 60));
      if (c.getTime() > at) cands.push(c.getTime());
    }
  }
  return Math.min(...cands);
}

/**
 * The menu showing now.
 *   manual – a hand switch: { shift, until } (until = the clock's next change-over)
 */
export function currentShift(s: ShiftSettings | undefined, at: number, manual?: { shift: Shift; until: number } | null): Shift | null {
  if (!s?.on) return null;
  if (manual && (manual.until > at || !s.auto)) return manual.shift;
  return s.auto ? shiftByClock(s, at) : 'night';
}

/**
 * Is this item on the menu that's showing?
 *   Day menu:     items marked 'day' or 'both' (biryani, pulao, cold drinks…)
 *   Evening menu: everything except day-only items
 */
export function onShift(item: Pick<Item, 'shift'>, shift: Shift | null): boolean {
  if (!shift) return true;
  if (shift === 'day') return item.shift === 'day' || item.shift === 'both';
  return item.shift !== 'day';
}

/** "8 AM – 4 PM" */
export function hoursText(from: number, to: number): string {
  const f = (h: number) => {
    const hh = Math.floor(h);
    const mm = Math.round((h % 1) * 60);
    return `${((hh + 11) % 12) + 1}${mm ? `:${String(mm).padStart(2, '0')}` : ''} ${hh < 12 || hh === 24 ? 'AM' : 'PM'}`;
  };
  return `${f(from)} – ${f(to)}`;
}
