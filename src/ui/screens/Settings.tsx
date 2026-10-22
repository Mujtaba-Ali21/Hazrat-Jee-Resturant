/**
 * Settings (owner only).
 */
import { useMemo, useState } from 'react';
import { DEVELOPER_ABOUT } from '../../config/developer';
import { cartTotal, defaultChoices, makeLine } from '../../core/cart';
import { buildSlips, groupLines, issueTokens } from '../../core/slips';
import type { Order, PayMethod, SlipMode } from '../../core/types';
import { useApp } from '../../state/app';
import type { SyncInfo } from '../../sync/sync';
import { Field, Page, Row, Section, Seg, Switch, Ur } from '../components/bits';
import { Icon } from '../components/Icon';
import { Sheet } from '../components/Sheet';
import { SlipView, slipCaption } from '../components/SlipView';
import { ChangePinSheet } from './Pin';
import { PAY_LABEL } from './Order';
import { printerName } from './Printer';
import { useSync } from './Backup';

export const THEMES: { id: string; name: string; colors: [string, string] }[] = [
  { id: 'mustard', name: 'Mustard', colors: ['#ffc42e', '#d7372b'] },
  { id: 'green', name: 'Green', colors: ['#0f5b45', '#e9a623'] },
  { id: 'blue', name: 'Blue', colors: ['#1f4fa8', '#ff8a3d'] },
  { id: 'rose', name: 'Rose', colors: ['#c2185b', '#2b2b2b'] },
];

const HOURS = [0, 2, 3, 4, 5, 6];

export function SettingsScreen() {
  const shop = useApp((s) => s.shop)!;
  const printer = useApp((s) => s.printer);
  const saveShop = useApp((s) => s.saveShop);
  const open = useApp((s) => s.open);
  const lockNow = useApp((s) => s.lockNow);
  const syncInfo = useSync();
  const [names, setNames] = useState(false);
  const [pin, setPin] = useState(false);
  const [sample, setSample] = useState(false);
  const [billText, setBillText] = useState(false);

  const togglePay = (m: PayMethod, on: boolean) => {
    const list = on ? [...shop.payMethods, m] : shop.payMethods.filter((x) => x !== m);
    const order: PayMethod[] = ['cash', 'jazzcash', 'easypaisa', 'card'];
    saveShop({ payMethods: order.filter((x) => list.includes(x)) });
  };

  return (
    <Page title="Settings" ur="سیٹنگز" right={shop.pin ? <button className="lockbtn" onClick={lockNow}><Icon name="lock-simple-open" size={15} fill /> Lock</button> : undefined}>
      {!shop.pin && (
        <button className="banner warn" onClick={() => setPin(true)}>
          <Icon name="lock-key" size={22} />
          <span className="tx">
            <b>Set an owner PIN</b>
            <span>Without it, anyone can see sales and change prices.</span>
          </span>
          <Icon name="caret-right" size={16} />
        </button>
      )}

      <Section title="Shop" ur="دکان">
        <Row title={shop.nameEn} ur={shop.nameUr} hint="Shop name (printed at the top of every slip)" onClick={() => setNames(true)} chevron />
        <div className="srow">
          <div className="srow-text">
            <div className="srow-title">
              <b>Colours</b>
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
        <Row title="Show Urdu names" ur="اردو نام دکھائیں">
          <Switch on={shop.showUrdu} onChange={(v) => saveShop({ showUrdu: v })} label="Show Urdu" />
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
              <b>Slips for the kitchen</b>
              <Ur>کچن کی پرچیاں</Ur>
            </div>
            <div className="srow-hint">{SLIP_MODE_HINT[shop.slipMode]}</div>
          </div>
          <Seg
            value={shop.slipMode}
            onChange={(slipMode) => saveShop({ slipMode })}
            options={[
              { value: 'order', label: 'One per order' },
              { value: 'stall', label: 'Per stall' },
              { value: 'product', label: 'Per product' },
            ]}
          />
        </div>
        <Row
          title="Customer bill"
          ur="گاہک کا بل"
          hint={
            shop.billSlip
              ? 'ON: kitchen/stall slips have no prices. One extra slip with the full bill, total and change is printed for the customer to keep.'
              : 'OFF: no extra slip. The last kitchen/stall slip shows the order total, cash given and change.'
          }
        >
          <Switch on={shop.billSlip} onChange={(v) => saveShop({ billSlip: v })} label="Customer bill" />
        </Row>
        <Row
          title="Fridge items get their own slip"
          ur="فرج کی الگ پرچی"
          hint={shop.fridgeSlips ? 'ON: cold drinks and ice cream get a slip and token like other food.' : 'OFF: fridge items get no slip; they are listed on the slip with the total.'}
        >
          <Switch on={shop.fridgeSlips} onChange={(v) => saveShop({ fridgeSlips: v })} label="Fridge slips" />
        </Row>
        <Row
          title="Bill top and bottom text"
          ur="بل پر لکھائی"
          hint={shop.billHeader || shop.billFooter ? [shop.billHeader, shop.billFooter].filter(Boolean).join(' · ').replace(/\n/g, ', ') : 'Address, phone number, a thank-you line…'}
          onClick={() => setBillText(true)}
          chevron
        />
      </Section>

      <Section title="Tables" ur="میز">
        <Row title="Number of tables" ur="میزوں کی تعداد" hint={shop.tables ? `"Eat here" orders ask for a table (1–${shop.tables}). It prints big on the kitchen slip.` : 'Off: "Eat here" orders don\'t ask for a table.'}>
          <span className="stepper small">
            <button onClick={() => saveShop({ tables: Math.max(0, shop.tables - 1) })} disabled={shop.tables <= 0} aria-label="Fewer tables">
              <Icon name="minus" size={16} />
            </button>
            <span className="v">{shop.tables || 'Off'}</span>
            <button onClick={() => saveShop({ tables: Math.min(60, shop.tables + 1) })} disabled={shop.tables >= 60} aria-label="More tables">
              <Icon name="plus" size={16} />
            </button>
          </span>
        </Row>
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
        {(['jazzcash', 'easypaisa', 'card'] as PayMethod[]).map((m) => (
          <Row key={m} title={`Accept ${PAY_LABEL[m].en}`} ur={PAY_LABEL[m].ur}>
            <Switch on={shop.payMethods.includes(m)} onChange={(v) => togglePay(m, v)} label={PAY_LABEL[m].en} />
          </Row>
        ))}
      </Section>

      <Section title="Printer and safety" ur="پرنٹر">
        <Row title="Printer" ur="پرنٹر" hint={printerName(printer)} onClick={() => open({ name: 'printer' })} chevron />
        <Row title="Owner PIN" ur="مالک کا پن" hint={shop.pin ? 'Set – protects Sales, Menu and Settings' : 'Not set'} onClick={() => setPin(true)} chevron />
        <Row title="Backup" ur="بیک اپ" hint={backupHint(syncInfo)} onClick={() => open({ name: 'backup' })} chevron />
      </Section>

      <Section title="About" ur="معلومات">
        <div className="about">
          <div className="about-app">
            <b>{shop.nameEn} POS</b>
            <span>Version {__APP_VERSION__}</span>
          </div>
          <div className="about-dev">
            <span>Made by</span>
            <b>
              {DEVELOPER_ABOUT.name} · {DEVELOPER_ABOUT.company}
            </b>
            <a href={`tel:${DEVELOPER_ABOUT.phone.replace(/\D/g, '')}`}>
              <Icon name="phone" size={15} /> {DEVELOPER_ABOUT.phone}
            </a>
            <a href={`mailto:${DEVELOPER_ABOUT.email}`}>
              <Icon name="envelope-simple" size={15} /> {DEVELOPER_ABOUT.email}
            </a>
          </div>
        </div>
      </Section>

      <NamesSheet open={names} onClose={() => setNames(false)} />
      <BillTextSheet open={billText} onClose={() => setBillText(false)} />
      <ChangePinSheet open={pin} onClose={() => setPin(false)} />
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
  order: 'One kitchen slip with the whole order. Its token is the order number (1, 2, 3…).',
  stall: 'One slip for each stall that makes something. Each stall has its own token numbers.',
  product: 'One slip for each product (all its sizes together). Each slip gets its stall\'s next token number.',
};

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
  const items = useApp((s) => s.items);
  const counters = useApp((s) => s.counters);
  const groups = useApp((s) => s.optionGroups);
  const paper = useApp((s) => s.printer.paper);
  const slips = useMemo(() => {
    if (!open) return [];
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
      ...(shop.tables ? { type: 'eat' as const, table: Math.min(4, shop.tables) } : { type: 'parcel' as const }),
      pay: 'cash', given, change: given - total, tokens, status: 'done', deviceId: '',
    };
    return buildSlips(order, { shop, counters });
  }, [open, items, counters, groups, shop]);
  return (
    <Sheet open={open} onClose={onClose} title="Sample slips" tall>
      <p className="muted">
        A made-up order with your menu. Customer bill is <b>{shop.billSlip ? 'ON' : 'OFF'}</b>, fridge slips are <b>{shop.fridgeSlips ? 'ON' : 'OFF'}</b>.
      </p>
      <div className="slip-strip in-sheet">
        {slips.map((s, i) => (
          <div className="slip-wrap" key={i}>
            <div className="slip-cap">{slipCaption(slips, i)}</div>
            <SlipView slip={s} paper={paper} />
          </div>
        ))}
      </div>
      {!slips.length && <p className="muted">Add some items to the menu first.</p>}
    </Sheet>
  );
}
