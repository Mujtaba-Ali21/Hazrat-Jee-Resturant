/**
 * Owner screens added for the restaurants:
 *   • Shifts     – day shift (biryani / pulao / nashta menu) and evening shift (full menu); PIN to change
 *   • Bill look  – the logo on the bill (the brand's, your own picture, or none), per-printer switch
 *   • Updates    – app updates over WiFi (see data/updates.ts)
 */
import { useMemo, useRef, useState } from 'react';
import { BRAND } from '../../brand';
import { cartTotal, defaultChoices, makeLine } from '../../core/cart';
import { DEFAULT_SHIFTS, hoursText } from '../../core/shifts';
import { buildSlips, groupLines, issueTokens } from '../../core/slips';
import type { Item, Order, Shift, ShiftSettings } from '../../core/types';
import { UPDATE_URL, supported as updatesSupported } from '../../data/updates';
import { toBlackAndWhite } from '../../printing/printer';
import { APP_VERSION, useApp } from '../../state/app';
import { L, Page, Row, Section, Seg, Switch, useT } from '../components/bits';
import { FoodImage } from '../components/Food';
import { Icon } from '../components/Icon';
import { SlipView } from '../components/SlipView';
import { ConfirmPinSheet } from './Pin';

/* ───────────────────────────── Day menu ───────────────────────────── */

const HOURS = Array.from({ length: 24 }, (_, h) => h);
const hourName = (h: number) => `${((h + 11) % 12) + 1} ${h < 12 ? 'AM' : 'PM'}`;

export function DayMenuScreen() {
  const shop = useApp((s) => s.shop)!;
  const items = useApp((s) => s.items);
  const categories = useApp((s) => s.categories);
  const saveShop = useApp((s) => s.saveShop);
  const saveDocs = useApp((s) => s.saveDocs);
  const switchShift = useApp((s) => s.switchShift);
  useApp((s) => s.shiftManual);
  useApp((s) => s.clockTick);
  const now = useApp((s) => s.shiftNow)();
  const open = useApp((s) => s.open);
  const say = useApp((s) => s.say);
  const t = useT();
  const s: ShiftSettings = { ...DEFAULT_SHIFTS, ...shop.shifts };
  const [hours, setHours] = useState({ dayFrom: s.dayFrom, dayTo: s.dayTo });
  const [ask, setAsk] = useState<null | { title: string; ur: string; run: () => void }>(null);
  const [show, setShow] = useState<'day' | 'all'>('day');
  const [q, setQ] = useState('');
  const ql = q.trim().toLowerCase();
  const list = useMemo(
    () => items.filter((i) => !i.deleted && (show === 'all' || i.shift === 'day' || i.shift === 'both') && (!ql || `${i.nameEn} ${i.nameUr}`.toLowerCase().includes(ql))),
    [items, show, ql],
  );
  const setShift = (item: Item, shift: Item['shift']) => void saveDocs('items', [{ ...item, shift, updatedAt: Date.now() }]);
  const onDay = (i: Item) => i.shift === 'day' || i.shift === 'both';
  const dayCount = items.filter((i) => !i.deleted && onDay(i)).length;
  const unpriced = items.filter((i) => !i.deleted && onDay(i) && !i.sizes.some((z) => z.price > 0)).length;
  const hoursChanged = hours.dayFrom !== s.dayFrom || hours.dayTo !== s.dayTo;
  const dayName = t(s.dayName || 'Day shift', s.dayNameUr || 'دن کی شفٹ');

  // Every change here asks for the owner PIN first.
  const confirm = (title: string, ur: string, run: () => void) => setAsk({ title, ur, run });

  return (
    <Page title="Shifts" ur="شفٹ">
      <p className="muted pad">
        {t('Day shift: the counter shows only the day menu (biryani, pulao, nashta, cold drinks…). Evening shift: the full menu. The shift changes by itself at the times below; only the owner can change it by hand, with the PIN.',
          'دن کی شفٹ: کاؤنٹر پر صرف دن کا مینو (بریانی، پلاؤ، ناشتہ، کولڈ ڈرنک…)۔ شام کی شفٹ: پورا مینو۔ شفٹ نیچے دیے وقت پر خود بدلتی ہے؛ ہاتھ سے صرف مالک پن کے ساتھ بدل سکتا ہے۔')}
      </p>

      <Section title="Shifts" ur="شفٹ">
        <Row title="Use day and evening shifts" ur="دن اور شام کی شفٹ" hint={s.on ? t('On', 'آن') : t('Off – one menu all day', 'بند – سارا دن ایک مینو')}>
          <Switch on={s.on} onChange={(v) => confirm(v ? 'Turn shifts on' : 'Turn shifts off', v ? 'شفٹ آن کریں' : 'شفٹ بند کریں', () => saveShop({ shifts: { ...s, on: v } }))} label="Shifts" />
        </Row>
      </Section>

      {s.on && (
        <>
          <div className="shiftnow">
            <span className="l">{t('Shift now', 'ابھی کی شفٹ')}</span>
            <div className="shift-seg big" role="radiogroup" aria-label="Shift now">
              {(['day', 'night'] as const).map((sh) => (
                <button key={sh} role="radio" aria-checked={now === sh} className={now === sh ? 'on' : ''}
                  onClick={() => now !== sh && confirm(sh === 'day' ? 'Start the day shift' : 'Start the evening shift', sh === 'day' ? 'دن کی شفٹ شروع کریں' : 'شام کی شفٹ شروع کریں', () => { switchShift(sh); say(t('Shift changed.', 'شفٹ بدل گئی۔')); })}>
                  <Icon name={sh === 'day' ? 'sun' : 'moon'} size={18} fill={now === sh} />
                  <span>{sh === 'day' ? dayName : t('Evening shift', 'شام کی شفٹ')}</span>
                </button>
              ))}
            </div>
            <span className="s">{s.auto ? t(`Changes by itself: day shift ${hoursText(s.dayFrom, s.dayTo)}`, `خود بدلتی ہے: دن کی شفٹ ${hoursText(s.dayFrom, s.dayTo)}`) : t('Changes only by hand', 'صرف ہاتھ سے بدلتی ہے')}</span>
          </div>

          <Section title="Shift hours" ur="شفٹ کے اوقات">
            <Row title="Change by itself at these times" ur="ان اوقات پر خود بدلے" hint={s.auto ? t('On', 'آن') : t('Off', 'بند')}>
              <Switch on={s.auto} onChange={(v) => confirm('Shift times', 'شفٹ کے اوقات', () => saveShop({ shifts: { ...s, auto: v } }))} label="Follow the clock" />
            </Row>
            <div className="srow col">
              <div className="hours2">
                <label><span>{t('Day shift starts', 'دن کی شفٹ شروع')}</span>
                  <select className="input" value={hours.dayFrom} onChange={(e) => setHours({ ...hours, dayFrom: Number(e.target.value) })}>
                    {HOURS.map((h) => <option key={h} value={h}>{hourName(h)}</option>)}
                  </select>
                </label>
                <label><span>{t('Evening shift starts', 'شام کی شفٹ شروع')}</span>
                  <select className="input" value={hours.dayTo} onChange={(e) => setHours({ ...hours, dayTo: Number(e.target.value) })}>
                    {HOURS.map((h) => <option key={h} value={h}>{hourName(h)}</option>)}
                  </select>
                </label>
              </div>
              {hoursChanged && (
                <button className="btn primary block" onClick={() => confirm('Save shift hours', 'شفٹ کے اوقات محفوظ کریں', () => saveShop({ shifts: { ...s, ...hours } }))}>
                  <Icon name="lock-simple" size={16} fill /> {t('Save hours', 'اوقات محفوظ کریں')}
                </button>
              )}
            </div>
            <div className="srow col">
              <div className="srow-text"><div className="srow-title"><b>{t('Name of the day shift', 'دن کی شفٹ کا نام')}</b></div></div>
              <div className="two-in">
                <input className="input" value={s.dayName ?? ''} placeholder="Day shift" maxLength={16} onChange={(e) => saveShop({ shifts: { ...s, dayName: e.target.value } })} />
                <input className="input ur-input" dir="rtl" value={s.dayNameUr ?? ''} placeholder="دن کی شفٹ" maxLength={16} onChange={(e) => saveShop({ shifts: { ...s, dayNameUr: e.target.value } })} />
              </div>
            </div>
          </Section>
        </>
      )}

      <Section title="What is on the day menu" ur="دن کے مینو میں کیا ہے" hint={unpriced ? t(`${unpriced} day items have no price yet – they stay hidden until you set one (Menu → item).`, `${unpriced} آئٹمز کی ابھی قیمت نہیں – قیمت ڈالنے تک نہیں دکھیں گے۔`) : undefined}>
        <Seg value={show} onChange={setShow} className="full" options={[
          { value: 'day', label: `${t('Day items', 'دن کے آئٹم')} (${dayCount})` },
          { value: 'all', label: t('All items', 'تمام آئٹم') },
        ]} />
        {show === 'all' && <input className="input search" placeholder={t('Search…', 'تلاش…')} value={q} onChange={(e) => setQ(e.target.value)} />}
        <div className="grp-card">
          {list.length === 0 && <p className="muted pad">{t('No day items yet. Show "All items" and mark some as Day or Both.', 'ابھی دن کا کوئی آئٹم نہیں۔ "تمام آئٹم" کھول کر نشان لگائیں۔')}</p>}
          {list.map((i) => (
            <div key={i.id} className="mrow dayrow">
              <div className="well"><FoodImage item={i} /></div>
              <div className="nm">
                <L en={i.nameEn} ur={i.nameUr} />
                <span className="muted small">{categories.find((c) => c.id === i.categoryId)?.nameEn}{!i.sizes.some((z) => z.price > 0) ? ` · ${t('no price yet', 'قیمت نہیں')}` : ''}{!i.available ? ` · ${t('off', 'بند')}` : ''}</span>
              </div>
              <Seg value={i.shift === 'day' || i.shift === 'both' ? i.shift : 'night'} onChange={(v) => setShift(i, v === 'night' ? undefined : (v as Shift | 'both'))} className="mini" options={[
                { value: 'day', label: t('Day', 'دن') },
                { value: 'both', label: t('Both', 'دونوں') },
                { value: 'night', label: t('Evening', 'شام') },
              ]} />
            </div>
          ))}
        </div>
        <button className="btn2" onClick={() => open({ name: 'item' })}><Icon name="plus" size={16} /> {t('New item (e.g. Halwa Puri)', 'نیا آئٹم (مثلاً حلوہ پوری)')}</button>
      </Section>

      <ConfirmPinSheet open={!!ask} title={ask?.title ?? ''} ur={ask?.ur} onClose={() => setAsk(null)} onOk={() => ask?.run()} />
    </Page>
  );
}

/* ───────────────────────────── Bill look & logo ───────────────────────────── */

export function BillScreen() {
  const shop = useApp((s) => s.shop)!;
  const printer = useApp((s) => s.printer);
  const setPrinter = useApp((s) => s.setPrinter);
  const saveShop = useApp((s) => s.saveShop);
  const items = useApp((s) => s.items);
  const counters = useApp((s) => s.counters);
  const groups = useApp((s) => s.optionGroups);
  const say = useApp((s) => s.say);
  const t = useT();
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const current = shop.slipLogo === '' ? null : shop.slipLogo && shop.slipLogo !== 'brand' ? shop.slipLogo : BRAND.slipLogoUrl;

  // A picture from the phone → black and white, the right size, saved in the shop settings (synced).
  const pick = async (f: File) => {
    setBusy(true);
    try {
      const url = URL.createObjectURL(f);
      const img = new Image();
      img.src = url;
      await img.decode();
      const w = 480;
      const h = Math.max(8, Math.round((img.naturalHeight * w) / img.naturalWidth));
      if (h > 480) throw new Error(t('That picture is too tall. Use a wide logo (wider than tall).', 'تصویر بہت لمبی ہے۔ چوڑا لوگو استعمال کریں۔'));
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      toBlackAndWhite(ctx, w, h);
      URL.revokeObjectURL(url);
      await saveShop({ slipLogo: c.toDataURL('image/png') });
      say(t('Logo saved. Print a test slip to see it on paper.', 'لوگو محفوظ۔ کاغذ پر دیکھنے کے لیے ٹیسٹ پرنٹ کریں۔'));
    } catch (e) {
      say(String((e as Error)?.message ?? e), 'error');
    } finally {
      setBusy(false);
    }
  };

  // A made-up order to show the bill.
  const slips = useMemo(() => {
    const food = items.filter((i) => !i.fridge && i.available && i.sizes[0].price > 0);
    const pickItems = [food.find((i) => i.desc) ?? food[0], food.find((i) => i.sizes.length > 1) ?? food[1]].filter((x): x is Item => !!x);
    const lines = pickItems.map((item, k) => makeLine({ item, sizeId: item.sizes[Math.min(1, item.sizes.length - 1)].id, choiceIds: defaultChoices(item, groups), qty: k === 0 ? 1 : 2 }, groups));
    if (!lines.length) return [];
    const total = cartTotal(lines);
    const { groups: g } = groupLines(lines, counters, shop.fridgeSlips, shop.slipMode);
    const { tokens } = issueTokens(g, counters, {}, 23);
    const given = Math.ceil((total + 1) / 1000) * 1000;
    const order: Order = { id: 'sample', updatedAt: 0, day: '2026-12-09', createdAt: Date.now(), number: 23, lines, total, type: 'parcel', pay: 'cash', given, change: given - total, tokens, status: 'done', deviceId: '', cashier: useApp.getState().cashier || undefined };
    const ctx = useApp.getState().slipCtx();
    return buildSlips(order, ctx).map((s) => (printer.logo === false ? { ...s, lines: s.lines.filter((l) => l.t !== 'logo') } : s));
  }, [items, counters, groups, shop, printer.logo]);

  return (
    <Page title="Bill look" ur="بل کی شکل">
      <Section title="Logo on the bill" ur="بل پر لوگو" hint={t('Printed in black and white at the top of the customer bill.', 'بل کے اوپر سیاہ و سفید میں چھپتا ہے۔')}>
        <div className="logoprev">{current ? <img src={current} alt="" /> : <span className="muted">{t('No logo – the shop name prints in big letters instead.', 'لوگو نہیں – دکان کا نام بڑے حروف میں چھپے گا۔')}</span>}</div>
        <div className="row-btns">
          <button className="btn2" disabled={busy} onClick={() => file.current?.click()}><Icon name="image-square" size={17} /> {t('Choose a picture', 'تصویر چنیں')}</button>
          {BRAND.logoMatch.test(shop.nameEn) && <button className="btn2" onClick={() => saveShop({ slipLogo: 'brand' })}><Icon name="arrow-counter-clockwise" size={17} /> {t(`${BRAND.nameEn} logo`, 'اصل لوگو')}</button>}
          <button className="btn2" onClick={() => saveShop({ slipLogo: '' })}><Icon name="prohibit" size={17} /> {t('No logo', 'لوگو نہیں')}</button>
        </div>
        <input ref={file} type="file" accept="image/*" hidden onChange={(e) => e.target.files?.[0] && pick(e.target.files[0])} />
        <Row title="Print the logo on this printer" ur="اس پرنٹر پر لوگو" hint={printer.logo === false ? t('Off – for printers that print pictures badly', 'بند – جو پرنٹر تصویر ٹھیک نہیں چھاپتے') : t('On. If it prints as rubbish or very slowly, switch it off here.', 'آن۔ اگر خراب یا بہت آہستہ چھپے تو یہاں بند کریں۔')}>
          <Switch on={printer.logo !== false} onChange={(v) => void setPrinter({ ...printer, logo: v })} label="Print logo" />
        </Row>
      </Section>

      <Section title="How it looks" ur="کیسا دکھتا ہے" hint={t(`On ${printer.paper} mm paper. Kitchen slips have no prices and no logo; the bill is short to save paper.`, `${printer.paper} ملی میٹر کاغذ پر۔`)}>
        <Seg value={printer.paper} onChange={(paper) => void setPrinter({ ...printer, paper })} className="full" options={[{ value: 58, label: '58 mm (2")' }, { value: 80, label: '80 mm (3")' }]} />
        <div className="slip-strip in-sheet">
          {slips.map((s, i) => (
            <div className="slip-wrap" key={i}>
              <div className="slip-cap">{s.kind === 'bill' ? t('Customer bill', 'گاہک کا بل') : t('Kitchen slip', 'کچن کی پرچی')}</div>
              <SlipView slip={s} paper={printer.paper} />
            </div>
          ))}
        </div>
      </Section>
    </Page>
  );
}

/* ───────────────────────────── App updates ───────────────────────────── */

export function UpdatesScreen() {
  const update = useApp((s) => s.update);
  const check = useApp((s) => s.checkUpdate);
  const apply = useApp((s) => s.applyUpdate);
  const t = useT();
  const native = updatesSupported();
  return (
    <Page title="App updates" ur="ایپ اپڈیٹ">
      <div className="help-card">
        <div className="help-step">
          <span className="n"><Icon name="cloud-arrow-down" size={18} /></span>
          <div>
            <b>{t('Version', 'ورژن')} <span className="num">{APP_VERSION}</span></b>
            <p>{t('New versions from Vyranium arrive by themselves when the device has internet (WiFi or data). Your menu, orders, settings and printer stay as they are. The new version starts the next time the app is opened.',
              'وائرینیم کا نیا ورژن انٹرنیٹ ملتے ہی خود آ جاتا ہے۔ آپ کا مینو، آرڈر، سیٹنگز اور پرنٹر ویسے ہی رہتے ہیں۔ نیا ورژن اگلی بار ایپ کھولنے پر چلے گا۔')}</p>
          </div>
        </div>
        <div className="help-step">
          <span className="n"><Icon name="shield-check" size={18} /></span>
          <div>
            <b>{t('Safe', 'محفوظ')}</b>
            <p>{t('Only updates signed by Vyranium are accepted. If a new version ever fails to start, the app goes back to the last good one by itself.',
              'صرف وائرینیم کے دستخط والی اپڈیٹ قبول ہوتی ہے۔ اگر نیا ورژن نہ چلے تو ایپ خود پچھلے ورژن پر واپس چلی جاتی ہے۔')}</p>
          </div>
        </div>
      </div>

      {!native && <p className="muted pad">{t('This is the website: it updates itself every time it is opened.', 'یہ ویب سائٹ ہے: ہر بار کھولنے پر خود اپڈیٹ ہو جاتی ہے۔')}</p>}

      {native && (
        <div className="help-card">
          {update.state === 'idle' && <p className="muted">{t('No update waiting.', 'کوئی اپڈیٹ نہیں۔')}</p>}
          {update.state === 'checking' && <p className="muted">{t('Looking for updates…', 'اپڈیٹ ڈھونڈ رہے ہیں…')}</p>}
          {update.state === 'downloading' && <p className="muted">{t(`Downloading version ${update.version}…`, `ورژن ${update.version} ڈاؤن لوڈ ہو رہا ہے…`)}</p>}
          {update.state === 'ready' && (
            <>
              <p><b>{t(`Version ${update.version} is ready.`, `ورژن ${update.version} تیار ہے۔`)}</b> {update.notes}</p>
              <button className="btn primary block" onClick={() => void apply()}><Icon name="arrows-clockwise" size={18} /> {t('Restart now', 'ابھی ری اسٹارٹ کریں')}</button>
            </>
          )}
          {update.state === 'needs-app' && <p className="err">{t(`Version ${update.version} needs a new app install. Ask Vyranium for the new APK.`, `ورژن ${update.version} کے لیے نئی ایپ انسٹال کرنی ہوگی۔ وائرینیم سے رابطہ کریں۔`)}</p>}
          {update.state === 'error' && <p className="err">{t('Could not update: ', 'اپڈیٹ نہیں ہو سکی: ')}{update.error}</p>}
          <button className="btn2" onClick={() => void check(true)}><Icon name="arrows-clockwise" size={16} /> {t('Check now', 'ابھی چیک کریں')}</button>
        </div>
      )}
      {UPDATE_URL && <p className="muted small pad">{t('Update feed', 'فیڈ')}: <bdi dir="ltr">{UPDATE_URL.replace(/^https?:\/\//, '')}</bdi></p>}
    </Page>
  );
}

/** A thin bar on the order screen when a downloaded update is waiting. */
export function UpdateBar() {
  const update = useApp((s) => s.update);
  const apply = useApp((s) => s.applyUpdate);
  const cart = useApp((s) => s.cart.length);
  const t = useT();
  const [hidden, setHidden] = useState(false);
  if (update.state !== 'ready' || hidden) return null;
  return (
    <div className="updbar">
      <Icon name="sparkle" size={18} fill />
      <span>{t(`New version ${update.version} – starts next time the app opens`, `نیا ورژن ${update.version} – اگلی بار کھلنے پر`)}</span>
      {!cart && <button className="btn2 sm" onClick={() => void apply()}>{t('Restart', 'ری اسٹارٹ')}</button>}
      <button className="iconbtn sm" aria-label="Hide" onClick={() => setHidden(true)}><Icon name="x" size={14} /></button>
    </div>
  );
}
