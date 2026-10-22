/**
 * Dates and the "business day".
 *
 * A business day starts at a set hour (default 4 AM), not midnight.
 * The stall sells until after midnight, and a 1 AM sale belongs to
 * the evening before: same token numbers, same "today's sales".
 */

const HOUR = 3600_000;

/** Local date as "YYYY-MM-DD". */
export function ymd(d: Date): string {
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

/** "YYYY-MM-DD" → a Date at local midnight. */
export function parseYmd(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

/** The business day a moment belongs to. */
export function businessDay(ts: number, dayStartHour: number): string {
  return ymd(new Date(ts - dayStartHour * HOUR));
}

/** Add days to a "YYYY-MM-DD". */
export function addDays(day: string, n: number): string {
  const d = parseYmd(day);
  d.setDate(d.getDate() + n);
  return ymd(d);
}

/** Every day from `from` to `to` (both included). */
export function daysBetween(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}

/** Monday of the week that contains `day`. */
export function weekStart(day: string): string {
  const d = parseYmd(day);
  const dow = (d.getDay() + 6) % 7; // Monday = 0
  return addDays(day, -dow);
}

export function monthStart(day: string): string {
  return day.slice(0, 8) + '01';
}

/** "7:42 PM" */
export function clock(ts: number): string {
  return new Date(ts).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}

/** "18-10-2026" (how dates are usually written on Pakistani receipts) */
export function dmy(day: string): string {
  const [y, m, d] = day.split('-');
  return `${d}-${m}-${y}`;
}

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** "Friday" */
export function weekdayName(day: string): string {
  return WEEKDAYS[parseYmd(day).getDay()];
}

/** "Fri" */
export function weekdayShort(day: string): string {
  return weekdayName(day).slice(0, 3);
}

/** "Fri, 9 Oct" */
export function shortDate(day: string): string {
  const d = parseYmd(day);
  return `${weekdayShort(day)}, ${d.getDate()} ${MONTHS[d.getMonth()].slice(0, 3)}`;
}

/** "9 October 2026" */
export function longDate(day: string): string {
  const d = parseYmd(day);
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

/** Hour label for charts: 14 → "2pm", 0 → "12am" */
export function hourLabel(h: number): string {
  const hh = ((h % 24) + 24) % 24;
  const suffix = hh >= 12 ? 'pm' : 'am';
  const x = hh % 12 === 0 ? 12 : hh % 12;
  return `${x}${suffix}`;
}
