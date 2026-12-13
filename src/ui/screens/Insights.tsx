/**
 * Sales (owner) – made to be read at a glance:
 *   1. How much was sold (and how that compares with yesterday by this time)
 *   2. What you kept after food cost · cash that should be in the drawer · udhar · rush hour
 *   3. How customers paid · when it sold · best sellers · every order with its time · tips
 * "More detail" adds the profit statement after all costs, day by day, menu sections,
 * cashiers, udhar totals, stock count differences and expenses.
 * Everything is worked out on this device – no internet needed.
 */
import { useEffect, useMemo, useState } from 'react';
import { buildReport, type ItemRow, type Kpis } from '../../core/insights';
import { qtyText } from '../../core/inventory';
import { addDays, businessDay, monthStart, weekStart } from '../../core/time';
import type { Expense, Order } from '../../core/types';
import { between, ordersBetween } from '../../data/repo';
import { openStore } from '../../data/store';
import { useApp } from '../../state/app';
import { L, rs, Switch, useT } from '../components/bits';
import { udharInPeriod } from '../../core/khata';
import { FoodImage } from '../components/Food';
import { Icon } from '../components/Icon';
import { PAY_LABEL } from './Order';

type Period = 'today' | 'yesterday' | 'week' | 'month' | 'lastmonth' | '30d' | 'range';

const PERIODS: [Period, string, string][] = [
  ['today', 'Today', 'آج'],
  ['yesterday', 'Yesterday', 'کل'],
  ['week', 'This week', 'یہ ہفتہ'],
  ['month', 'This month', 'یہ مہینہ'],
  ['lastmonth', 'Last month', 'پچھلا مہینہ'],
  ['30d', '30 days', '30 دن'],
  ['range', 'Dates', 'تاریخیں'],
];

const LABEL: Record<ItemRow['label'], [string, string, string]> = {
  star: ['Star', 'اسٹار', 'Sells a lot and makes good profit – keep it front and centre.'],
  workhorse: ['Workhorse', 'زیادہ بکنے والا', 'Sells a lot but profit is thin – raise the price a little or trim the portion.'],
  puzzle: ['Puzzle', 'کم بکنے والا', 'Good profit but few sell – push it (deal, poster, cashier suggests it).'],
  dog: ['Weak', 'کمزور', 'Few sell and profit is low – change it or drop it.'],
  none: ['', '', ''],
};

export function SalesScreen() {
  const shop = useApp((s) => s.shop)!;
  const items = useApp((s) => s.items);
  const categories = useApp((s) => s.categories);
  const stock = useApp((s) => s.stock);
  const moves = useApp((s) => s.moves);
  const costs = useApp((s) => s.costs);
  const features = useApp((s) => s.licence.features);
  const parties = useApp((s) => s.parties);
  const ledger = useApp((s) => s.ledger);
  const open = useApp((s) => s.open);
  const lockNow = useApp((s) => s.lockNow);
  const touch = useApp((s) => s.touchOwner);
  const lastOrder = useApp((s) => s.next.orderNo);
  const t = useT();
  const today = businessDay(Date.now(), shop.dayStartHour);
  const [period, setPeriod] = useState<Period>('today');
  const [range, setRange] = useState({ from: addDays(today, -6), to: today });
  const [detail, setDetail] = useState(false);
  const [allOrders, setAllOrders] = useState(false);
  const [orders, setOrders] = useState<Order[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const canDetail = features.ins >= 2;

  useEffect(() => {
    void openStore().then((db) => db.getMeta<boolean>('insightsDetail').then((v) => setDetail(!!v)));
  }, []);
  const toggleDetail = (v: boolean) => {
    setDetail(v);
    void openStore().then((db) => db.setMeta('insightsDetail', v));
  };

  const { from, to } = useMemo(() => {
    switch (period) {
      case 'today': return { from: today, to: today };
      case 'yesterday': return { from: addDays(today, -1), to: addDays(today, -1) };
      case 'week': return { from: weekStart(today), to: today };
      case 'month': return { from: monthStart(today), to: today };
      case 'lastmonth': { const f = monthStart(addDays(monthStart(today), -1)); return { from: f, to: addDays(monthStart(today), -1) }; }
      case '30d': return { from: addDays(today, -29), to: today };
      default: return range;
    }
  }, [period, today, range]);

  // Load this period and the one before it (for the comparison).
  useEffect(() => {
    let alive = true;
    const n = Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1;
    const start = addDays(from, -n);
    Promise.all([ordersBetween(start, to), between<Expense>('expenses', start, to)]).then(([o, e]) => {
      if (!alive) return;
      setOrders(o);
      setExpenses(e);
    });
    touch();
    return () => {
      alive = false;
    };
  }, [from, to, touch, lastOrder]);

  const r = useMemo(() => buildReport({ orders, moves, expenses, items, categories, stock, costs, from, to, now: Date.now(), today }), [orders, moves, expenses, items, categories, stock, costs, from, to, today]);
  const k = r.k;
  const single = from === to;
  const inPeriod = useMemo(() => orders.filter((o) => o.day >= from && o.day <= to && !o.deleted).sort((a, b) => b.createdAt - a.createdAt), [orders, from, to]);
  const done = inPeriod.filter((o) => o.status === 'done');
  const ud = useMemo(() => udharInPeriod(ledger, parties, from, to), [ledger, parties, from, to]);
  const cashExp = expenses.filter((e) => e.day >= from && e.day <= to && !e.deleted && e.pay === 'cash').reduce((s, e) => s + e.amount, 0);

  // Orders per hour (count) to find the rush.
  const perHour = useMemo(() => {
    const n = new Array(24).fill(0) as number[];
    for (const o of done) n[new Date(o.createdAt).getHours()]++;
    return n;
  }, [done]);
  const maxHour = Math.max(1, ...r.byHour);
  const firstHour = Math.max(0, Math.min(...r.byHour.map((v, h) => (v > 0 ? h : 24))) - 1);
  const lastHour = Math.min(23, Math.max(...r.byHour.map((v, h) => (v > 0 ? h : 0))) + 1);
  const hours = firstHour <= lastHour ? Array.from({ length: lastHour - firstHour + 1 }, (_, i) => firstHour + i) : [];
  const peak = r.byHour.indexOf(Math.max(...r.byHour));
  const hr = (h: number) => `${((h + 11) % 12) + 1} ${h < 12 ? 'am' : 'pm'}`;

  const diff = k.sales - r.prev.sales;
  const pct = r.prev.sales ? Math.round((diff / r.prev.sales) * 100) : null;
  const prevName = period === 'today' ? t('yesterday by this time', 'کل اس وقت تک') : period === 'yesterday' ? t('the day before', 'اس سے پچھلے دن') : t('the period before', 'پچھلے عرصے');
  const periodName = PERIODS.find((p) => p[0] === period);
  const costKnown = k.costedSales > 0;

  // Where the money is: by payment method.
  const cashIn = k.byPay.cash ?? 0;
  const udharNow = done.filter((o) => o.pay === 'udhar').reduce((s, o) => s + o.total - (o.paidNow ?? 0), 0);
  // Cash only: byPay.cash already holds the part of an udhar order paid in cash at the counter
  // (paid online it is in byPay.online), and udhar paid back counts only when it came in cash.
  const drawer = cashIn + ud.receivedCash - cashExp;

  return (
    <div className="screen list-screen insights">
      <header className="ptitle">
        <div className="l">
          <L en="Sales" ur="سیل" className="h" />
        </div>
        <div className="ptitle-r">
          {canDetail && (
            <label className="detail-tog">
              <span>{t('More detail', 'تفصیل')}</span>
              <Switch on={detail} onChange={toggleDetail} label="More detail" />
            </label>
          )}
          {shop.pin && (
            <button className="lockbtn" onClick={lockNow}>
              <Icon name="lock-simple-open" size={15} fill /> {t('Lock', 'لاک')}
            </button>
          )}
        </div>
      </header>

      <div className="scroll">
        <div className="chips inline">
          {PERIODS.filter((p) => detail || ['today', 'yesterday', 'week', 'month', 'range'].includes(p[0])).map(([p, en, ur]) => (
            <button key={p} className={`chip sm ${period === p ? 'on' : ''}`} onClick={() => setPeriod(p)}>
              <L en={en} ur={ur} />
            </button>
          ))}
        </div>
        {period === 'range' && (
          <div className="range">
            <input type="date" className="input" value={range.from} max={range.to} onChange={(e) => e.target.value && setRange({ ...range, from: e.target.value })} />
            <span className="muted">→</span>
            <input type="date" className="input" value={range.to} min={range.from} max={today} onChange={(e) => e.target.value && setRange({ ...range, to: e.target.value })} />
          </div>
        )}

        {/* 1. The one number: how much was sold */}
        <div className="s-hero">
          <span className="l">{periodName ? t(`Sold ${periodName[1].toLowerCase()}`, `${periodName[2]} کی سیل`) : t('Sold', 'سیل')}</span>
          <span className="v num">{rs(k.sales)}</span>
          <span className="sub">{k.orders} {t('orders', 'آرڈر')} · {t('average', 'اوسط')} <span className="num">{rs(k.avgOrder)}</span></span>
          {pct !== null && diff !== 0 && (
            <span className={`cmp ${diff > 0 ? 'up' : 'down'}`}>
              <Icon name={diff > 0 ? 'trend-up' : 'trend-down'} size={14} />
              <span className="num">{rs(Math.abs(diff))}</span> {diff > 0 ? t('more than', 'زیادہ') : t('less than', 'کم')} {prevName} ({Math.abs(pct)}%)
            </span>
          )}
        </div>

        {/* 2. Four simple tiles */}
        <div className="s-tiles">
          <div className={`s-tile ${costKnown ? 'good' : ''}`}>
            <span className="l"><Icon name="coins" size={14} /> {t('You kept (after food cost)', 'کھانے کی لاگت کے بعد بچت')}</span>
            <span className="v num">{costKnown ? rs(k.gross) : '—'}</span>
            <span className="s">{costKnown ? `${Math.round(100 - k.margin)}% ${t('went on ingredients', 'سامان پر لگا')}` : t('Add recipes to see this', 'دیکھنے کے لیے ریسیپی ڈالیں')}</span>
          </div>
          <div className="s-tile">
            <span className="l"><Icon name="money" size={14} /> {t('Cash in the drawer', 'دراز میں کیش')}</span>
            <span className="v num">{rs(drawer)}</span>
            <span className="s">{t('cash sales + udhar paid back in cash − cash expenses', 'کیش سیل + کیش میں واپس آیا ادھار − کیش خرچ')}</span>
          </div>
          <div className={`s-tile ${udharNow - ud.received > 0 ? 'warn' : ''}`}>
            <span className="l"><Icon name="notebook" size={14} /> {t('Given on udhar', 'ادھار دیا')}</span>
            <span className="v num">{rs(udharNow)}</span>
            <span className="s">{t('paid back', 'واپس آیا')} {rs(ud.received)}</span>
          </div>
          <div className="s-tile">
            <span className="l"><Icon name="clock" size={14} /> {t('Busiest hour', 'سب سے مصروف وقت')}</span>
            <span className="v">{k.orders ? hr(peak) : '—'}</span>
            <span className="s">{k.orders ? `${perHour[peak]} ${t('orders', 'آرڈر')} · ${rs(r.byHour[peak])}` : t('No sales yet', 'ابھی کوئی سیل نہیں')}</span>
          </div>
        </div>

        {/* 3. Where the money came in */}
        <div className="icard">
          <div className="card-h"><Icon name="wallet" size={18} /> <L en="How customers paid" ur="ادائیگی کیسے ہوئی" /></div>
          {(Object.keys(k.byPay) as (keyof typeof k.byPay)[]).filter((p) => k.byPay[p] > 0).map((p) => (
            <div key={p} className="moneyrow">
              <span className="dotc" style={{ background: `var(--pay-${p}, var(--ink-3))` }} />
              <span className="nm">{t(PAY_LABEL[p]?.en ?? p, PAY_LABEL[p]?.ur)}{p === 'udhar' && <small>{t('food given, money not yet received', 'کھانا دیا، پیسے ابھی نہیں آئے')}</small>}</span>
              <b className="num">{rs(k.byPay[p])}</b>
            </div>
          ))}
          {k.sales === 0 && <p className="muted">{t('No sales in this period.', 'اس عرصے میں کوئی سیل نہیں۔')}</p>}
          <button className="morebtn" onClick={() => open({ name: 'khata' })}><Icon name="notebook" size={16} /> {t('Open udhar khata', 'ادھار کھاتہ کھولیں')}</button>
        </div>

        {/* 4. When it sold */}
        {hours.length > 0 && (
          <div className="icard">
            <div className="card-h"><L en={single ? 'When it sold' : 'When it sells (all days)'} ur="کس وقت بکا" /></div>
            <div className="peak"><Icon name="sparkle" size={16} fill /> {t('Rush time', 'رش کا وقت')}: <span className="num">{hr(peak)} – {hr((peak + 1) % 24)}</span></div>
            <div className="hbars">
              {hours.map((h) => (
                <div key={h} className={`hb ${h === peak ? 'top' : ''}`} title={`${rs(r.byHour[h])} · ${perHour[h]}`}>
                  <div className="hbv" style={{ height: `${(r.byHour[h] / maxHour) * 100}%` }} />
                  <span>{((h + 11) % 12) + 1}{h < 12 ? 'a' : 'p'}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 5. Best sellers */}
        <div className="icard">
          <div className="card-h"><L en="Best sellers" ur="سب سے زیادہ بکنے والے" /></div>
          {r.items.length === 0 && <p className="muted">{t('No sales in this period.', 'اس عرصے میں کوئی سیل نہیں۔')}</p>}
          {r.items.slice(0, detail ? 50 : 6).map((it, i) => {
            const item = items.find((x) => x.id === it.itemId);
            return (
              <div key={it.itemId} className="irow">
                <span className="rk">{i + 1}</span>
                <div className="well">{item ? <FoodImage item={item} /> : <div className="letter">{it.nameEn[0]}</div>}</div>
                <div className="mid">
                  <L en={it.nameEn} ur={it.nameUr} className="nm" />
                  <span className="muted small">
                    {it.qty} {t('sold', 'بکے')} · <span className="num">{rs(it.sales)}</span>
                    {detail && it.costKnown && ` · ${t('kept', 'بچت')} ${rs(it.profit)} (${Math.round(it.margin)}%)`}
                  </span>
                </div>
                {detail && it.label !== 'none' && <span className={`mlabel ${it.label}`} title={LABEL[it.label][2]}><L en={LABEL[it.label][0]} ur={LABEL[it.label][1]} /></span>}
              </div>
            );
          })}
          {detail && r.items.some((x) => x.label !== 'none') && (
            <div className="legend-box">
              {(['star', 'workhorse', 'puzzle', 'dog'] as const).map((l) => (
                <div key={l}><span className={`mlabel ${l}`}>{LABEL[l][0]}</span> {LABEL[l][2]}</div>
              ))}
            </div>
          )}
        </div>

        {/* 6. Every order with its time */}
        <div className="icard olist">
          <div className="card-h"><Icon name="receipt" size={18} /> <L en={single ? 'Orders, newest first' : 'Orders in this period'} ur="آرڈر، نئے پہلے" /></div>
          {inPeriod.length === 0 && <p className="muted">{t('No orders yet.', 'ابھی کوئی آرڈر نہیں۔')}</p>}
          {inPeriod.slice(0, allOrders ? 400 : 12).map((o) => {
            const party = o.partyId ? parties.find((p) => p.id === o.partyId) : undefined;
            return (
              <div key={o.id} className={`orow ${o.status === 'cancelled' ? 'cxl' : ''}`}>
                <span className="ot num">{new Date(o.createdAt).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}<small>{single ? `#${o.number}` : new Date(o.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</small></span>
                <span className="oi">
                  <b>{o.lines.map((l) => `${l.qty} ${l.nameEn}`).join(', ')}</b>
                </span>
                <span className="oa num">{rs(o.total)}<small>{o.pay === 'udhar' ? `${t('Udhar', 'ادھار')}${party ? ` · ${party.name}` : ''}` : t(PAY_LABEL[o.pay]?.en ?? o.pay, PAY_LABEL[o.pay]?.ur)}{o.type === 'delivery' ? ` · ${t('Delivery', 'ڈیلیوری')}` : o.table ? ` · T${o.table}` : ''}</small></span>
              </div>
            );
          })}
          {inPeriod.length > 12 && !allOrders && <button className="morebtn" onClick={() => setAllOrders(true)}>{t(`Show all ${inPeriod.length} orders`, `سب ${inPeriod.length} آرڈر دکھائیں`)}</button>}
        </div>

        {/* 7. Plain-words tips */}
        {r.notes.length > 0 && (
          <div className="icard notes">
            <div className="card-h"><Icon name="lightbulb" size={18} /> <L en="Tips from your numbers" ur="آپ کے حساب سے مشورے" /></div>
            {r.notes.slice(0, detail ? 10 : 3).map((n, i) => (
              <div key={i} className={`inote ${n.tone}`}>
                <i />
                <L en={n.en} ur={n.ur} />
              </div>
            ))}
          </div>
        )}

        <div className="row-btns">
          {features.exp ? (
            <button className="btn2" onClick={() => open({ name: 'expenses' })}><Icon name="wallet" size={18} /> <L en="Expenses" ur="اخراجات" /></button>
          ) : null}
          <button className="btn2" onClick={() => open({ name: 'khata' })}><Icon name="notebook" size={18} /> <L en="Udhar" ur="ادھار" /></button>
          <button className="btn2" onClick={() => open({ name: 'activity' })}><Icon name="clock-counter-clockwise" size={18} /> <L en="Activity log" ur="سرگرمی" /></button>
        </div>

        {!detail && canDetail && (
          <button className="simple-tip" onClick={() => toggleDetail(true)}>
            <Icon name="chart-line-up" size={18} />
            <span>{t('Want the full picture? Switch on "More detail" for profit after all costs, day-by-day table, cashiers, waste and stock losses.', 'پوری تفصیل چاہیے؟ "تفصیل" آن کریں: تمام خرچوں کے بعد منافع، روزانہ حساب، کیشیئر، ضائع اور اسٹاک کا فرق۔')}</span>
          </button>
        )}

        {detail && (
          <>
            <ProfitTable k={k} prev={r.prev} showExp={!!features.exp} />

            <div className="icard">
              <div className="card-h"><L en="Day by day" ur="روزانہ" /></div>
              <div className="tscroll">
                <table className="dtable">
                  <thead><tr><th>{t('Day', 'دن')}</th><th>{t('Orders', 'آرڈر')}</th><th>{t('Sales', 'سیل')}</th><th>{t('Cost', 'لاگت')}</th><th>{t('Waste', 'ضائع')}</th><th>{t('Expenses', 'اخراجات')}</th><th>{t('Profit', 'منافع')}</th></tr></thead>
                  <tbody>
                    {[...r.days].reverse().map((d) => (
                      <tr key={d.day}>
                        <td>{new Date(`${d.day}T12:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}</td>
                        <td>{d.orders}</td><td>{rs(d.sales)}</td><td>{rs(d.cost)}</td><td>{rs(d.waste)}</td><td>{rs(d.expenses)}</td>
                        <td className={d.net < 0 ? 'neg' : ''}>{rs(d.net)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {r.cats.length > 0 && (
              <div className="icard">
                <div className="card-h"><L en="By menu section" ur="مینو کے حصے" /></div>
                {r.cats.map((c) => (
                  <div key={c.id} className="barl2">
                    <L en={c.nameEn} ur={c.nameUr} className="nm" />
                    <div className="bt"><div style={{ width: `${(c.sales / Math.max(1, r.cats[0].sales)) * 100}%` }} /></div>
                    <b>{rs(c.sales)}</b>
                  </div>
                ))}
              </div>
            )}

            <div className="icard two">
              <div>
                <div className="card-h"><L en="Order types" ur="آرڈر کی قسم" /></div>
                {(['parcel', 'eat', 'delivery'] as const).map((ty) => (
                  <div key={ty} className="kv"><span>{{ parcel: t('Takeaway', 'ٹیک اوے'), eat: t('Dine-in', 'یہاں کھانا'), delivery: t('Delivery', 'ڈیلیوری') }[ty]}</span><b>{k.byType[ty].orders} · {rs(k.byType[ty].sales)}</b></div>
                ))}
              </div>
              <div>
                <div className="card-h"><L en="Udhar this period" ur="اس عرصے کا ادھار" /></div>
                <div className="kv"><span>{t('Given to customers', 'گاہکوں کو دیا')}</span><b>{rs(ud.given)}</b></div>
                <div className="kv"><span>{t('Received back', 'واپس آیا')}</span><b>{rs(ud.received)}</b></div>
                <div className="kv"><span>{t('Stock taken on udhar', 'ادھار پر مال لیا')}</span><b>{rs(ud.supplierUdhar)}</b></div>
                <div className="kv"><span>{t('Paid to suppliers', 'سپلائرز کو دیا')}</span><b>{rs(ud.supplierPaid)}</b></div>
              </div>
            </div>

            {r.cashiers.length > 0 && (
              <div className="icard">
                <div className="card-h"><L en="Cashiers" ur="کیشیئر" /></div>
                <table className="dtable">
                  <thead><tr><th>{t('Name', 'نام')}</th><th>{t('Orders', 'آرڈر')}</th><th>{t('Sales', 'سیل')}</th><th>{t('Discounts', 'ڈسکاؤنٹ')}</th><th>{t('Cancelled', 'کینسل')}</th></tr></thead>
                  <tbody>{r.cashiers.map((c) => <tr key={c.name}><td>{c.name}</td><td>{c.orders}</td><td>{rs(c.sales)}</td><td>{rs(c.discounts)}</td><td className={c.cancelled ? 'neg' : ''}>{c.cancelled}</td></tr>)}</tbody>
                </table>
              </div>
            )}

            {r.counts.length > 0 && (
              <div className="icard">
                <div className="card-h"><L en="Stock counts: missing or extra" ur="گنتی کا فرق" /></div>
                {r.counts.slice(0, 15).map((c, i) => {
                  const s = stock.find((x) => x.id === c.stockId);
                  return s ? (
                    <div key={i} className="kv">
                      <span><L en={s.nameEn} ur={s.nameUr} /> <span className="muted small">{c.day}</span></span>
                      <b className={c.value < 0 ? 'neg' : 'pos'}>{qtyText(c.diff, s.unit)} · {rs(c.value)}</b>
                    </div>
                  ) : null;
                })}
              </div>
            )}

            {r.expenseCats.length > 0 && (
              <div className="icard">
                <div className="card-h"><L en="Expenses by type" ur="اخراجات کی قسم" /></div>
                {r.expenseCats.map((e) => <div key={e.cat} className="kv"><span>{e.cat}</span><b>{rs(e.amount)}</b></div>)}
              </div>
            )}
          </>
        )}
        {!canDetail && <p className="muted small center">{t('Detailed reports are not part of this plan.', 'تفصیلی رپورٹ اس پلان میں شامل نہیں۔')}</p>}
      </div>
    </div>
  );
}

function ProfitTable({ k, prev, showExp }: { k: Kpis; prev: Kpis; showExp: boolean }) {
  const t = useT();
  const rows: [string, string, number, number, string?][] = [
    ['Sales', 'سیل', k.sales, prev.sales],
    ['   of which discounts given', 'ڈسکاؤنٹ', -k.discounts, -prev.discounts, 'sub'],
    ['   of which delivery charges', 'ڈیلیوری چارجز', k.deliveryFees, prev.deliveryFees, 'sub'],
    ['Food cost (from recipes)', 'کھانے کی لاگت', -k.cost, -prev.cost],
    ['Gross profit', 'مجموعی منافع', k.gross, prev.gross, 'tot'],
    ['Waste', 'ضائع شدہ', -k.waste, -prev.waste],
    ['Stock missing at counts', 'گنتی میں کمی', -k.countLoss, -prev.countLoss],
    ...(showExp ? ([['Expenses (rent, salaries, bills…)', 'اخراجات', -k.expenses, -prev.expenses]] as [string, string, number, number][]) : []),
    ['Net profit', 'خالص منافع', k.net, prev.net, 'tot'],
  ];
  return (
    <div className="icard">
      <div className="card-h"><L en="Profit statement" ur="منافع کا حساب" /></div>
      <table className="dtable pnl">
        <thead><tr><th /><th>{t('This period', 'یہ عرصہ')}</th><th>{t('Before', 'پچھلا')}</th></tr></thead>
        <tbody>
          {rows.map(([en, ur, a, b, cls]) => (
            <tr key={en} className={cls}>
              <td><L en={en.trim()} ur={ur} /></td>
              <td className={a < 0 ? 'neg' : ''}>{rs(a)}</td>
              <td className="muted">{rs(b)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="muted small">
        {t('Margin', 'مارجن')} {Math.round(k.margin)}% · {t('Stock bought this period', 'اس عرصے میں خریدا گیا مال')} {rs(k.purchases)} ({t('cash spent, counted as cost only when used', 'استعمال ہونے پر لاگت بنتا ہے')})
        {k.cancelled > 0 && ` · ${k.cancelled} ${t('cancelled', 'کینسل')} (${rs(k.cancelledValue)})`}
      </p>
    </div>
  );
}
