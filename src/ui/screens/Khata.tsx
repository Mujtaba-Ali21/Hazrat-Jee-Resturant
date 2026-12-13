/**
 * Udhar (khata) – who owes the shop, and whom the shop owes.
 *
 *   Customers: food given on udhar at checkout (Pay → Udhar) shows up here by itself.
 *              "Received" when they pay back (all or part). WhatsApp reminder.
 *   Suppliers: stock bought on udhar (Stock → Bought → "Pay later") shows up here.
 *              "Paid" when the shop pays them.
 *
 * Nothing is ever edited: a mistake is fixed with a new line.
 */
import { useMemo, useState } from 'react';
import { balances, reminderText, waNumber, type KhataRow } from '../../core/khata';
import type { LedgerEntry, Party, PayMethod } from '../../core/types';
import { useApp } from '../../state/app';
import { L, Page, rs, Seg, useT } from '../components/bits';
import { Icon } from '../components/Icon';
import { Sheet } from '../components/Sheet';

const days = (ms: number) => Math.floor((Date.now() - ms) / 86_400_000);
const owedFor = (d: number, t: (en: string, ur?: string) => string) =>
  d <= 0 ? t('owed since today', 'آج سے باقی') : d === 1 ? t('owed since yesterday', 'کل سے باقی') : `${t('owed for', 'باقی از')} ${d} ${t('days', 'دن')}`;

/* ───────────────────────────── The khata list ───────────────────────────── */

export function KhataScreen({ kind: first = 'customer' }: { kind?: 'customer' | 'supplier' }) {
  const parties = useApp((s) => s.parties);
  const ledger = useApp((s) => s.ledger);
  const open = useApp((s) => s.open);
  const t = useT();
  // Customers' udhar (from orders) and suppliers' udhar (from stock) are two separate books.
  const kind = first;
  const [q, setQ] = useState('');
  const [adding, setAdding] = useState(false);
  const rows = useMemo(() => balances(parties.filter((p) => p.kind === kind), ledger), [parties, ledger, kind]);
  const ql = q.trim().toLowerCase();
  const shown = rows.filter((r) => !ql || `${r.party.name} ${r.party.phone ?? ''}`.toLowerCase().includes(ql));
  const total = rows.reduce((s, r) => s + Math.max(0, r.balance), 0);
  const owing = rows.filter((r) => r.balance > 0).length;

  return (
    <Page title={kind === 'customer' ? 'Customer udhar' : 'Supplier udhar'} ur={kind === 'customer' ? 'گاہکوں کا ادھار' : 'سپلائرز کا ادھار'} className="khata" right={<button className="btn2 sm" onClick={() => setAdding(true)}><Icon name="plus" size={16} /> {t('Add', 'نیا')}</button>}>

      <div className={`khata-hero ${kind}`}>
        <span className="kh-l">{kind === 'customer' ? t('Customers owe you', 'گاہکوں پر آپ کا ادھار') : t('You owe suppliers', 'آپ نے سپلائرز کو دینا ہے')}</span>
        <span className="kh-v num">{rs(total)}</span>
        <span className="kh-s">{owing} {kind === 'customer' ? t(owing === 1 ? 'person still owes' : 'people still owe', 'لوگوں پر باقی ہے') : t(owing === 1 ? 'supplier to pay' : 'suppliers to pay', 'سپلائرز کو دینا ہے')}</span>
      </div>

      {rows.length > 4 && <input className="input search" placeholder={t('Search name or phone…', 'نام یا فون سے تلاش…')} value={q} onChange={(e) => setQ(e.target.value)} />}

      {rows.length === 0 && (
        <div className="empty small">
          <Icon name="notebook" size={34} />
          <b>{kind === 'customer' ? t('No udhar yet', 'ابھی کوئی ادھار نہیں') : t('No suppliers yet', 'ابھی کوئی سپلائر نہیں')}</b>
          <span>{kind === 'customer'
            ? t('At checkout choose "Udhar" – the customer is added here by itself.', 'آرڈر پر "ادھار" چنیں – گاہک خود یہاں آ جائے گا۔')
            : t('In Stock → Bought, choose "Pay later" – the supplier is added here.', 'اسٹاک ← خریدا میں "بعد میں دیں گے" چنیں – سپلائر یہاں آ جائے گا۔')}</span>
        </div>
      )}

      <div className="grp-card">
        {shown.map((r) => (
          <button key={r.party.id} className="krow" onClick={() => open({ name: 'party', id: r.party.id })}>
            <span className="av">{r.party.name.slice(0, 1).toUpperCase()}</span>
            <span className="mid">
              <b className="nm">{r.party.name}</b>
              <span className="muted small">
                {r.party.phone && <span className="num">{r.party.phone}</span>}
                {r.party.phone && r.oldestOpenAt ? ' · ' : ''}
                {r.oldestOpenAt && r.balance > 0 ? owedFor(days(r.oldestOpenAt), t) : ''}
                {r.balance <= 0 && t('all clear', 'حساب صاف')}
              </span>
            </span>
            <b className={`kbal num ${r.balance > 0 ? 'due' : 'clear'}`}>{rs(r.balance)}</b>
            <Icon name="caret-right" size={16} className="chev" />
          </button>
        ))}
      </div>

      <p className="muted small pad">
        {kind === 'customer'
          ? t('Udhar is a sale: it counts in Sales on the day the food went out. The money counts as received when it comes back.',
              'ادھار بھی سیل ہے: کھانا جس دن گیا اسی دن سیل میں گنا جاتا ہے۔ پیسے واپس آنے پر وصول ہوتے ہیں۔')
          : t('Stock bought on udhar is added here from "Stock came in". Each payment you make brings the amount down.',
              'ادھار پر لیا مال "مال آیا" سے یہاں لکھا جاتا ہے۔ ہر ادائیگی سے رقم کم ہوتی ہے۔')}
      </p>

      <PartySheet open={adding} kind={kind} onClose={() => setAdding(false)} onSaved={(p) => open({ name: 'party', id: p.id })} />
    </Page>
  );
}

/* ───────────────────────────── One person's khata ───────────────────────────── */

export function PartyScreen({ id }: { id: string }) {
  const party = useApp((s) => s.parties.find((p) => p.id === id));
  const ledger = useApp((s) => s.ledger);
  const shop = useApp((s) => s.shop);
  const t = useT();
  const [sheet, setSheet] = useState<null | 'paid' | 'udhar' | 'edit'>(null);
  if (!party) return <Page title="Khata"><p className="muted pad">{t('Not found.', 'نہیں ملا۔')}</p></Page>;
  const row = balances([party], ledger)[0];
  const lines = ledger.filter((e) => e.partyId === id).sort((a, b) => b.at - a.at);
  const cust = party.kind === 'customer';

  const remind = () => {
    const text = reminderText(shop?.nameEn ?? '', row);
    const n = waNumber(party.phone);
    window.open(`https://wa.me/${n}?text=${encodeURIComponent(text)}`, '_blank');
  };

  return (
    <Page title={party.name} className="khata" right={<button className="iconbtn" onClick={() => setSheet('edit')} aria-label="Edit"><Icon name="pencil-simple" size={19} /></button>}>
      <div className={`khata-hero ${party.kind}`}>
        <span className="kh-l">{cust ? t('Still owes you', 'ابھی باقی ہے') : t('You still owe', 'آپ نے ابھی دینا ہے')}</span>
        <span className="kh-v num">{rs(row.balance)}</span>
        <span className="kh-s">
          {t('Udhar', 'ادھار')} {rs(row.udhar)} · {cust ? t('paid back', 'واپس آیا') : t('paid', 'دیا')} {rs(row.paid)}
          {party.limit ? ` · ${t('limit', 'حد')} ${rs(party.limit)}` : ''}
        </span>
      </div>

      <div className="acts3">
        <button className="act good" onClick={() => setSheet('paid')}>
          <Icon name="hand-coins" size={24} />
          <L en={cust ? 'Received money' : 'Paid them'} ur={cust ? 'پیسے وصول ہوئے' : 'پیسے دیے'} />
        </button>
        <button className="act" onClick={() => setSheet('udhar')}>
          <Icon name="notebook" size={24} />
          <L en="Add udhar" ur="ادھار لکھیں" />
        </button>
        {cust && party.phone && row.balance > 0 && (
          <button className="act" onClick={remind}>
            <Icon name="whatsapp-logo" size={24} />
            <L en="Remind" ur="یاد دہانی" />
          </button>
        )}
      </div>

      <div className="grp-h">{t('History', 'ریکارڈ')}</div>
      <div className="grp-card">
        {lines.length === 0 && <p className="muted pad">{t('Nothing yet.', 'ابھی کچھ نہیں۔')}</p>}
        {lines.map((e) => (
          <div key={e.id} className="lrow">
            <span className={`tag ${e.type === 'paid' ? 'k-paid' : 'k-udhar'}`}>{e.adj ? t('Change', 'تبدیلی') : e.type === 'paid' ? (cust ? t('Received', 'وصول') : t('Paid', 'دیا')) : t('Udhar', 'ادھار')}</span>
            <span className="mid">
              <span className="nm">{e.orderNo ? `${t('Order', 'آرڈر')} #${e.orderNo}` : e.note || (e.type === 'paid' ? (cust ? t('Paid back', 'واپس دیے') : t('Paid to supplier', 'سپلائر کو دیے')) : t('Udhar', 'ادھار'))}</span>
              <span className="muted small">
                {new Date(e.at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}
                {e.orderNo && e.note ? ` · ${e.note}` : ''}{e.pay && e.type === 'paid' ? ` · ${payName(e.pay, t)}` : ''}{e.by ? ` · ${e.by}` : ''}
              </span>
            </span>
            <b className={`num ${e.type === 'paid' ? 'pos' : ''}`}>{e.type === 'paid' ? '−' : '+'} {rs(e.amount)}</b>
          </div>
        ))}
      </div>

      <MoneySheet open={sheet === 'paid' || sheet === 'udhar'} type={sheet === 'udhar' ? 'udhar' : 'paid'} party={party} owed={row.balance} onClose={() => setSheet(null)} />
      <PartySheet open={sheet === 'edit'} kind={party.kind} party={party} onClose={() => setSheet(null)} />
    </Page>
  );
}

function payName(p: LedgerEntry['pay'], t: ReturnType<typeof useT>): string {
  return { cash: t('Cash', 'کیش'), online: t('Online', 'آن لائن'), jazzcash: t('Online', 'آن لائن'), easypaisa: t('Online', 'آن لائن'), card: t('Card', 'کارڈ') }[p ?? 'cash'];
}

/** Received / paid / extra udhar for one khata. */
function MoneySheet({ open, type, party, owed, onClose }: { open: boolean; type: 'paid' | 'udhar'; party: Party; owed: number; onClose: () => void }) {
  const addLedger = useApp((s) => s.addLedger);
  const say = useApp((s) => s.say);
  const t = useT();
  const [amt, setAmt] = useState('');
  const [note, setNote] = useState('');
  const [pay, setPay] = useState<Exclude<PayMethod, 'udhar'>>('cash');
  const n = Math.round(Number(amt) || 0);
  const cust = party.kind === 'customer';
  const save = async () => {
    if (n <= 0) return;
    await addLedger({ partyId: party.id, type, amount: n, ...(type === 'paid' ? { pay } : {}), ...(note.trim() ? { note: note.trim() } : {}) });
    say(type === 'paid' ? t('Saved. Khata updated.', 'محفوظ۔ کھاتہ اپڈیٹ ہو گیا۔') : t('Udhar added.', 'ادھار لکھ دیا۔'));
    setAmt('');
    setNote('');
    onClose();
  };
  return (
    <Sheet open={open} onClose={onClose}
      title={type === 'paid' ? (cust ? 'Money received' : 'Paid to supplier') : 'Add udhar'}
      titleUr={type === 'paid' ? (cust ? 'پیسے وصول ہوئے' : 'سپلائر کو دیے') : 'ادھار لکھیں'}
      foot={<button className="bigbtn" disabled={n <= 0} onClick={save}><Icon name="check" size={24} /><span className="lbl"><b>{t('Save', 'محفوظ کریں')}</b></span><span className="amt num">{rs(n)}</span></button>}>
      <div className="sec">
        <div className="lab"><L en="Amount" ur="رقم" /></div>
        <input className="input big num" inputMode="numeric" placeholder="Rs" value={amt} onChange={(e) => setAmt(e.target.value.replace(/\D/g, ''))} autoFocus />
        {type === 'paid' && owed > 0 && (
          <div className="qchips">
            <button className="qchip" onClick={() => setAmt(String(owed))}>{t('All', 'پورا')} {rs(owed)}</button>
            {owed > 1000 && <button className="qchip" onClick={() => setAmt(String(Math.round(owed / 2)))}>{t('Half', 'آدھا')} {rs(Math.round(owed / 2))}</button>}
          </div>
        )}
      </div>
      {type === 'paid' && (
        <Seg value={pay} onChange={setPay} className="full" options={[
          { value: 'cash', label: t('Cash', 'کیش'), icon: 'money' },
          { value: 'online', label: t('Online', 'آن لائن'), icon: 'device-mobile' },
        ]} />
      )}
      <div className="sec">
        <div className="lab"><L en="Note (optional)" ur="نوٹ" /></div>
        <input className="input" value={note} maxLength={60} onChange={(e) => setNote(e.target.value)} placeholder={type === 'udhar' ? t('e.g. 2 biryani, Friday', 'مثلاً 2 بریانی') : ''} />
      </div>
    </Sheet>
  );
}

/** Add or change a customer / supplier. */
export function PartySheet({ open, kind, party, initialName, onClose, onSaved }: { open: boolean; kind: 'customer' | 'supplier'; party?: Party; initialName?: string; onClose: () => void; onSaved?: (p: Party) => void }) {
  const saveParty = useApp((s) => s.saveParty);
  const t = useT();
  const [name, setName] = useState(party?.name ?? initialName ?? '');
  const [phone, setPhone] = useState(party?.phone ?? (/^[\d\s+-]{4,}$/.test(initialName ?? '') ? initialName! : ''));
  const [limit, setLimit] = useState(party?.limit ? String(party.limit) : '');
  const save = async () => {
    if (!name.trim()) return;
    const p = await saveParty({ ...(party ?? {}), kind, name, phone: phone.trim() || undefined, limit: Number(limit) || undefined });
    onClose();
    onSaved?.(p);
  };
  return (
    <Sheet open={open} onClose={onClose} title={party ? 'Change' : kind === 'customer' ? 'New customer' : 'New supplier'} titleUr={party ? 'تبدیل کریں' : kind === 'customer' ? 'نیا گاہک' : 'نیا سپلائر'}
      foot={<button className="bigbtn" disabled={!name.trim()} onClick={save}><Icon name="check" size={24} /><span className="lbl"><b>{t('Save', 'محفوظ کریں')}</b></span></button>}>
      <div className="sec"><div className="lab"><L en="Name" ur="نام" /></div><input className="input" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} autoFocus /></div>
      <div className="sec"><div className="lab"><L en="Phone (for WhatsApp)" ur="فون" /></div><input className="input num" inputMode="tel" value={phone} maxLength={16} onChange={(e) => setPhone(e.target.value)} placeholder="03xx xxxxxxx" /></div>
      {kind === 'customer' && (
        <div className="sec">
          <div className="lab"><L en="Udhar limit (optional)" ur="ادھار کی حد" /></div>
          <input className="input num" inputMode="numeric" value={limit} onChange={(e) => setLimit(e.target.value.replace(/\D/g, ''))} placeholder={t('No limit', 'کوئی حد نہیں')} />
        </div>
      )}
    </Sheet>
  );
}

/* ───────────────────────────── At checkout ───────────────────────────── */

/** Pay → Udhar: pick the customer (or add one) and what they pay now. */
export function UdharPicker({ total }: { total: number }) {
  const parties = useApp((s) => s.parties);
  const ledger = useApp((s) => s.ledger);
  const partyId = useApp((s) => s.partyId);
  const paidNow = useApp((s) => s.paidNow);
  const paidNowPay = useApp((s) => s.paidNowPay);
  const online = useApp((s) => !!s.shop?.payMethods.some((m) => m !== 'cash' && m !== 'card' && m !== 'udhar'));
  const setUdhar = useApp((s) => s.setUdhar);
  const t = useT();
  const [q, setQ] = useState('');
  const [adding, setAdding] = useState(false);
  const rows: KhataRow[] = useMemo(() => balances(parties.filter((p) => p.kind === 'customer'), ledger), [parties, ledger]);
  const chosen = rows.find((r) => r.party.id === partyId);
  const ql = q.trim().toLowerCase();
  const list = rows.filter((r) => !ql || `${r.party.name} ${r.party.phone ?? ''}`.toLowerCase().includes(ql)).slice(0, 6);
  const after = (chosen?.balance ?? 0) + total - paidNow;
  const over = chosen?.party.limit && after > chosen.party.limit;

  return (
    <div className="sec udhar">
      <div className="lab"><L en="Udhar – whose khata?" ur="ادھار – کس کے کھاتے میں؟" /></div>
      {!chosen && <p className="muted small">{t('Pick the customer. Next you can write if they pay part of it now – the rest goes on their khata, and they can pay it back in parts later.', 'گاہک چنیں۔ پھر لکھیں اگر کچھ ابھی دے رہے ہیں – باقی کھاتے میں جائے گا اور بعد میں قسطوں میں دے سکتے ہیں۔')}</p>}
      {chosen ? (
        <div className="uchosen">
          <span className="av">{chosen.party.name.slice(0, 1).toUpperCase()}</span>
          <span className="mid">
            <b>{chosen.party.name}</b>
            <span className="muted small">{t('Owes now', 'ابھی باقی')} {rs(chosen.balance)} → <b className={over ? 'neg' : ''}>{rs(after)}</b></span>
          </span>
          <button className="textbtn" onClick={() => setUdhar(null)}>{t('Change', 'بدلیں')}</button>
        </div>
      ) : (
        <>
          <input className="input" placeholder={t('Name or phone…', 'نام یا فون…')} value={q} onChange={(e) => setQ(e.target.value)} />
          <div className="qchips uchips">
            {list.map((r) => (
              <button key={r.party.id} className="qchip" onClick={() => setUdhar(r.party.id, paidNow)}>
                {r.party.name}{r.balance > 0 && <small className="num"> {rs(r.balance)}</small>}
              </button>
            ))}
            <button className="qchip add" onClick={() => setAdding(true)}><Icon name="plus" size={14} /> {q.trim() ? `${t('Add', 'نیا')} "${q.trim()}"` : t('New customer', 'نیا گاہک')}</button>
          </div>
        </>
      )}
      {over && <div className="warnline"><Icon name="warning" size={15} /> {t('Over this customer’s udhar limit', 'اس گاہک کی ادھار حد سے زیادہ')} ({rs(chosen!.party.limit!)})</div>}
      {chosen && (
        <div className="paidnow">
          <div className="lab"><L en="Paying something now?" ur="ابھی کچھ دے رہے ہیں؟" /></div>
          <div className="qchips">
            <button className={`qchip ${!paidNow ? 'on' : ''}`} onClick={() => setUdhar(chosen.party.id, 0)}>{t('No – all udhar', 'نہیں – سب ادھار')}</button>
            <button className={`qchip ${paidNow === Math.round(total / 2) ? 'on' : ''}`} onClick={() => setUdhar(chosen.party.id, Math.round(total / 2))}>{t('Half', 'آدھا')} {rs(Math.round(total / 2))}</button>
            <input className="input num pn-in" inputMode="numeric" placeholder={t('Other Rs', 'رقم')} value={paidNow && paidNow !== Math.round(total / 2) ? paidNow : ''} onChange={(e) => setUdhar(chosen.party.id, Math.min(total, Number(e.target.value.replace(/\D/g, '')) || 0))} />
          </div>
          {paidNow > 0 && online && (
            <Seg value={paidNowPay} onChange={(v) => setUdhar(chosen.party.id, paidNow, v)} className="full pn-how" options={[
              { value: 'cash', label: t('Paid in cash', 'کیش میں'), icon: 'money' },
              { value: 'online', label: t('Paid online', 'آن لائن'), icon: 'device-mobile' },
            ]} />
          )}
          <div className="pn-sum">
            <span>{t('Paid now', 'ابھی دیے')} <b className="num">{rs(paidNow)}</b></span>
            <span>{t('On khata', 'کھاتے میں')} <b className="num neg">{rs(total - paidNow)}</b></span>
          </div>
        </div>
      )}
      <PartySheet key={q} open={adding} kind="customer" initialName={/^[\d\s+-]+$/.test(q.trim()) ? undefined : q.trim()} onClose={() => setAdding(false)} onSaved={(p) => setUdhar(p.id, paidNow)} />
    </div>
  );
}
