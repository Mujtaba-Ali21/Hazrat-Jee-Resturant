/**
 * Sales (owner only): how much was sold, when, how it was paid, and the best sellers.
 * Everything is worked out on the phone from the saved orders – no internet needed.
 */
import { useEffect, useMemo, useState } from 'react';
import { lakh, num, rs } from '../../core/money';
import { percents, summarise, totalUntil } from '../../core/reports';
import { addDays, businessDay, daysBetween, hourLabel, longDate, monthStart, parseYmd, shortDate, weekStart, weekdayShort } from '../../core/time';
import type { Order, PayMethod } from '../../core/types';
import { ordersBetween } from '../../data/repo';
import { useApp } from '../../state/app';
import { Ur } from '../components/bits';
import { FoodImage } from '../components/Food';
import { Icon } from '../components/Icon';
import { PAY_LABEL } from './Order';

type Period = 'today' | 'yesterday' | 'week' | 'month' | 'range';

export function SalesScreen() {
  const shop = useApp((s) => s.shop)!;
  const items = useApp((s) => s.items);
  const counters = useApp((s) => s.counters);
  const lockNow = useApp((s) => s.lockNow);
  const touch = useApp((s) => s.touchOwner);
  const today = businessDay(Date.now(), shop.dayStartHour);
  const [period, setPeriod] = useState<Period>('today');
  const [range, setRange] = useState({ from: addDays(today, -6), to: today });
  const [orders, setOrders] = useState<Order[]>([]);

  // The period shown, and the one it's compared with.
  const { from, to, cmpFrom, cmpTo, cmpLabel } = useMemo(() => {
    switch (period) {
      case 'today':
        return { from: today, to: today, cmpFrom: addDays(today, -7), cmpTo: addDays(today, -7), cmpLabel: `last ${weekdayShort(addDays(today, -7))} at this time` };
      case 'yesterday': {
        const y = addDays(today, -1);
        return { from: y, to: y, cmpFrom: addDays(y, -7), cmpTo: addDays(y, -7), cmpLabel: `${weekdayShort(y)} the week before` };
      }
      case 'week': {
        const f = weekStart(today);
        const n = daysBetween(f, today).length;
        return { from: f, to: today, cmpFrom: addDays(f, -7), cmpTo: addDays(f, n - 8), cmpLabel: 'the same days last week' };
      }
      case 'month': {
        const f = monthStart(today);
        const n = daysBetween(f, today).length;
        const pf = monthStart(addDays(f, -1));
        const end = addDays(pf, n - 1);
        const lastOfPrev = addDays(f, -1); // a short month (February) ends earlier
        return { from: f, to: today, cmpFrom: pf, cmpTo: end < lastOfPrev ? end : lastOfPrev, cmpLabel: 'the same days last month' };
      }
      default: {
        const n = daysBetween(range.from, range.to).length;
        return { from: range.from, to: range.to, cmpFrom: addDays(range.from, -n), cmpTo: addDays(range.from, -1), cmpLabel: `the ${n} days before` };
      }
    }
  }, [period, today, range]);

  useEffect(() => {
    let alive = true;
    ordersBetween(cmpFrom < from ? cmpFrom : from, to).then((o) => alive && setOrders(o));
    touch();
    return () => {
      alive = false;
    };
  }, [from, to, cmpFrom, touch]);

  const s = useMemo(() => summarise(orders, from, to), [orders, from, to]);
  const cmp = useMemo(() => {
    if (period === 'today') {
      // Compare today so far with the same weekday last week up to the same time.
      const ago = Date.now() - 7 * 86400_000;
      return totalUntil(orders, cmpFrom, ago);
    }
    return summarise(orders, cmpFrom, cmpTo).total;
  }, [orders, period, cmpFrom, cmpTo]);
  const delta = cmp > 0 ? Math.round(((s.total - cmp) / cmp) * 100) : null;
  const single = from === to;

  const payKeys = (Object.keys(s.byPay) as PayMethod[]).filter((k) => s.byPay[k] > 0);
  const payPc = percents(payKeys.map((k) => s.byPay[k]));
  const maxBest = s.best[0]?.qty ?? 1;

  return (
    <div className="screen list-screen">
      <header className="ptitle">
        <div className="l">
          <b>Sales</b>
          <Ur>سیل</Ur>
        </div>
        {shop.pin && (
          <button className="lockbtn" onClick={lockNow}>
            <Icon name="lock-simple-open" size={15} fill /> Lock
          </button>
        )}
      </header>

      <div className="scroll">
        <div className="chips inline">
          {(
            [
              ['today', 'Today', 'آج'],
              ['yesterday', 'Yesterday', 'کل'],
              ['week', 'This week', 'ہفتہ'],
              ['month', 'This month', 'مہینہ'],
              ['range', 'Dates', 'تاریخ'],
            ] as [Period, string, string][]
          ).map(([p, en, ur]) => (
            <button key={p} className={`chip sm ${period === p ? 'on' : ''}`} onClick={() => setPeriod(p)}>
              {en} <Ur>{ur}</Ur>
            </button>
          ))}
        </div>

        {period === 'range' && (
          <div className="range">
            <label>
              From
              <input type="date" value={range.from} max={range.to} onChange={(e) => e.target.value && setRange({ ...range, from: e.target.value })} />
            </label>
            <label>
              To
              <input type="date" value={range.to} min={range.from} max={today} onChange={(e) => e.target.value && setRange({ ...range, to: e.target.value })} />
            </label>
          </div>
        )}

        <div className="heroNum">
          <div className="k">
            {single ? longDate(from) : `${shortDate(from)} – ${shortDate(to)}`}
          </div>
          <div className="v">
            <small>Rs</small>
            {num(s.total)}
          </div>
          <div className="d">
            {lakh(s.total) && <span className="lakh">{lakh(s.total)}</span>}
            {delta !== null ? (
              <>
                <span className={`delta ${delta < 0 ? 'down' : ''}`}>
                  <Icon name={delta < 0 ? 'trend-down' : 'trend-up'} size={14} />
                  {delta > 0 ? '+' : ''}
                  {delta}%
                </span>
                <span>vs {cmpLabel}</span>
              </>
            ) : (
              <span>Nothing to compare with yet</span>
            )}
          </div>
        </div>

        <div className="tiles three">
          <div className="tile">
            <div className="k">Orders</div>
            <div className="v">{s.orders}</div>
          </div>
          <div className="tile">
            <div className="k">Average</div>
            <div className="v">{rs(s.average)}</div>
          </div>
          <div className="tile">
            <div className="k">Items sold</div>
            <div className="v">{s.items}</div>
          </div>
        </div>

        <div className="panel">
          <div className="ph">
            <b>{single ? 'Sales by hour' : 'Sales by day'}</b>
            <Ur>{single ? 'گھنٹے کے حساب سے' : 'دن کے حساب سے'}</Ur>
          </div>
          {single ? <HourChart byHour={s.byHour} dayStartHour={shop.dayStartHour} /> : <DayChart days={s.byDay} />}
        </div>

        {payKeys.length > 0 && (
          <div className="panel">
            <div className="ph">
              <b>How customers paid</b>
              <Ur>ادائیگی</Ur>
            </div>
            <div className="paybar">
              {payKeys.map((k, i) => (
                <i key={k} className={`pay-${k}`} style={{ width: `${payPc[i]}%` }} />
              ))}
            </div>
            <div className="legend">
              {payKeys.map((k, i) => (
                <div className="lg" key={k}>
                  <span className={`swatch pay-${k}`} />
                  <span className="nm">
                    {PAY_LABEL[k].en} <Ur>{PAY_LABEL[k].ur}</Ur>
                  </span>
                  <span className="a">{rs(s.byPay[k])}</span>
                  <span className="pc">{payPc[i]}%</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {s.best.length > 0 && (
          <div className="panel">
            <div className="ph">
              <b>Best sellers</b>
              <Ur>سب سے زیادہ بکنے والے</Ur>
            </div>
            <div className="best">
              {s.best.slice(0, 8).map((b, i) => {
                const it = items.find((x) => x.id === b.itemId);
                return (
                  <div className="bs" key={b.itemId}>
                    <span className="rk">{i + 1}</span>
                    <div className="well">{it ? <FoodImage item={it} /> : <div className="letter">{b.nameEn[0]}</div>}</div>
                    <div className="mid">
                      <div className="nm">
                        <span>{b.nameEn}</span>
                        <span>{b.qty} sold</span>
                      </div>
                      <div className="bar">
                        <i style={{ width: `${(b.qty / maxBest) * 100}%` }} />
                      </div>
                      <div className="sub">{rs(b.total)}</div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {Object.keys(s.byCounter).length > 0 && (
          <div className="panel">
            <div className="ph">
              <b>Slips per stall</b>
              <Ur>ہر اسٹال کے ٹوکن</Ur>
            </div>
            <div className="legend">
              {counters
                .filter((c) => s.byCounter[c.id])
                .map((c) => (
                  <div className="lg" key={c.id}>
                    <Icon name="storefront" size={16} />
                    <span className="nm">{c.name}</span>
                    <span className="a">{s.byCounter[c.id]} slips</span>
                  </div>
                ))}
            </div>
          </div>
        )}

        {s.cancelled > 0 && (
          <p className="hint center">
            {s.cancelled} cancelled order{s.cancelled > 1 ? 's' : ''} not counted.
          </p>
        )}
      </div>
    </div>
  );
}

/** Bars for each hour the shop was selling (business day order: 4 AM … 3 AM). */
function HourChart({ byHour, dayStartHour }: { byHour: number[]; dayStartHour: number }) {
  const hours = Array.from({ length: 24 }, (_, i) => (dayStartHour + i) % 24);
  const withSales = hours.map((h, i) => ({ h, i, v: byHour[h] })).filter((x) => x.v > 0);
  if (!withSales.length) return <div className="chart-empty">No sales yet</div>;
  // Show from the first to the last hour with sales (at least 8 bars).
  let a = withSales[0].i;
  let b = withSales[withSales.length - 1].i;
  while (b - a < 7) {
    if (a > 0) a--;
    if (b - a < 7 && b < 23) b++;
    if (a === 0 && b === 23) break;
  }
  const bars = hours.slice(a, b + 1).map((h) => ({ label: hourLabel(h), v: byHour[h] }));
  return <Bars bars={bars} />;
}

function DayChart({ days }: { days: { day: string; total: number }[] }) {
  const long = days.length > 10;
  const bars = days.map((d) => ({ label: long ? String(parseYmd(d.day).getDate()) : weekdayShort(d.day), v: d.total }));
  return <Bars bars={bars} />;
}

/** A simple bar chart: the best bar is highlighted, its amount printed above it. */
function Bars({ bars }: { bars: { label: string; v: number }[] }) {
  const max = Math.max(1, ...bars.map((b) => b.v));
  const best = bars.reduce((bi, b, i) => (b.v > bars[bi].v ? i : bi), 0);
  const every = bars.length > 16 ? Math.ceil(bars.length / 8) : 1;
  return (
    <div className="bars" style={{ ['--n' as string]: bars.length }}>
      {bars.map((b, i) => (
        <div className={`barcol ${i === best && b.v > 0 ? 'hi' : ''}`} key={i}>
          <div className="barv">{i === best && b.v > 0 ? (b.v >= 10000 ? `${Math.round(b.v / 1000)}k` : num(b.v)) : ''}</div>
          <div className="bartrack">
            <i style={{ height: `${(b.v / max) * 100}%` }} />
          </div>
          <div className="barl">{i % every === 0 ? b.label : ''}</div>
        </div>
      ))}
    </div>
  );
}
