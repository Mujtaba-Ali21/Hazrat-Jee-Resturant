/**
 * Settings (owner only).
 */
import { useState } from 'react';
import { DEVELOPER_ABOUT } from '../../config/developer';
import { useSampleSlips } from '../components/sampleSlips';
import type { PayMethod, SlipMode } from '../../core/types';
import { useApp } from '../../state/app';
import type { SyncInfo } from '../../sync/sync';
import { Field, L, Page, Row, Section, Seg, Switch, Ur, useT } from '../components/bits';
import { hoursText } from '../../core/shifts';
import { Icon } from '../components/Icon';
import { Sheet } from '../components/Sheet';
import { SlipView, slipCaption } from '../components/SlipView';
import { ChangePinSheet } from './Pin';
import { PAY_LABEL } from './Order';
import { printerName } from './Printer';
import { useSync } from './Backup';
import { licenceText, licenceTextUr } from './Licence';

export const THEMES: { id: string; name: string; colors: [string, string] }[] = [
  { id: 'crispy', name: 'Crispy Bite', colors: ['#141414', '#f26b1d'] },
  { id: 'hazratjee', name: 'Hazrat Jee', colors: ['#17130f', '#f2b705'] },
  { id: 'noir', name: 'Charcoal', colors: ['#1c1d21', '#c4813d'] },
  { id: 'mustard', name: 'Mustard', colors: ['#ffc42e', '#d7372b'] },
  { id: 'green', name: 'Green', colors: ['#0f5b45', '#e9a623'] },
  { id: 'blue', name: 'Blue', colors: ['#1f4fa8', '#ff8a3d'] },
  { id: 'rose', name: 'Rose', colors: ['#c2185b', '#2b2b2b'] },
];

const HOURS = [0, 2, 3, 4, 5, 6];

export function SettingsScreen() {
  const t = useT();
  const shop = useApp((s) => s.shop)!;
  const printer = useApp((s) => s.printer);
  const saveShop = useApp((s) => s.saveShop);
  const open = useApp((s) => s.open);
  const lockNow = useApp((s) => s.lockNow);
  const syncInfo = useSync();
  const [names, setNames] = useState(false);
  const [pin, setPin] = useState(false);
  const [fresh, setFresh] = useState(false);
  const [sample, setSample] = useState(false);
  const [billText, setBillText] = useState(false);
  const [staffOpen, setStaffOpen] = useState(false);
  const licence = useApp((s) => s.licence);
  const lang = useApp((s) => s.lang);
  const setLang = useApp((s) => s.setLang);
  const orient = useApp((s) => s.orient);
  const setOrient = useApp((s) => s.setOrient);
  const cashier = useApp((s) => s.cashier);
  const setCashier = useApp((s) => s.setCashier);
  const [cashierDraft, setCashierDraft] = useState(cashier);
  const [feeDraft, setFeeDraft] = useState(String(shop.deliveryFee || ''));
  const [tablesDraft, setTablesDraft] = useState(String(shop.tables || 0));
  const ordersToday = useApp((s) => s.ordersToday);

  const togglePay = (m: PayMethod, on: boolean) => {
    const list = on ? [...shop.payMethods, m] : shop.payMethods.filter((x) => x !== m);
    const order: PayMethod[] = ['cash', 'online', 'card'];
    saveShop({ payMethods: order.filter((x) => list.includes(x)) });
  };

  return (
    <Page title="Settings" ur="سیٹنگز" className="settings-page" right={shop.pin ? <button className="lockbtn" onClick={lockNow}><Icon name="lock-simple-open" size={15} fill /> Lock</button> : undefined}>
      <div className="settings-cols">
      {!shop.pin && (
        <button className="banner warn" onClick={() => setPin(true)}>
          <Icon name="lock-key" size={22} />
          <span className="tx">
            <b><L en="Set an owner PIN" ur="مالک کا پن لگائیں" /></b>
            <span>{t('Without it, anyone can see sales and change prices.', 'اس کے بغیر کوئی بھی سیل دیکھ اور قیمتیں بدل سکتا ہے۔')}</span>
          </span>
          <Icon name="caret-right" size={16} />
        </button>
      )}

      <Section title="Licence" ur="لائسنس">
        <Row title={t(licenceText(licence, ordersToday), licenceTextUr(licence, ordersToday))} hint={licence.demo ? t('Tap to enter your licence code', 'لائسنس کوڈ ڈالنے کے لیے دبائیں') : licence.id ? `Licence ${licence.id}` : undefined} onClick={() => open({ name: 'licence' })} chevron />
      </Section>

      <Section title="Shop" ur="دکان">
        <Row
          title={shop.nameEn}
          ur={shop.nameUr}
          hint={licence.name && !licence.demo ? `Slips print the licensed name: ${licence.name}` : 'Shop name (printed at the top of every slip)'}
          onClick={() => (licence.locked.some((k) => k === 'nameEn' || k === 'nameUr') ? useApp.getState().say('The shop name is set by Vyranium.', 'error') : setNames(true))}
          chevron
        />
        <div className="srow col">
          <div className="srow-text">
            <div className="srow-title">
              <b>Colours</b>
              <Ur>رنگ</Ur>
            </div>
          </div>
          <div className="themes">
            {THEMES.map((t) => (
              <button
                key={t.id}
                className={`theme-dot ${shop.themeId === t.id ? 'on' : ''}`}
                style={{ background: `linear-gradient(135deg, ${t.colors[0]} 55%, ${t.colors[1]} 55%)` }}
                onClick={() => saveShop({ themeId: t.id })}
                aria-label={t.name}
              />
            ))}
          </div>
        </div>
        <Row col title="Language on this device" ur="زبان" hint="English, Urdu, or both. Each phone / laptop can choose its own.">
          <Seg value={lang} onChange={(v) => void setLang(v)} className="full langseg" options={[{ value: 'en', label: 'English' }, { value: 'ur', label: 'اردو' }, { value: 'both', label: 'Both · دونوں' }]} />
        </Row>
        <Row col title="Screen turning" ur="اسکرین" hint="Sideways (landscape) shows more items. Each device can choose its own.">
          <Seg value={orient} onChange={(v) => void setOrient(v)} className="full" options={[{ value: 'auto', label: 'Turns freely' }, { value: 'portrait', label: 'Upright' }, { value: 'landscape', label: 'Sideways' }]} />
        </Row>
        <Row title="Who is at the counter" ur="کیشیئر" hint={cashier ? `${cashier} – printed on bills, shown in Insights` : 'Type a name – shows who took each order'}>
          <input className="input cashier-in" value={cashierDraft} placeholder="Name" onChange={(e) => setCashierDraft(e.target.value)} onBlur={() => cashierDraft !== cashier && void setCashier(cashierDraft)} />
        </Row>
        <Row title="Delivery charge" ur="ڈیلیوری چارج" hint="Filled in for every delivery order (can be changed per order)">
          <input className="input cashier-in" inputMode="numeric" value={feeDraft} placeholder="0" onChange={(e) => setFeeDraft(e.target.value.replace(/\D/g, ''))} onBlur={() => void saveShop({ deliveryFee: parseInt(feeDraft) || 0 })} />
        </Row>
        <Row title="Tables" ur="ٹیبل" hint="Number of tables for dine-in orders (0 = no table numbers)">
          <input className="input cashier-in" inputMode="numeric" value={tablesDraft} onChange={(e) => setTablesDraft(e.target.value.replace(/\D/g, ''))} onBlur={() => void saveShop({ tables: Math.min(99, parseInt(tablesDraft) || 0) })} />
        </Row>
      </Section>

      <Section
        title="Slips"
        ur="پرچیاں"
        hint={
          <button className="linkbtn" onClick={() => setSample(true)}>
            <Icon name="receipt" size={15} /> See how the slips look
          </button>
        }
      >
        <div className="srow col">
          <div className="srow-text">
            <div className="srow-title">
              <b>Kitchen slips</b>
              <Ur>باری کی پرچیاں</Ur>
            </div>
            <div className="srow-hint">{SLIP_MODE_HINT[shop.slipMode]}</div>
          </div>
          <Seg
            value={shop.slipMode}
            onChange={(slipMode) => saveShop({ slipMode })}
            options={[
              { value: 'order', label: 'Per customer' },
              { value: 'stall', label: 'Per section' },
              { value: 'product', label: 'Per service' },
            ]}
          />
        </div>
        <Row
          title="Customer bill"
          ur="گاہک کا بل"
          hint={
            shop.billSlip
              ? 'ON: kitchen slips have no prices. One extra slip with the full bill, total and change is printed for the customer to keep.'
              : 'OFF: no extra slip. The last kitchen slip shows the total, cash given and change.'
          }
        >
          <Switch on={shop.billSlip} onChange={(v) => saveShop({ billSlip: v })} label="Customer bill" />
        </Row>
        <Row
          title="Cold drinks get their own slip"
          ur="کولڈ ڈرنک کی الگ پرچی"
          hint={shop.fridgeSlips ? 'ON: fridge items (cold drinks, water) go on the kitchen slip too.' : 'OFF: fridge items are handed over at the counter and only listed on the bill.'}
        >
          <Switch on={shop.fridgeSlips} onChange={(v) => saveShop({ fridgeSlips: v })} label="Product slips" />
        </Row>
        <Row title="Logo and bill look" ur="بل پر لوگو" hint={shop.slipLogo === '' ? 'No logo on bills' : 'Logo printed at the top of bills · compact layout'} onClick={() => open({ name: 'bill' })} chevron />
        <Row
          title="Bill top and bottom text"
          ur="بل پر لکھائی"
          hint={shop.billHeader || shop.billFooter ? [shop.billHeader, shop.billFooter].filter(Boolean).join(' · ').replace(/\n/g, ', ') : 'Address, phone number, a thank-you line…'}
          onClick={() => (licence.locked.some((k) => k === 'billHeader' || k === 'billFooter') || licence.rc.hd || licence.rc.ft ? useApp.getState().say('The bill header / footer is set by Vyranium.', 'error') : setBillText(true))}
          chevron
        />
      </Section>

      <Section title="Menu and udhar" ur="مینو اور ادھار">
        <Row title="Shifts (day menu)" ur="شفٹ (دن کا مینو)" hint={shop.shifts?.on ? `On · day shift ${hoursText(shop.shifts.dayFrom, shop.shifts.dayTo)}${shop.shifts.auto ? '' : ' · changed by hand'} · PIN to change` : 'Off – one menu all day'} onClick={() => open({ name: 'dayMenu' })} chevron />
        <Row title="Udhar at checkout" ur="آرڈر پر ادھار" hint={shop.udhar ? 'On – at checkout: all on khata, or part paid now. They can pay back in parts later.' : 'Off'}>
          <Switch on={!!shop.udhar} onChange={(v) => saveShop({ udhar: v })} label="Udhar" />
        </Row>
        <Row title="Customer udhar" ur="گاہکوں کا ادھار" hint="Food given on udhar – who owes you" onClick={() => open({ name: 'khata', kind: 'customer' })} chevron />
        <Row title="Supplier udhar" ur="سپلائرز کا ادھار" hint="Stock bought on udhar – whom you owe" onClick={() => open({ name: 'khata', kind: 'supplier' })} chevron />
      </Section>

      <Section title="Waiters" ur="ویٹر" hint="For dine-in: the order screen can ask which waiter took the table. It prints on the slips.">
        <Row
          title={shop.staff?.length ? shop.staff.join(', ') : 'No staff added'}
          ur="عملہ"
          hint={shop.staff?.length ? `${shop.staff.length} people` : 'Add names to choose a waiter for dine-in orders'}
          onClick={() => setStaffOpen(true)}
          chevron
        />
      </Section>

      <Section title="Day and payments" ur="دن اور ادائیگی">
        <div className="srow col">
          <div className="srow-text">
            <div className="srow-title">
              <b>New day starts at</b>
            </div>
            <div className="srow-hint">Token numbers start again from 1 at this time. Sales after midnight count for the evening before.</div>
          </div>
          <div className="qchips">
            {HOURS.map((h) => (
              <button key={h} className={`qchip ${shop.dayStartHour === h ? 'on' : ''}`} onClick={() => saveShop({ dayStartHour: h })}>
                {h === 0 ? '12 AM' : `${h} AM`}
              </button>
            ))}
          </div>
        </div>
        {(['online', 'card'] as PayMethod[]).map((m) => (
          <Row key={m} title={`Accept ${PAY_LABEL[m].en}`} ur={PAY_LABEL[m].ur} hint={m === 'online' ? 'JazzCash, Easypaisa, bank transfer' : undefined}>
            <Switch on={shop.payMethods.includes(m)} onChange={(v) => togglePay(m, v)} label={PAY_LABEL[m].en} />
          </Row>
        ))}
      </Section>

      <Section title="Printer and safety" ur="پرنٹر">
        <Row title="Printer" ur="پرنٹر" hint={printerName(printer)} onClick={() => open({ name: 'printer' })} chevron />
        <Row title="Owner PIN" ur="مالک کا پن" hint={shop.pin ? 'Set – protects Sales, Menu and Settings' : 'Not set'} onClick={() => setPin(true)} chevron />
        <Row title="Backup" ur="بیک اپ" hint={backupHint(syncInfo)} onClick={() => open({ name: 'backup' })} chevron />
        <Row title="App updates" ur="ایپ اپڈیٹ" hint={`Version ${__APP_VERSION__} · updates arrive by themselves over WiFi`} onClick={() => open({ name: 'updates' })} chevron />
        <Row title="Start fresh" ur="نئے سرے سے شروع" hint="Delete all sales, udhar and stock history – after training or testing" onClick={() => setFresh(true)} chevron />
      </Section>

      <Section title="About" ur="معلومات">
        <div className="about">
          <div className="about-app">
            <b>{shop.nameEn} POS</b>
            <span>Version {__APP_VERSION__}</span>
          </div>
          <div className="about-dev">
            <span>Software by</span>
            <b>
              {DEVELOPER_ABOUT.company} · {DEVELOPER_ABOUT.name}
            </b>
            <a href={DEVELOPER_ABOUT.website} target="_blank" rel="noreferrer">
              <Icon name="globe" size={15} /> vyranium.com
            </a>
            <a href={`tel:${DEVELOPER_ABOUT.phone.replace(/\D/g, '')}`}>
              <Icon name="phone" size={15} /> <bdi dir="ltr">{DEVELOPER_ABOUT.phone}</bdi>
            </a>
            <a href={`mailto:${DEVELOPER_ABOUT.email}`}>
              <Icon name="envelope-simple" size={15} /> <bdi dir="ltr">{DEVELOPER_ABOUT.email}</bdi>
            </a>
          </div>
        </div>
      </Section>
      </div>

      <NamesSheet open={names} onClose={() => setNames(false)} />
      <BillTextSheet open={billText} onClose={() => setBillText(false)} />
      <StaffSheet open={staffOpen} onClose={() => setStaffOpen(false)} />
      <ChangePinSheet open={pin} onClose={() => setPin(false)} />
      <StartFreshSheet open={fresh} onClose={() => setFresh(false)} />
      <SampleSlips open={sample} onClose={() => setSample(false)} />
    </Page>
  );
}

function backupHint(i: SyncInfo): string {
  switch (i.status) {
    case 'not-configured':
    case 'off':
      return 'Online backup off · backup file available';
    case 'ok':
      return `Online backup on · ${i.pending ? `${i.pending} waiting` : 'all saved'}`;
    case 'syncing':
      return 'Online backup: saving…';
    case 'offline':
      return `No internet · ${i.pending} waiting, will upload later`;
    case 'error':
      return 'Online backup problem – tap to see';
  }
}

const SLIP_MODE_HINT: Record<SlipMode, string> = {
  order: 'One kitchen slip per order with everything on it. Its token is the order number (1, 2, 3…).',
  stall: 'One slip for each kitchen section (Kitchen, Pizza, BBQ). Each section has its own token numbers.',
  product: 'One slip for each service. Each slip gets its section\'s next token number.',
};

/** Waiter names, one per line. */
function StaffSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const shop = useApp((s) => s.shop)!;
  const saveShop = useApp((s) => s.saveShop);
  const [text, setText] = useState((shop.staff ?? []).join('\n'));
  return (
    <Sheet open={open} onClose={onClose} title="Waiters" titleUr="ویٹر">
      <label className="fl">
        <span className="lab">Names – one per line</span>
        <textarea className="input area" rows={6} value={text} onChange={(e) => setText(e.target.value)} placeholder={'Imran\nFaisal\nBilal'} />
      </label>
      <p className="hint">Short names print best. Old sales keep the name they were saved with.</p>
      <button
        className="btn primary block"
        onClick={async () => {
          const staff = [...new Set(text.split('\n').map((l) => l.trim()).filter(Boolean))].slice(0, 30);
          await saveShop({ staff });
          onClose();
        }}
      >
        Save
      </button>
    </Sheet>
  );
}

/** Owner-typed lines printed at the top and bottom of the customer bill. */
function BillTextSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const shop = useApp((s) => s.shop)!;
  const saveShop = useApp((s) => s.saveShop);
  const [head, setHead] = useState(shop.billHeader);
  const [foot, setFoot] = useState(shop.billFooter);
  return (
    <Sheet open={open} onClose={onClose} title="Text on the bill" titleUr="بل پر لکھائی">
      <label className="fl">
        <span className="lab">Top (under the shop name) – one line each</span>
        <textarea className="input area" rows={3} value={head} onChange={(e) => setHead(e.target.value)} placeholder={'Main Bazaar, Lahore\n0300-1234567'} />
      </label>
      <label className="fl">
        <span className="lab">Bottom</span>
        <textarea className="input area" rows={2} value={foot} onChange={(e) => setFoot(e.target.value)} placeholder="Shukriya! Phir zaroor aaiye." />
      </label>
      <p className="hint">Use English letters – most receipt printers can’t print Urdu. Keep lines short (about 30 letters on 58 mm paper).</p>
      <button
        className="btn primary block"
        onClick={async () => {
          await saveShop({ billHeader: head.trim(), billFooter: foot.trim() });
          onClose();
        }}
      >
        Save
      </button>
    </Sheet>
  );
}

function NamesSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const shop = useApp((s) => s.shop)!;
  const saveShop = useApp((s) => s.saveShop);
  const [en, setEn] = useState(shop.nameEn);
  const [ur, setUr] = useState(shop.nameUr);
  return (
    <Sheet open={open} onClose={onClose} title="Shop name" titleUr="دکان کا نام">
      <Field label="Name" value={en} onChange={setEn} />
      <Field label="Name in Urdu" ur="اردو نام" value={ur} onChange={setUr} dir="rtl" />
      <p className="hint">Slips print the English name (most printers can’t print Urdu letters).</p>
      <button
        className="btn primary block"
        onClick={async () => {
          await saveShop({ nameEn: en.trim() || shop.nameEn, nameUr: ur.trim() });
          onClose();
        }}
      >
        Save
      </button>
    </Sheet>
  );
}

/** A made-up order from the real menu, to show what the switches change. */
function SampleSlips({ open, onClose }: { open: boolean; onClose: () => void }) {
  const shop = useApp((s) => s.shop)!;
  const paper = useApp((s) => s.printer.paper);
  const slips = useSampleSlips(open);
  return (
    <Sheet open={open} onClose={onClose} title="Sample slips" tall>
      <p className="muted">
        A made-up order with your services. Customer bill is <b>{shop.billSlip ? 'ON' : 'OFF'}</b>, product slips are <b>{shop.fridgeSlips ? 'ON' : 'OFF'}</b>.
      </p>
      <div className="slip-strip in-sheet">
        {slips.map((s, i) => (
          <div className="slip-wrap" key={i}>
            <div className="slip-cap">{slipCaption(slips, i)}</div>
            <SlipView slip={s} paper={paper} />
          </div>
        ))}
      </div>
      {!slips.length && <p className="muted">Add some services first.</p>}
    </Sheet>
  );
}

/**
 * "Start fresh": after showing the owner the app (test orders, test stock), wipe the business
 * records on every device of the shop. Hard to do by mistake: type RESET, then hold the button.
 */
function StartFreshSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useT();
  const startFresh = useApp((s) => s.startFresh);
  const say = useApp((s) => s.say);
  const [word, setWord] = useState('');
  const [parties, setParties] = useState(false);
  const [busy, setBusy] = useState(false);
  const [hold, setHold] = useState<number | null>(null);
  const ok = word.trim().toUpperCase() === 'RESET';
  const close = () => {
    setWord('');
    setParties(false);
    setHold(null);
    onClose();
  };
  const go = async () => {
    setBusy(true);
    try {
      const n = await startFresh(parties);
      say(`Started fresh – ${n} records deleted on every device.`);
      close();
    } finally {
      setBusy(false);
    }
  };
  const down = () => {
    if (!ok || busy) return;
    const id = window.setTimeout(() => {
      setHold(null);
      void go();
    }, 2000);
    setHold(id);
  };
  const up = () => {
    if (hold) window.clearTimeout(hold);
    setHold(null);
  };
  return (
    <Sheet open={open} onClose={close} title={<L en="Start fresh" ur="نئے سرے سے شروع" />}>
      <div className="pad fresh">
        <p>
          <b>{t('Deletes for good, on every phone, tablet and the website of this shop:', 'اس دکان کے ہر فون، ٹیبلٹ اور ویب سائٹ سے ہمیشہ کے لیے مٹ جائے گا:')}</b>
        </p>
        <ul className="muted">
          <li>{t('All orders and sales (token numbers start again from 1)', 'تمام آرڈر اور سیل (ٹوکن پھر 1 سے)')}</li>
          <li>{t('All udhar entries (customers and suppliers)', 'تمام ادھار کے اندراج')}</li>
          <li>{t('All stock history – stock bought, cooked, thrown away, counted (stock goes back to 0)', 'اسٹاک کی ساری ہسٹری – اسٹاک 0 ہو جائے گا')}</li>
          <li>{t('All expenses and the activity log', 'تمام خرچے اور ایکٹیویٹی لاگ')}</li>
        </ul>
        <p className="muted">{t('Kept: the menu, prices, recipes, stock items, settings, printer, licence.', 'رہے گا: مینو، قیمتیں، ریسیپی، اسٹاک آئٹم، سیٹنگز، پرنٹر، لائسنس۔')}</p>
        <div className="srow">
          <div className="srow-text">
            <div className="srow-title">
              <b>{t('Also delete customers and suppliers', 'گاہک اور سپلائر بھی مٹا دیں')}</b>
            </div>
          </div>
          <Switch on={parties} onChange={setParties} label="Also delete customers and suppliers" />
        </div>
        <Field label="Type RESET to confirm" ur="تصدیق کے لیے RESET لکھیں" value={word} onChange={setWord} placeholder="RESET" />
        <button
          type="button"
          className={`btn danger block hold${hold ? ' holding' : ''}`}
          disabled={!ok || busy}
          onPointerDown={down}
          onPointerUp={up}
          onPointerLeave={up}
          onPointerCancel={up}
        >
          {busy ? t('Deleting…', 'مٹایا جا رہا ہے…') : hold ? t('Keep holding…', 'دبائے رکھیں…') : t('Hold for 2 seconds to delete everything', 'سب مٹانے کے لیے 2 سیکنڈ دبائیں')}
        </button>
      </div>
    </Sheet>
  );
}
