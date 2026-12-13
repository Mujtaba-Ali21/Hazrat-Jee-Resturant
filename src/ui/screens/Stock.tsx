/**
 * Stock (inventory). The simple routine:
 *   • Buy       – enter what came in and what it cost (keeps cost per unit right)
 *   • Sales     – take stock out by themselves, through each item's recipe
 *   • Cook      – chai pot, chana pot, paratha dough: ingredients out, ready portions in
 *   • Waste     – spoiled, burnt, dropped, staff meal, left over
 *   • Count     – meat, cheese and milk daily; the rest weekly. The difference shows in rupees.
 */
import { useMemo, useState } from 'react';
import { newId } from '../../core/ids';
import { batchMoves, fromRecipeInput, qtyText, recipeUnit, shoppingList, stockLevels, toRecipeInput, UNITS, useOf, usage, type StockLevel } from '../../core/inventory';
import { businessDay } from '../../core/time';
import type { Order, StockItem, StockMove } from '../../core/types';
import { ordersBetween } from '../../data/repo';
import { levelsFrom } from '../../core/inventory';
import { useApp } from '../../state/app';
import { L, Page, rs, Seg, useT } from '../components/bits';
import { Icon } from '../components/Icon';
import { Sheet } from '../components/Sheet';
import { useEffect } from 'react';

/** Sales needed to work out stock now (since the oldest last count). */
export function useStockLevels(): { levels: Record<string, StockLevel>; orders: Order[] } {
  const stock = useApp((s) => s.stock);
  const moves = useApp((s) => s.moves);
  const costs = useApp((s) => s.costs);
  const shop = useApp((s) => s.shop);
  const lastOrder = useApp((s) => s.next.orderNo);
  const [orders, setOrders] = useState<Order[]>([]);
  const today = shop ? businessDay(Date.now(), shop.dayStartHour) : '';
  const from = useMemo(() => (today ? levelsFrom(stock, moves, today) : ''), [stock, moves, today]);
  useEffect(() => {
    if (!from) return;
    let alive = true;
    // A week more than needed, for "used per day".
    const d = new Date(`${from}T12:00:00`);
    d.setDate(d.getDate() - 7);
    const start = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    void ordersBetween(start, today).then((o) => alive && setOrders(o));
    return () => {
      alive = false;
    };
  }, [from, today, lastOrder]);
  const levels = useMemo(() => stockLevels(stock, moves, orders, Date.now(), costs), [stock, moves, orders, costs]);
  return { levels, orders };
}

type View = 'hand' | 'buy' | 'history';

/** Stock group names in Urdu. */
const GROUP_UR: Record<string, string> = {
  Meat: 'گوشت', Bakery: 'بیکری', Dairy: 'دودھ، دہی، انڈے', Frozen: 'فروزن', 'Dry goods': 'خشک سامان', 'Oil & spices': 'تیل اور مصالحے',
  Sauces: 'ساس', Vegetables: 'سبزی', Drinks: 'مشروبات', Packaging: 'پیکنگ', 'Made here': 'یہاں تیار', 'Gas & fuel': 'گیس', Other: 'دیگر',
};

export function StockScreen() {
  const stock = useApp((s) => s.stock);
  const moves = useApp((s) => s.moves);
  const costs = useApp((s) => s.costs);
  const open = useApp((s) => s.open);
  const lockNow = useApp((s) => s.lockNow);
  const hasPin = useApp((s) => !!s.shop?.pin);
  const shop = useApp((s) => s.shop)!;
  const t = useT();
  const { levels, orders } = useStockLevels();
  const [view, setView] = useState<View>('hand');
  const [sheet, setSheet] = useState<null | { kind: 'buy' | 'waste' | 'batch'; stockId?: string }>(null);
  const [pick, setPick] = useState<StockItem | null>(null);
  const [q, setQ] = useState('');

  const value = Object.values(levels).reduce((s, l) => s + l.value, 0);
  const low = stock.filter((s) => !s.batch && levels[s.id]?.low);
  const list = shoppingList(stock, levels);
  const today = businessDay(Date.now(), shop.dayStartHour);
  const weekAgo = new Date(`${today}T12:00:00`);
  weekAgo.setDate(weekAgo.getDate() - 6);
  const wk = `${weekAgo.getFullYear()}-${String(weekAgo.getMonth() + 1).padStart(2, '0')}-${String(weekAgo.getDate()).padStart(2, '0')}`;
  const use7 = usage(stock, moves, orders, costs, wk, today);
  const waste7 = use7.reduce((s, u) => s + u.wastedCost, 0);
  const groups = [...new Set(stock.map((s) => s.group))];
  const ql = q.trim().toLowerCase();

  const shareList = async () => {
    const text = `${shop.nameEn} – to buy (${today})\n` + list.map((x) => `• ${x.item.nameEn}: ${qtyText(x.buy, x.item.unit)} (have ${qtyText(x.level.onHand, x.item.unit)})`).join('\n');
    try {
      if (navigator.share) await navigator.share({ text });
      else {
        await navigator.clipboard.writeText(text);
        useApp.getState().say(t('Shopping list copied', 'لسٹ کاپی ہو گئی'));
      }
    } catch {
      /* cancelled */
    }
  };

  const out = stock.filter((s) => !s.batch && (levels[s.id]?.onHand ?? 0) <= 0 && levels[s.id]?.lastCount);
  const status = (s: StockItem) => {
    const l = levels[s.id];
    if (!l?.lastCount && !s.batch) return 'na';
    if ((l?.onHand ?? 0) <= 0) return 'out';
    return l?.low ? 'low' : 'ok';
  };

  return (
    <div className="screen list-screen stockscr">
      <header className="ptitle">
        <div className="l"><L en="Stock" ur="اسٹاک" className="h" /></div>
        <div className="ptitle-r">
          <button className="btn2 sm" onClick={() => open({ name: 'stockHelp' })}><Icon name="question" size={16} /> {t('How it works', 'کیسے کام کرتا ہے')}</button>
          {hasPin && <button className="lockbtn" onClick={lockNow}><Icon name="lock-simple-open" size={15} fill /></button>}
        </div>
      </header>
      <div className="scroll">
        {/* In one sentence: what you have and what needs attention */}
        <div className="stock-sum">
          {t('Your stock is worth about', 'آپ کے مال کی قیمت تقریباً')} <b className="num">{rs(value)}</b>.
          <div className="row">
            <span className="pillx"><span className="stdot" /> {stock.filter((x) => !x.batch).length - low.length - out.length} {t('OK', 'ٹھیک')}</span>
            <span className="pillx"><span className="stdot low" /> {low.length} {t('running low', 'کم ہیں')}</span>
            {out.length > 0 && <span className="pillx"><span className="stdot out" /> {out.length} {t('finished', 'ختم')}</span>}
            <span className="pillx"><Icon name="trash" size={13} /> {t('Wasted this week', 'اس ہفتے ضائع')} <span className="num">{rs(waste7)}</span></span>
          </div>
        </div>

        {/* The four things the shop enters – in plain words */}
        <div className="acts4">
          <button className="act" onClick={() => setSheet({ kind: 'buy' })}><Icon name="shopping-cart" size={24} /><L en="Stock came in" ur="مال آیا" /><small>{t('bought', 'خریدا')}</small></button>
          {stock.some((s) => s.batch) && <button className="act" onClick={() => setSheet({ kind: 'batch' })}><Icon name="cooking-pot" size={24} /><L en="Cooked a pot" ur="دیگ پکائی" /><small>{t('biryani, chai…', 'بریانی، چائے…')}</small></button>}
          <button className="act" onClick={() => setSheet({ kind: 'waste' })}><Icon name="trash" size={24} /><L en="Thrown away" ur="ضائع ہوا" /><small>{t('spoiled, burnt', 'خراب، جل گیا')}</small></button>
          <button className="act" onClick={() => open({ name: 'count' })}><Icon name="clipboard-text" size={24} /><L en="Check & count" ur="گنتی کریں" /><small>{t('what is really there', 'اصل میں کتنا ہے')}</small></button>
        </div>

        <div className="row-btns">
          <button className="btn2" onClick={() => open({ name: 'khata', kind: 'supplier' })}><Icon name="truck" size={17} /> <L en="Suppliers & udhar" ur="سپلائر اور ادھار" /></button>
          <button className="btn2" onClick={() => open({ name: 'stockItem' })}><Icon name="plus" size={17} /> <L en="New stock item" ur="نیا آئٹم" /></button>
        </div>

        <Seg value={view} onChange={setView} className="full" options={[
          { value: 'hand', label: t('What we have', 'کیا موجود ہے'), ur: undefined },
          { value: 'buy', label: `${t('To buy', 'خریدنا ہے')}${list.length ? ` (${list.length})` : ''}` },
          { value: 'history', label: t('History', 'ریکارڈ') },
        ]} />

        {view === 'hand' && (
          <>
            <input className="input search" placeholder={t('Search stock…', 'تلاش…')} value={q} onChange={(e) => setQ(e.target.value)} />
            {groups.map((g) => {
              const rows = stock.filter((s) => s.group === g && (!ql || `${s.nameEn} ${s.nameUr}`.toLowerCase().includes(ql)));
              if (!rows.length) return null;
              return (
                <div key={g} className="grp">
                  <div className="grp-h"><L en={g} ur={GROUP_UR[g]} /></div>
                  <div className="grp-card">
                    {rows.map((s) => {
                      const l = levels[s.id];
                      const days = l && Number.isFinite(l.daysLeft) ? Math.floor(l.daysLeft) : null;
                      return (
                        <button key={s.id} className={`strow ${l?.low ? 'low' : ''}`} onClick={() => setPick(s)}>
                          <span className={`stdot ${status(s)}`} />
                          <div className="mid">
                            <L en={s.nameEn} ur={s.nameUr} className="nm" />
                            <span className="muted small">
                              {rs(costs[s.id] ?? 0)}/{UNITS[s.unit].en}
                              {days !== null && ` · ${days <= 0 ? t('runs out today', 'آج ختم') : `${days} ${t('days left', 'دن باقی')}`}`}
                              {!l?.lastCount && !s.batch && ` · ${t('count it once to start', 'شروع کرنے کے لیے ایک بار گنیں')}`}
                            </span>
                          </div>
                          <b className="qty">{qtyText(l?.onHand ?? 0, s.unit)}</b>
                          {l?.low && <span className="tag low">{t('Low', 'کم')}</span>}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </>
        )}

        {view === 'buy' && (
          <div className="grp-card">
            {list.length === 0 && <p className="muted pad">{t('Nothing is running low.', 'کچھ کم نہیں۔')}</p>}
            {list.map((x) => (
              <div key={x.item.id} className="strow">
                <div className="mid">
                  <L en={x.item.nameEn} ur={x.item.nameUr} className="nm" />
                  <span className="muted small">{t('Have', 'موجود')} {qtyText(x.level.onHand, x.item.unit)} · {t('warn at', 'حد')} {qtyText(x.item.par, x.item.unit)}</span>
                </div>
                <b className="qty">{qtyText(x.buy, x.item.unit)}</b>
                <span className="muted small">≈ {rs(x.buy * (costs[x.item.id] ?? 0))}</span>
              </div>
            ))}
            {list.length > 0 && <button className="btn primary block" onClick={shareList}><Icon name="share-network" size={18} /> {t('Send the list (WhatsApp)', 'لسٹ بھیجیں')}</button>}
          </div>
        )}

        {view === 'history' && <History moves={moves} stock={stock} />}
      </div>

      {pick && <StockDetail item={pick} level={levels[pick.id]} onClose={() => setPick(null)} onAction={(kind) => { setSheet({ kind, stockId: pick.id }); setPick(null); }} />}
      {sheet?.kind === 'buy' && <BuySheet onClose={() => setSheet(null)} first={sheet.stockId} />}
      {sheet?.kind === 'waste' && <WasteSheet onClose={() => setSheet(null)} first={sheet.stockId} />}
      {sheet?.kind === 'batch' && <BatchSheet onClose={() => setSheet(null)} first={sheet.stockId} />}
    </div>
  );
}

function History({ moves, stock }: { moves: StockMove[]; stock: StockItem[] }) {
  const t = useT();
  const name = (id: string) => stock.find((s) => s.id === id);
  const recent = [...moves].filter((m) => !m.deleted).sort((a, b) => b.at - a.at).slice(0, 150);
  const KIND = { buy: t('Bought', 'خریدا'), waste: t('Wasted', 'ضائع'), count: t('Counted', 'گنا'), make: t('Batch', 'بیچ'), used: t('Used', 'استعمال') };
  if (!recent.length) return <p className="muted pad">{t('Nothing entered yet.', 'ابھی کچھ درج نہیں۔')}</p>;
  return (
    <div className="grp-card">
      {recent.map((m) => {
        const s = name(m.stockId);
        return (
          <div key={m.id} className="strow">
            <span className={`tag k-${m.type}`}>{KIND[m.type]}</span>
            <div className="mid">
              <span className="nm">{s ? <L en={s.nameEn} ur={s.nameUr} /> : '?'}</span>
              <span className="muted small">
                {new Date(m.at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}
                {m.supplier && ` · ${m.supplier}`}{m.note && ` · ${m.note}`}{m.by && ` · ${m.by}`}
                {m.type === 'count' && m.expected !== undefined && s && ` · ${t('expected', 'متوقع')} ${qtyText(m.expected, s.unit)}`}
              </span>
            </div>
            <b className="qty">{s ? qtyText(m.type === 'waste' || m.type === 'used' ? -Math.abs(m.qty) : m.qty, s.unit) : m.qty}</b>
            {m.cost ? <span className="muted small">{rs(m.cost)}</span> : null}
          </div>
        );
      })}
    </div>
  );
}

function StockDetail({ item, level, onClose, onAction }: { item: StockItem; level?: StockLevel; onClose: () => void; onAction: (k: 'buy' | 'waste' | 'batch') => void }) {
  const costs = useApp((s) => s.costs);
  const open = useApp((s) => s.open);
  const t = useT();
  return (
    <Sheet open onClose={onClose} title={<L en={item.nameEn} ur={item.nameUr} />}>
      <div className="facts">
        <div className="fact"><span>{t('In stock', 'موجود')}</span><b>{qtyText(level?.onHand ?? 0, item.unit)}</b></div>
        <div className="fact"><span>{t('Cost per', 'فی')} {UNITS[item.unit].en}</span><b>{rs(costs[item.id] ?? 0)}</b></div>
        <div className="fact"><span>{t('Value', 'قیمت')}</span><b>{rs(level?.value ?? 0)}</b></div>
        <div className="fact"><span>{t('Used per day', 'روزانہ استعمال')}</span><b>{qtyText(level?.perDay ?? 0, item.unit)}</b></div>
        <div className="fact"><span>{t('Last counted', 'آخری گنتی')}</span><b>{level?.lastCount ? new Date(level.lastCount.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : '–'}</b></div>
        <div className="fact"><span>{t('Warn below', 'حد')}</span><b>{qtyText(item.par, item.unit)}</b></div>
      </div>
      <div className="row-btns">
        {item.batch ? <button className="btn primary" onClick={() => onAction('batch')}><Icon name="cooking-pot" size={18} /> {t('Cooked a batch', 'بیچ پکایا')}</button>
          : <button className="btn primary" onClick={() => onAction('buy')}><Icon name="shopping-cart" size={18} /> {t('Bought', 'خریدا')}</button>}
        <button className="btn" onClick={() => onAction('waste')}><Icon name="trash" size={18} /> {t('Wasted', 'ضائع')}</button>
        <button className="btn" onClick={() => { onClose(); open({ name: 'stockItem', id: item.id }); }}><Icon name="pencil-simple" size={18} /> {t('Edit', 'تبدیل')}</button>
      </div>
    </Sheet>
  );
}

/* ───────────── Entering moves ───────────── */

function useMoveBase() {
  const shop = useApp((s) => s.shop)!;
  const cashier = useApp((s) => s.cashier);
  return () => {
    const at = Date.now();
    return { at, day: businessDay(at, shop.dayStartHour), by: cashier || undefined };
  };
}

function StockSelect({ value, onChange, filter }: { value: string; onChange: (id: string) => void; filter?: (s: StockItem) => boolean }) {
  const stock = useApp((s) => s.stock);
  const lang = useApp((s) => s.lang);
  const t = useT();
  return (
    <select className="input" value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{t('Choose…', 'منتخب کریں…')}</option>
      {stock.filter(filter ?? (() => true)).map((s) => (
        <option key={s.id} value={s.id}>{lang === 'ur' ? s.nameUr || s.nameEn : lang === 'both' ? `${s.nameEn} – ${s.nameUr}` : s.nameEn} ({UNITS[s.unit].en})</option>
      ))}
    </select>
  );
}

const numIn = (v: string) => {
  const n = parseFloat(v.replace(/[^\d.]/g, ''));
  return Number.isFinite(n) ? n : 0;
};

function BuySheet({ onClose, first }: { onClose: () => void; first?: string }) {
  const addMoves = useApp((s) => s.addMoves);
  const stock = useApp((s) => s.stock);
  const costs = useApp((s) => s.costs);
  const base = useMoveBase();
  const t = useT();
  const [supplier, setSupplier] = useState('');
  const [payMode, setPayMode] = useState<'paid' | 'part' | 'later'>('paid');
  const [partPaid, setPartPaid] = useState('');
  const later = payMode !== 'paid';
  const suppliers = useApp((s) => s.parties).filter((p) => p.kind === 'supplier');
  const [rows, setRows] = useState([{ stockId: first ?? '', qty: '', cost: '' }]);
  const set = (i: number, p: Partial<(typeof rows)[number]>) => setRows(rows.map((r, j) => (j === i ? { ...r, ...p } : r)));
  const ok = rows.filter((r) => r.stockId && numIn(r.qty) > 0 && numIn(r.cost) >= 0);
  const total = ok.reduce((s, r) => s + numIn(r.cost), 0);
  const paidNow = payMode === 'part' ? Math.min(Math.round(total), Math.round(numIn(partPaid))) : 0;
  const owed = Math.round(total) - paidNow;
  const save = async () => {
    const b = base();
    const group = newId();
    await addMoves(ok.map((r) => ({ id: newId(), updatedAt: b.at, ...b, group, stockId: r.stockId, type: 'buy', qty: numIn(r.qty), cost: Math.round(numIn(r.cost)), ...(supplier.trim() ? { supplier: supplier.trim() } : {}) })));
    // Pay later: the bill goes on the supplier's khata.
    if (later && supplier.trim() && owed > 0) {
      const app = useApp.getState();
      const name = supplier.trim();
      const party = suppliers.find((p) => p.name.toLowerCase() === name.toLowerCase()) ?? (await app.saveParty({ kind: 'supplier', name }));
      const what = ok.map((r) => stock.find((x) => x.id === r.stockId)?.nameEn).filter(Boolean).join(', ');
      await app.addLedger({ partyId: party.id, type: 'udhar', amount: owed, moveGroup: group, note: (paidNow ? `${what} (bill ${rs(total)}, paid ${rs(paidNow)})` : what).slice(0, 60) });
    }
    useApp.getState().say(later ? t(`Saved – ${rs(owed)} on ${supplier.trim()}'s khata`, `محفوظ – ${rs(owed)} ادھار`) : t(`Saved – ${rs(total)} of stock`, `محفوظ – ${rs(total)}`));
    onClose();
  };
  return (
    <Sheet open onClose={onClose} tall title={<L en="Stock came in" ur="مال آیا" />} foot={<button className="btn primary block" disabled={!ok.length || (later && !supplier.trim()) || (payMode === 'part' && (paidNow <= 0 || owed <= 0))} onClick={save}>{t('Save', 'محفوظ کریں')} · {rs(total)}</button>}>
      <label className="fl"><span className="lab">{t('Supplier (optional)', 'سپلائر')}</span><input className="input" list="supplier-names" value={supplier} onChange={(e) => setSupplier(e.target.value)} placeholder={t('e.g. Chicken wala', 'مثلاً چکن والا')} /></label>
      <datalist id="supplier-names">{suppliers.map((p) => <option key={p.id} value={p.name} />)}</datalist>
      <Seg value={payMode} onChange={setPayMode} className="full" options={[
        { value: 'paid', label: t('Paid all', 'پورے دیے'), icon: 'money' },
        { value: 'part', label: t('Paid part', 'کچھ دیے') },
        { value: 'later', label: t('All udhar', 'سب ادھار'), icon: 'notebook' },
      ]} />
      {payMode === 'part' && (
        <div className="paidnow">
          <label className="fl"><span className="lab">{t('Paid now (Rs)', 'ابھی دیے')}</span><input className="input num" inputMode="numeric" value={partPaid} onChange={(e) => setPartPaid(e.target.value.replace(/\D/g, ''))} placeholder="Rs" /></label>
          {total > 0 && <div className="pn-sum"><span>{t('Paid now', 'ابھی دیے')} <b className="num">{rs(paidNow)}</b></span><span>{t('On khata', 'کھاتے میں')} <b className="num neg">{rs(owed)}</b></span></div>}
        </div>
      )}
      {later && !supplier.trim() && <p className="small err">{t('Write the supplier\u2019s name – the udhar goes on their khata.', 'سپلائر کا نام لکھیں – ادھار اس کے کھاتے میں جائے گا۔')}</p>}
      {rows.map((r, i) => {
        const s = stock.find((x) => x.id === r.stockId);
        const per = numIn(r.qty) > 0 ? numIn(r.cost) / numIn(r.qty) : 0;
        const usual = s ? costs[s.id] ?? 0 : 0;
        return (
          <div key={i} className="buyrow">
            <StockSelect value={r.stockId} onChange={(id) => set(i, { stockId: id })} filter={(x) => !x.batch} />
            <div className="two-in">
              <label className="fl"><span className="lab">{t('Quantity', 'مقدار')} {s ? `(${UNITS[s.unit].en})` : ''}</span><input className="input" inputMode="decimal" value={r.qty} onChange={(e) => set(i, { qty: e.target.value })} /></label>
              <label className="fl"><span className="lab">{payMode === 'paid' ? t('Total paid (Rs)', 'کل رقم') : t('Bill total (Rs)', 'بل کی کل رقم')}</span><input className="input" inputMode="numeric" value={r.cost} onChange={(e) => set(i, { cost: e.target.value })} /></label>
            </div>
            {s && per > 0 && (
              <p className={`small ${usual && per > usual * 1.15 ? 'err' : 'muted'}`}>
                = {rs(per)}/{UNITS[s.unit].en}{usual ? ` · ${t('usual', 'عام')} ${rs(usual)}` : ''}{usual && per > usual * 1.15 ? ` – ${t('price went up', 'قیمت بڑھ گئی')} ${Math.round((per / usual - 1) * 100)}%` : ''}
              </p>
            )}
          </div>
        );
      })}
      <button className="btn2" onClick={() => setRows([...rows, { stockId: '', qty: '', cost: '' }])}><Icon name="plus" size={16} /> {t('Another item on this bill', 'ایک اور آئٹم')}</button>
    </Sheet>
  );
}

const REASONS: [string, string][] = [['Spoiled', 'خراب'], ['Burnt', 'جل گیا'], ['Dropped', 'گر گیا'], ['Left over', 'بچ گیا'], ['Staff meal', 'اسٹاف کھانا'], ['Wrong order', 'غلط آرڈر']];

function WasteSheet({ onClose, first }: { onClose: () => void; first?: string }) {
  const addMoves = useApp((s) => s.addMoves);
  const stock = useApp((s) => s.stock);
  const items = useApp((s) => s.items);
  const groups = useApp((s) => s.optionGroups);
  const costs = useApp((s) => s.costs);
  const base = useMoveBase();
  const t = useT();
  const [mode, setMode] = useState<'stock' | 'item'>('stock');
  const [stockId, setStockId] = useState(first ?? '');
  const [itemKey, setItemKey] = useState('');
  const [qty, setQty] = useState('');
  const [reason, setReason] = useState('Spoiled');
  const s = stock.find((x) => x.id === stockId);
  const [itemId, sizeId] = itemKey.split('|');
  const item = items.find((x) => x.id === itemId);
  const n = numIn(qty);
  // A wasted menu item (a dropped burger) = everything in its recipe.
  const use = mode === 'item' && item ? useOf(item, sizeId, [], groups, items) : s ? { [s.id]: 1 } : {};
  const cost = Object.entries(use).reduce((a, [id, q]) => a + q * n * (costs[id] ?? 0), 0);
  const save = async () => {
    const b = base();
    const group = newId();
    const note = mode === 'item' && item ? `${reason} – ${n} × ${item.nameEn}` : reason;
    await addMoves(Object.entries(use).map(([id, q]) => ({ id: newId(), updatedAt: b.at, ...b, group, stockId: id, type: 'waste' as const, qty: Math.round(q * n * 1000) / 1000, note })));
    useApp.getState().say(t(`Waste saved (${rs(cost)})`, `ضائع درج (${rs(cost)})`));
    onClose();
  };
  return (
    <Sheet open onClose={onClose} title={<L en="Thrown away" ur="ضائع ہوا" />} foot={<button className="btn primary block" disabled={!n || !Object.keys(use).length} onClick={save}>{t('Save', 'محفوظ کریں')} · {rs(cost)}</button>}>
      <Seg value={mode} onChange={setMode} className="full" options={[{ value: 'stock', label: t('Stock item', 'اسٹاک آئٹم') }, { value: 'item', label: t('Menu item (made)', 'مینو آئٹم') }]} />
      {mode === 'stock' ? (
        <StockSelect value={stockId} onChange={setStockId} />
      ) : (
        <select className="input" value={itemKey} onChange={(e) => setItemKey(e.target.value)}>
          <option value="">{t('Choose…', 'منتخب کریں…')}</option>
          {items.filter((i) => i.sizes.some((z) => z.recipe?.length)).flatMap((i) => i.sizes.map((z) => <option key={`${i.id}|${z.id}`} value={`${i.id}|${z.id}`}>{i.nameEn}{z.nameEn ? ` (${z.nameEn})` : ''}</option>))}
        </select>
      )}
      <label className="fl"><span className="lab">{t('How much', 'کتنا')} {mode === 'stock' && s ? `(${UNITS[s.unit].en})` : mode === 'item' ? t('(pieces)', '(عدد)') : ''}</span><input className="input" inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value)} autoFocus /></label>
      <div className="chips">{REASONS.map(([en, ur]) => <button key={en} className={`chip sm ${reason === en ? 'on' : ''}`} onClick={() => setReason(en)}><L en={en} ur={ur} /></button>)}</div>
    </Sheet>
  );
}

function BatchSheet({ onClose, first }: { onClose: () => void; first?: string }) {
  const addMoves = useApp((s) => s.addMoves);
  const stock = useApp((s) => s.stock);
  const costs = useApp((s) => s.costs);
  const base = useMoveBase();
  const t = useT();
  const batchItems = stock.filter((s) => s.batch);
  const [id, setId] = useState(first ?? batchItems[0]?.id ?? '');
  const [n, setN] = useState('1');
  const item = stock.find((s) => s.id === id);
  const k = numIn(n);
  const save = async () => {
    if (!item) return;
    const ms = batchMoves(item, k, base(), newId);
    await addMoves(ms);
    useApp.getState().say(t(`${qtyText(item.batch!.yield * k, item.unit)} ready`, `${qtyText(item.batch!.yield * k, item.unit)} تیار`));
    onClose();
  };
  return (
    <Sheet open onClose={onClose} title={<L en="Cooked a batch" ur="بیچ پکایا" />} foot={<button className="btn primary block" disabled={!item || !k} onClick={save}>{t('Save', 'محفوظ کریں')}</button>}>
      <div className="chips">{batchItems.map((s) => <button key={s.id} className={`chip ${id === s.id ? 'on' : ''}`} onClick={() => setId(s.id)}><L en={s.nameEn} ur={s.nameUr} /></button>)}</div>
      <label className="fl"><span className="lab">{t('How many batches (pots)', 'کتنے بیچ')}</span><input className="input" inputMode="decimal" value={n} onChange={(e) => setN(e.target.value)} /></label>
      {item?.batch && (
        <div className="icard flat">
          <b>{t('Makes', 'بنے گا')}: {qtyText(item.batch.yield * k, item.unit)}</b>
          {item.batch.recipe.map((r) => {
            const s = stock.find((x) => x.id === r.stockId);
            return s ? <div key={r.stockId} className="kv"><span><L en={s.nameEn} ur={s.nameUr} /></span><span>− {qtyText(r.qty * k, s.unit)} · {rs(r.qty * k * (costs[s.id] ?? 0))}</span></div> : null;
          })}
          <p className="muted small">{t('Cost per', 'فی')} {UNITS[item.unit].en}: {rs(costs[item.id] ?? 0)}</p>
        </div>
      )}
    </Sheet>
  );
}

/* ───────────── Count screen ───────────── */

export function CountScreen() {
  const stock = useApp((s) => s.stock);
  const costs = useApp((s) => s.costs);
  const addMoves = useApp((s) => s.addMoves);
  const back = useApp((s) => s.back);
  const base = useMoveBase();
  const t = useT();
  const { levels } = useStockLevels();
  const [freq, setFreq] = useState<'daily' | 'weekly' | 'all'>('daily');
  const [vals, setVals] = useState<Record<string, string>>({});
  const rows = stock.filter((s) => freq === 'all' || s.count === freq || (freq === 'weekly' && s.count === 'monthly'));
  const entered = Object.entries(vals).filter(([, v]) => v.trim() !== '');
  const diffValue = entered.reduce((a, [id, v]) => a + (numIn(v) - (levels[id]?.onHand ?? 0)) * (costs[id] ?? 0), 0);
  const save = async () => {
    const b = base();
    const group = newId();
    await addMoves(entered.map(([id, v]) => ({ id: newId(), updatedAt: b.at, ...b, group, stockId: id, type: 'count' as const, qty: numIn(v), expected: Math.round((levels[id]?.onHand ?? 0) * 1000) / 1000 })));
    useApp.getState().say(t(`Count saved (${entered.length} items)`, `گنتی محفوظ (${entered.length})`));
    back();
  };
  return (
    <Page title={t('Count the stock', 'اسٹاک گنیں')} footer={
      <button className="btn primary block" disabled={!entered.length} onClick={save}>
        {t('Save count', 'گنتی محفوظ کریں')} ({entered.length}){entered.length ? ` · ${diffValue < 0 ? t('missing', 'کمی') : t('extra', 'زیادہ')} ${rs(Math.abs(diffValue))}` : ''}
      </button>
    }>
      <p className="muted small pad">{t('Count what is really on the shelf and type it. Leave items you didn’t count empty. The app shows what it expected from sales and purchases.', 'شیلف پر جو اصل میں ہے وہ گن کر لکھیں۔')}</p>
      <Seg value={freq} onChange={setFreq} className="full" options={[{ value: 'daily', label: t('Daily items', 'روزانہ') }, { value: 'weekly', label: t('Weekly items', 'ہفتہ وار') }, { value: 'all', label: t('All', 'سب') }]} />
      <div className="grp-card">
        {rows.map((s) => {
          const exp = levels[s.id]?.onHand ?? 0;
          const v = vals[s.id] ?? '';
          const d = v.trim() === '' ? null : numIn(v) - exp;
          const u = recipeUnit(s.unit);
          return (
            <div key={s.id} className="strow count">
              <div className="mid">
                <L en={s.nameEn} ur={s.nameUr} className="nm" />
                <span className="muted small">{t('Expected', 'متوقع')} {qtyText(exp, s.unit)}{d !== null && Math.abs(d) > 0.0005 ? ` · ${d < 0 ? '' : '+'}${qtyText(d, s.unit)} (${rs(d * (costs[s.id] ?? 0))})` : ''}</span>
              </div>
              <input className={`input cnt ${d !== null && d < -0.0005 ? 'neg' : ''}`} inputMode="decimal" placeholder={UNITS[s.unit].en} value={v} onChange={(e) => setVals({ ...vals, [s.id]: e.target.value })} aria-label={`${s.nameEn} counted in ${UNITS[s.unit].en}`} />
              <span className="muted small unit">{UNITS[s.unit].en}{u.per > 1 ? '' : ''}</span>
            </div>
          );
        })}
      </div>
    </Page>
  );
}

/* ───────────── Stock item editor + recipe editor ───────────── */

export function RecipeEditor({ value, onChange, title }: { value: { stockId: string; qty: number }[]; onChange: (v: { stockId: string; qty: number }[]) => void; title?: string }) {
  const stock = useApp((s) => s.stock);
  const costs = useApp((s) => s.costs);
  const t = useT();
  const total = value.reduce((a, r) => a + r.qty * (costs[r.stockId] ?? 0), 0);
  return (
    <div className="recipe">
      {title && <div className="recipe-h">{title}</div>}
      {value.map((r, i) => {
        const s = stock.find((x) => x.id === r.stockId);
        const u = s ? recipeUnit(s.unit) : null;
        return (
          <div key={i} className="rrow">
            <StockSelect value={r.stockId} onChange={(id) => onChange(value.map((x, j) => (j === i ? { ...x, stockId: id } : x)))} />
            <input className="input q" inputMode="decimal" value={s ? String(toRecipeInput(r.qty, s.unit)) : String(r.qty)}
              onChange={(e) => onChange(value.map((x, j) => (j === i ? { ...x, qty: s ? fromRecipeInput(numIn(e.target.value), s.unit) : numIn(e.target.value) } : x)))} aria-label="Amount" />
            <span className="muted small u">{u?.en}</span>
            <span className="muted small c">{rs(r.qty * (costs[r.stockId] ?? 0))}</span>
            <button className="iconbtn" onClick={() => onChange(value.filter((_, j) => j !== i))} aria-label="Remove"><Icon name="x" size={16} /></button>
          </div>
        );
      })}
      <div className="rfoot">
        <button className="btn2 sm" onClick={() => onChange([...value, { stockId: '', qty: 0 }])}><Icon name="plus" size={15} /> {t('Add stock', 'اسٹاک شامل کریں')}</button>
        <span className="muted small">{t('Cost', 'لاگت')}: <b>{rs(total)}</b></span>
      </div>
    </div>
  );
}

const GROUPS = ['Meat', 'Bakery', 'Dairy', 'Frozen', 'Vegetables', 'Oil & spices', 'Sauces', 'Dry goods', 'Drinks', 'Packaging', 'Made here', 'Other'];

export function StockItemEditor({ id }: { id?: string }) {
  const stock = useApp((s) => s.stock);
  const saveDocs = useApp((s) => s.saveDocs);
  const back = useApp((s) => s.back);
  const t = useT();
  const old = stock.find((s) => s.id === id);
  const [f, setF] = useState<StockItem>(
    old ?? { id: newId(), updatedAt: 0, nameEn: '', nameUr: '', unit: 'kg', group: 'Meat', par: 0, costHint: 0, count: 'weekly', sort: stock.length + 1 },
  );
  const [isBatch, setIsBatch] = useState(!!old?.batch);
  const save = async () => {
    const doc: StockItem = { ...f, nameEn: f.nameEn.trim(), nameUr: f.nameUr.trim(), ...(isBatch ? { batch: { yield: f.batch?.yield || 1, recipe: (f.batch?.recipe ?? []).filter((r) => r.stockId && r.qty > 0) } } : { batch: undefined }) };
    await saveDocs('stock', [doc]);
    back();
  };
  return (
    <Page title={old ? t('Edit stock item', 'اسٹاک آئٹم') : t('New stock item', 'نیا اسٹاک آئٹم')} footer={<button className="btn primary block" disabled={!f.nameEn.trim()} onClick={save}>{t('Save', 'محفوظ کریں')}</button>}>
      <div className="form">
        <label className="fl"><span className="lab">Name (English)</span><input className="input" value={f.nameEn} onChange={(e) => setF({ ...f, nameEn: e.target.value })} /></label>
        <label className="fl"><span className="lab">نام (اردو)</span><input className="input ur-input" dir="rtl" value={f.nameUr} onChange={(e) => setF({ ...f, nameUr: e.target.value })} /></label>
        <div className="two-in">
          <label className="fl"><span className="lab">{t('Unit', 'یونٹ')}</span>
            <select className="input" value={f.unit} onChange={(e) => setF({ ...f, unit: e.target.value as StockItem['unit'] })}>{Object.entries(UNITS).map(([k, u]) => <option key={k} value={k}>{u.en}</option>)}</select></label>
          <label className="fl"><span className="lab">{t('Group', 'گروپ')}</span>
            <select className="input" value={f.group} onChange={(e) => setF({ ...f, group: e.target.value })}>{GROUPS.map((g) => <option key={g}>{g}</option>)}</select></label>
        </div>
        <div className="two-in">
          <label className="fl"><span className="lab">{t('Warn when below', 'اس سے کم ہو تو بتائیں')} ({UNITS[f.unit].en})</span><input className="input" inputMode="decimal" value={f.par || ''} onChange={(e) => setF({ ...f, par: numIn(e.target.value) })} /></label>
          <label className="fl"><span className="lab">{t('Starting price per', 'ابتدائی قیمت فی')} {UNITS[f.unit].en}</span><input className="input" inputMode="numeric" value={f.costHint || ''} onChange={(e) => setF({ ...f, costHint: numIn(e.target.value) })} /></label>
        </div>
        <p className="muted small">{t('The starting price is used until you enter the first purchase; then the real price you paid is used.', 'پہلی خریداری کے بعد اصل قیمت استعمال ہوگی۔')}</p>
        <label className="fl"><span className="lab">{t('Count it', 'گنتی')}</span>
          <Seg value={f.count} onChange={(count) => setF({ ...f, count })} className="full" options={[{ value: 'daily', label: t('Daily', 'روزانہ') }, { value: 'weekly', label: t('Weekly', 'ہفتہ وار') }, { value: 'monthly', label: t('Monthly', 'ماہانہ') }]} /></label>
        <label className="tog-row"><input type="checkbox" checked={isBatch} onChange={(e) => setIsBatch(e.target.checked)} /> {t('Made here in batches (chai pot, chana, dough, sauce)', 'یہاں بیچ میں بنتا ہے')}</label>
        {isBatch && (
          <>
            <label className="fl"><span className="lab">{t('One batch makes', 'ایک بیچ سے بنتا ہے')} ({UNITS[f.unit].en})</span><input className="input" inputMode="decimal" value={f.batch?.yield || ''} onChange={(e) => setF({ ...f, batch: { recipe: f.batch?.recipe ?? [], yield: numIn(e.target.value) } })} /></label>
            <RecipeEditor title={t('One batch uses', 'ایک بیچ میں لگتا ہے')} value={f.batch?.recipe ?? []} onChange={(recipe) => setF({ ...f, batch: { yield: f.batch?.yield ?? 1, recipe } })} />
          </>
        )}
      </div>
    </Page>
  );
}

/* ───────────── How stock works (for the shop, in plain words) ───────────── */

const HELP: { icon: Parameters<typeof Icon>[0]['name']; en: [string, string]; ur: [string, string] }[] = [
  { icon: 'shopping-cart', en: ['When stock comes in → "Stock came in"', 'Write what came and what you paid (e.g. 10 kg chicken, Rs 6,500). If you will pay later, choose "Pay later" – it goes on the supplier’s udhar khata.'], ur: ['مال آئے تو ← "مال آیا"', 'لکھیں کیا آیا اور کتنے کا (مثلاً 10 کلو چکن، 6500 روپے)۔ اگر پیسے بعد میں دینے ہیں تو "بعد میں (ادھار)" چنیں – سپلائر کے کھاتے میں چلا جائے گا۔'] },
  { icon: 'receipt', en: ['Every sale takes stock out by itself', 'Nothing to do. Each menu item knows what it uses (its recipe): a Zinger takes 1 bun and 120 g chicken. Sell 20 → 20 buns and 2.4 kg chicken go out.'], ur: ['ہر سیل خود ہی مال کم کرتی ہے', 'آپ کو کچھ نہیں کرنا۔ ہر آئٹم کو پتہ ہے اس میں کیا لگتا ہے: ایک زنگر میں 1 بن اور 120 گرام چکن۔ 20 بکے ← 20 بن اور 2.4 کلو چکن کم۔'] },
  { icon: 'cooking-pot', en: ['Cooked a pot → "Cooked a pot"', 'Biryani, pulao, chai, chana: tap it when a pot is made. Rice, chicken and oil go out; ready plates come in. Each plate sold takes one out.'], ur: ['دیگ پکائی ← "دیگ پکائی"', 'بریانی، پلاؤ، چائے، چنے: دیگ بنے تو دبائیں۔ چاول، چکن، تیل کم ہوں گے اور تیار پلیٹیں بڑھ جائیں گی۔ ہر پلیٹ بکنے پر ایک کم۔'] },
  { icon: 'trash', en: ['Something thrown away → "Thrown away"', 'Spoiled, burnt, dropped or eaten by staff. Write it so the count matches and you see what waste costs.'], ur: ['کچھ ضائع ہوا ← "ضائع ہوا"', 'خراب ہوا، جل گیا، گر گیا یا اسٹاف نے کھایا۔ لکھ دیں تاکہ گنتی درست رہے اور پتہ چلے کہ ضائع کتنے کا ہوا۔'] },
  { icon: 'clipboard-text', en: ['Check & count – the important one', 'Meat, cheese and yogurt every night; the rest once a week. Write what is really there. The app shows the difference in kg and in rupees. A big "missing" every day means too much in each plate, waste nobody wrote, or theft.'], ur: ['گنتی – سب سے ضروری', 'گوشت، چیز اور دہی ہر رات، باقی ہفتے میں ایک بار۔ جو اصل میں موجود ہے وہ لکھیں۔ ایپ فرق کلو اور روپے میں دکھائے گی۔ اگر روز "کم" آئے تو یا پلیٹ میں زیادہ جا رہا ہے، یا ضائع لکھا نہیں گیا، یا چوری۔'] },
];

export function StockHelpScreen() {
  const t = useT();
  const open = useApp((s) => s.open);
  return (
    <Page title="How stock works" ur="اسٹاک کیسے کام کرتا ہے">
      <div className="help-card">
        <div className="tank">
          <div className="tk"><i /></div>
          <div className="tx">
            {t('Think of each stock item as a tank. "Stock came in" fills it. Sales, cooking and waste empty it – the app does the maths. "Count" is looking inside the tank: if it has less than the app says, something went missing.',
              'ہر چیز کو ایک ٹنکی سمجھیں۔ "مال آیا" اسے بھرتا ہے۔ سیل، پکانا اور ضائع اسے خالی کرتے ہیں – حساب ایپ کرتی ہے۔ "گنتی" ٹنکی میں جھانکنا ہے: اگر ایپ کے حساب سے کم ہو تو کچھ غائب ہوا۔')}
          </div>
        </div>
      </div>
      <div className="help-card">
        {HELP.map((h, i) => (
          <div key={i} className="help-step">
            <span className="n"><Icon name={h.icon} size={18} /></span>
            <div>
              <b>{t(h.en[0], h.ur[0])}</b>
              <p>{t(h.en[1], h.ur[1])}</p>
            </div>
          </div>
        ))}
      </div>
      <div className="help-card">
        <div className="help-step">
          <span className="n"><Icon name="coins" size={18} /></span>
          <div>
            <b>{t('Why bother? Profit.', 'فائدہ؟ منافع کا پتہ۔')}</b>
            <p>{t('Because the app knows what each plate uses and what you paid for it, Sales can show what you really kept from every item – and which items earn the most.',
              'کیونکہ ایپ کو پتہ ہے ہر پلیٹ میں کیا لگا اور وہ کتنے کا آیا، اس لیے سیل والے حصے میں ہر آئٹم کی اصل بچت نظر آتی ہے – اور کون سا آئٹم سب سے زیادہ کماتا ہے۔')}</p>
          </div>
        </div>
        <div className="help-step">
          <span className="n"><Icon name="notebook" size={18} /></span>
          <div>
            <b>{t('Udhar', 'ادھار')}</b>
            <p>{t('Customers: at checkout choose "Udhar" and the customer. Suppliers: "Stock came in" → "Pay later". Everything is in one khata with reminders.',
              'گاہک: آرڈر پر "ادھار" اور گاہک کا نام چنیں۔ سپلائر: "مال آیا" ← "بعد میں (ادھار)"۔ سب کچھ ایک کھاتے میں، یاد دہانی کے ساتھ۔')}</p>
          </div>
        </div>
        <div className="help-step">
          <span className="n"><Icon name="lightbulb" size={18} /></span>
          <div>
            <b>{t('Start small', 'تھوڑے سے شروع کریں')}</b>
            <p>{t('Week 1: just enter what comes in and count meat at night. Week 2: add waste. Recipes can be fixed any time in Menu → item → "What one uses".',
              'پہلا ہفتہ: صرف مال آیا لکھیں اور رات کو گوشت گنیں۔ دوسرا ہفتہ: ضائع بھی لکھیں۔ ریسیپی کسی بھی وقت مینو ← آئٹم میں ٹھیک ہو سکتی ہے۔')}</p>
          </div>
        </div>
      </div>
      <button className="btn primary block" onClick={() => open({ name: 'count' })}><Icon name="clipboard-text" size={18} /> {t('Do a count now', 'ابھی گنتی کریں')}</button>
    </Page>
  );
}
