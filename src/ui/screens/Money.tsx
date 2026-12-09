/**
 * Expenses (money spent that isn't stock: rent, salaries, bills…) and the
 * Activity log (everything that happened, with time, person and device).
 */
import { useEffect, useMemo, useState } from 'react';
import { newId } from '../../core/ids';
import { timeline, type TimelineEvent } from '../../core/insights';
import { addDays, businessDay } from '../../core/time';
import type { Expense, LogEvent, Order, PayMethod } from '../../core/types';
import { between, ordersBetween, saveExpense } from '../../data/repo';
import { useApp } from '../../state/app';
import { sync } from '../../sync/sync';
import { L, Page, rs, Seg, useT } from '../components/bits';
import { Icon } from '../components/Icon';
import type { IconName } from '../icons-data';
import { PAY_LABEL } from './Order';

export const EXPENSE_CATS: [string, string][] = [
  ['Rent', 'کرایہ'], ['Salaries', 'تنخواہ'], ['Electricity', 'بجلی'], ['Gas', 'گیس'], ['Water', 'پانی'],
  ['Repairs', 'مرمت'], ['Rider / delivery', 'رائیڈر'], ['Marketing', 'اشتہار'], ['Internet & phone', 'انٹرنیٹ'], ['Other', 'دیگر'],
];

export function ExpensesScreen() {
  const shop = useApp((s) => s.shop)!;
  const cashier = useApp((s) => s.cashier);
  const t = useT();
  const today = businessDay(Date.now(), shop.dayStartHour);
  const [list, setList] = useState<Expense[]>([]);
  const [cat, setCat] = useState('Rent');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [pay, setPay] = useState<PayMethod>('cash');
  const [day, setDay] = useState(today);
  const load = () => void between<Expense>('expenses', addDays(today, -60), today).then((e) => setList(e.filter((x) => !x.deleted).sort((a, b) => b.at - a.at)));
  useEffect(load, [today]);
  const save = async () => {
    const at = day === today ? Date.now() : new Date(`${day}T12:00:00`).getTime();
    await saveExpense({ id: newId(), updatedAt: Date.now(), at, day, cat, amount: Math.round(parseFloat(amount) || 0), note: note.trim() || undefined, pay, by: cashier || undefined });
    sync.soon();
    setAmount('');
    setNote('');
    load();
    useApp.getState().say(t('Expense saved', 'خرچہ محفوظ'));
  };
  const remove = async (e: Expense) => {
    await saveExpense({ ...e, deleted: true, updatedAt: Date.now() });
    sync.soon();
    load();
  };
  const month = today.slice(0, 7);
  const monthTotal = list.filter((e) => e.day.startsWith(month)).reduce((s, e) => s + e.amount, 0);
  return (
    <Page title={t('Expenses', 'اخراجات')}>
      <div className="form">
        <div className="chips">{EXPENSE_CATS.map(([en, ur]) => <button key={en} className={`chip sm ${cat === en ? 'on' : ''}`} onClick={() => setCat(en)}><L en={en} ur={ur} /></button>)}</div>
        <div className="two-in">
          <label className="fl"><span className="lab">{t('Amount (Rs)', 'رقم')}</span><input className="input" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
          <label className="fl"><span className="lab">{t('Date', 'تاریخ')}</span><input className="input" type="date" max={today} value={day} onChange={(e) => e.target.value && setDay(e.target.value)} /></label>
        </div>
        <input className="input" placeholder={t('Note (optional)', 'نوٹ')} value={note} onChange={(e) => setNote(e.target.value)} />
        <Seg value={pay} onChange={setPay} className="full" options={shop.payMethods.map((p) => ({ value: p, label: PAY_LABEL[p].en }))} />
        <button className="btn primary block" disabled={!(parseFloat(amount) > 0)} onClick={save}>{t('Add expense', 'خرچہ شامل کریں')}</button>
      </div>
      <div className="sect-h pad">{t('This month', 'یہ مہینہ')}: <b>{rs(monthTotal)}</b></div>
      <div className="grp-card">
        {list.length === 0 && <p className="muted pad">{t('No expenses yet.', 'ابھی کوئی خرچہ نہیں۔')}</p>}
        {list.map((e) => (
          <div key={e.id} className="strow">
            <div className="mid">
              <span className="nm">{e.cat}{e.note ? ` – ${e.note}` : ''}</span>
              <span className="muted small">{new Date(`${e.day}T12:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} · {PAY_LABEL[e.pay]?.en}{e.by ? ` · ${e.by}` : ''}</span>
            </div>
            <b className="qty">{rs(e.amount)}</b>
            <button className="iconbtn" aria-label="Delete" onClick={() => remove(e)}><Icon name="trash" size={16} /></button>
          </div>
        ))}
      </div>
    </Page>
  );
}

const KIND_ICON: Record<TimelineEvent['kind'], IconName> = {
  order: 'receipt', cancel: 'x-circle', undo: 'arrow-counter-clockwise', stock: 'package', expense: 'wallet', price: 'tag', menu: 'fork-knife',
  settings: 'gear', licence: 'shield-check', login: 'user', print: 'printer', sync: 'cloud-check', day: 'calendar-blank',
};
type Filter = 'all' | 'money' | 'stock' | 'changes';

export function ActivityScreen() {
  const shop = useApp((s) => s.shop)!;
  const stock = useApp((s) => s.stock);
  const moves = useApp((s) => s.moves);
  const t = useT();
  const today = businessDay(Date.now(), shop.dayStartHour);
  const [day, setDay] = useState(today);
  const [filter, setFilter] = useState<Filter>('all');
  const [more, setMore] = useState(false);
  const [data, setData] = useState<{ orders: Order[]; expenses: Expense[]; logs: LogEvent[] }>({ orders: [], expenses: [], logs: [] });
  useEffect(() => {
    let alive = true;
    Promise.all([ordersBetween(day, day), between<Expense>('expenses', day, day), between<LogEvent>('logs', day, day)]).then(([orders, expenses, logs]) => alive && setData({ orders, expenses, logs }));
    return () => {
      alive = false;
    };
  }, [day]);
  const events = useMemo(() => timeline({ ...data, moves, stock, from: day, to: day }), [data, moves, stock, day]);
  const shown = events.filter((e) =>
    filter === 'all' ? true : filter === 'money' ? ['order', 'cancel', 'undo', 'expense'].includes(e.kind) : filter === 'stock' ? e.kind === 'stock' : ['price', 'menu', 'settings', 'licence', 'login'].includes(e.kind),
  );
  return (
    <Page title={t('Activity log', 'سرگرمی')} right={<button className="textbtn" onClick={() => setMore(!more)}>{more ? t('Less', 'کم') : t('More detail', 'تفصیل')}</button>}>
      <div className="daynav pad">
        <button className="iconbtn" onClick={() => setDay(addDays(day, -1))} aria-label="Day before"><Icon name="caret-left" /></button>
        <input type="date" className="input" value={day} max={today} onChange={(e) => e.target.value && setDay(e.target.value)} />
        <button className="iconbtn" disabled={day >= today} onClick={() => setDay(addDays(day, 1))} aria-label="Next day"><Icon name="caret-right" /></button>
      </div>
      <Seg value={filter} onChange={setFilter} className="full" options={[{ value: 'all', label: t('All', 'سب') }, { value: 'money', label: t('Money', 'رقم') }, { value: 'stock', label: t('Stock', 'اسٹاک') }, { value: 'changes', label: t('Changes', 'تبدیلیاں') }]} />
      <div className="tl">
        {shown.length === 0 && <p className="muted pad">{t('Nothing on this day.', 'اس دن کچھ نہیں۔')}</p>}
        {shown.map((e, i) => (
          <div key={i} className={`tle k-${e.kind}`}>
            <span className="tlt">{new Date(e.at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}</span>
            <span className="tli"><Icon name={KIND_ICON[e.kind] ?? 'info'} size={16} /></span>
            <div className="tlb">
              <div className="row-gap"><b>{e.text}</b>{e.amount !== undefined && <span className={`amt ${e.amount < 0 ? 'neg' : ''}`}>{rs(e.amount)}</span>}</div>
              {(more || e.kind !== 'order') && e.detail && <div className="muted small">{e.detail}</div>}
              {more && e.by && <div className="muted small">{t('by', 'از')} {e.by}</div>}
            </div>
          </div>
        ))}
      </div>
    </Page>
  );
}
