/**
 * Licence screens (see core/licence.ts for the rules):
 *   LicenceBar    – thin bar on the order screen: "DEMO · 5 days left" / "Licence ends in 2 days"
 *   LicenceScreen – Settings → Licence: status, enter a code, contact Vyranium
 *   LockScreen    – covers the app when it may not be used (demo over, unpaid, switched off, clock wrong)
 *
 * The owner's data is never held hostage: the lock screen always lets him save
 * a backup file of everything (menu, photos, all sales).
 */
import { useState } from 'react';
import { LICENCE } from '../../config/licence';
import type { LicenceStatus } from '../../core/licence';
import { saveBackupFile } from '../../data/backup';
import { JoinSheet, useSync } from './Backup';
import { useApp } from '../../state/app';
import { Page, Row, Section, useT } from '../components/bits';
import { Icon } from '../components/Icon';

const PLAN: Record<string, string> = { demo: 'Demo', monthly: 'Monthly', yearly: 'Yearly', lifetime: 'Lifetime' };

/** One line about the licence, for the bar and the settings row. */
export function licenceText(L: LicenceStatus, ordersToday: number): string {
  const days = (n: number) => `${n} day${n === 1 ? '' : 's'}`;
  switch (L.kind) {
    case 'demo':
      return `DEMO · ${days(L.daysLeft)} left · ${Math.min(ordersToday, LICENCE.demoOrdersPerDay)}/${LICENCE.demoOrdersPerDay} orders today`;
    case 'demo-over':
      return 'Demo has ended';
    case 'active':
      return L.plan === 'lifetime' ? 'Licensed' : `Licensed until ${prettyDate(L.until)}`;
    case 'grace':
      return `Licence ended – locks in ${days(L.daysLeft)}. Please pay.`;
    case 'expired':
      return 'Licence ended';
    case 'revoked':
      return 'Switched off by Vyranium';
    case 'clock':
      return "Phone's date/time is wrong";
  }
}

export function licenceTextUr(L: LicenceStatus, ordersToday: number): string {
  switch (L.kind) {
    case 'demo':
      return `ڈیمو · ${L.daysLeft} دن باقی · آج ${Math.min(ordersToday, LICENCE.demoOrdersPerDay)}/${LICENCE.demoOrdersPerDay} آرڈر`;
    case 'demo-over':
      return 'ڈیمو ختم ہو گیا';
    case 'active':
      return L.plan === 'lifetime' ? 'لائسنس یافتہ' : `لائسنس ${L.until ?? ''} تک`;
    case 'grace':
      return `لائسنس ختم – ${L.daysLeft} دن میں بند ہو جائے گی۔ ادائیگی کریں۔`;
    case 'expired':
      return 'لائسنس ختم';
    case 'revoked':
      return 'وائرینیم نے بند کر دیا';
    case 'clock':
      return 'فون کی تاریخ / وقت غلط ہے';
  }
}

function prettyDate(ymd?: string): string {
  if (!ymd) return '';
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

/** Shown on the order screen while it's a demo, or the licence is about to end. */
export function LicenceBar() {
  const L = useApp((s) => s.licence);
  const ordersToday = useApp((s) => s.ordersToday);
  const open = useApp((s) => s.open);
  const t = useT();
  const soon = L.kind === 'active' && L.plan !== 'lifetime' && L.daysLeft <= 5;
  if (!L.demo && L.kind !== 'grace' && !soon) return null;
  const bad = L.kind === 'grace' || soon;
  return (
    <button className={`licbar ${bad ? 'bad' : ''}`} onClick={() => open({ name: 'licence' })}>
      <Icon name={bad ? 'warning' : 'lock-key'} size={15} fill />
      <span>{soon ? t(`Licence ends in ${L.daysLeft} day${L.daysLeft === 1 ? '' : 's'} – renew`, `لائسنس ${L.daysLeft} دن میں ختم – تجدید کریں`) : t(licenceText(L, ordersToday), licenceTextUr(L, ordersToday))}</span>
      <b>{L.demo ? t('Activate', 'فعال کریں') : t('Renew', 'تجدید')}</b>
    </button>
  );
}

/** Paste box + "Activate" button. */
function CodeBox({ onDone }: { onDone?: () => void }) {
  const enterLicence = useApp((s) => s.enterLicence);
  const say = useApp((s) => s.say);
  const [code, setCode] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <div className="codebox">
      <textarea
        className="input area mono"
        rows={4}
        value={code}
        onChange={(e) => setCode(e.target.value)}
        placeholder="Paste the licence code here (it starts with VYR1.)"
        spellCheck={false}
        autoCapitalize="off"
        autoCorrect="off"
      />
      {err && <p className="err">{err}</p>}
      <button
        className="btn primary block"
        disabled={busy || code.trim().length < 20}
        onClick={async () => {
          setBusy(true);
          const e = await enterLicence(code);
          setBusy(false);
          if (e === 'QUEUED') {
            setErr(null);
            setCode('');
            say('Saved – this change starts at the time Vyranium set.');
            onDone?.();
            return;
          }
          setErr(e);
          if (!e) {
            setCode('');
            say('Code applied – thank you!');
            onDone?.();
          }
        }}
      >
        <Icon name="lock-simple-open" size={18} fill /> Activate
      </button>
    </div>
  );
}

function Contact() {
  const L = useApp((s) => s.licence);
  const shop = useApp((s) => s.shop);
  const text = encodeURIComponent(
    `Assalam o Alaikum, I need a licence code for ${shop?.nameEn ?? 'my shop'}` + (L.id ? ` (licence ${L.id})` : '') + '.',
  );
  return (
    <div className="contact">
      <a className="btn ghost" href={`https://wa.me/${LICENCE.contact.whatsapp}?text=${text}`} target="_blank" rel="noreferrer">
        <Icon name="info" size={18} /> WhatsApp <bdi dir="ltr">{LICENCE.contact.phone}</bdi>
      </a>
      <p className="hint center">{LICENCE.contact.name}</p>
    </div>
  );
}

export function LicenceScreen() {
  const L = useApp((s) => s.licence);
  const st = useApp((s) => s.licState);
  const ordersToday = useApp((s) => s.ordersToday);
  const refreshLicence = useApp((s) => s.refreshLicence);
  const say = useApp((s) => s.say);
  const back = useApp((s) => s.back);
  const openScreen = useApp((s) => s.open);
  const syncInfo = useSync();
  const [join, setJoin] = useState(false);
  const [shopCode, setShopCode] = useState('');
  return (
    <Page title="Licence" ur="لائسنس">
      <JoinSheet open={join} code={shopCode} setCode={setShopCode} onClose={() => setJoin(false)} />
      <Section title="This app">
        <Row title={licenceText(L, ordersToday)} hint={L.id ? `Licence ${L.id} · ${PLAN[L.plan ?? 'monthly']}${L.name ? ` · ${L.name}` : ''}` : 'No licence code yet – this is the demo.'} />
        {L.demo && (
          <Row
            title="Demo limits"
            hint={`Works for ${LICENCE.demoDays} days, up to ${LICENCE.demoOrdersPerDay} orders a day, and every slip says DEMO. A licence code removes all of this.`}
          />
        )}
        {L.demo && (
          <Row
            title="Already activated on another phone, tablet or the website?"
            hint={syncInfo.shopCode ? `This device is in shop ${syncInfo.shopCode} – that one is probably in a different shop. Tap to link this device to the right shop with its shop code.` : 'Tap to link this device to that shop with its shop code (on that device: Settings → Backup). The licence comes over by itself.'}
            onClick={() => setJoin(true)}
            chevron
          />
        )}
        {!L.demo && (
          <Row
            title="Use it on other devices"
            hint={syncInfo.shopCode && syncInfo.status !== 'off'
              ? `On the other phone, tablet or website: first screen → “Link to my shop” (or Settings → Backup → Link to my shop) → type ${syncInfo.shopCode}. The licence, menu and sales come over by themselves.`
              : 'Turn on Online backup here first (Settings → Backup). Then link the other devices with this shop’s code – the licence goes to them by itself.'}
            onClick={() => openScreen({ name: 'backup' })}
            chevron
          />
        )}
        {LICENCE.url && st?.payload && (
          <Row
            title="Check for a new code"
            hint={st.lastOnline ? `Last checked ${new Date(st.lastOnline).toLocaleString('en-GB')}` : 'Needs internet. Renewals arrive by themselves.'}
            onClick={async () => {
              await refreshLicence(true);
              say('Checked');
            }}
            chevron
          />
        )}
      </Section>
      <Controls />
      <Section title={L.demo || !L.usable ? 'Activate' : 'Enter a new code'} hint="You get the code from Vyranium on WhatsApp after paying. Copy the whole message and paste it here.">
        <div className="pad">
          <CodeBox onDone={back} />
        </div>
      </Section>
      <Contact />
    </Page>
  );
}

/** Covers the whole app when it may not be used. */
export function LockScreen() {
  const L = useApp((s) => s.licence);
  const shop = useApp((s) => s.shop);
  const say = useApp((s) => s.say);
  const [busy, setBusy] = useState(false);
  const title: Record<string, string> = {
    'demo-over': 'The demo has ended',
    expired: 'Your licence has ended',
    revoked: 'This app has been switched off',
    clock: "Your phone's date and time are wrong",
  };
  const text: Record<string, string> = {
    'demo-over': 'Thank you for trying the app. To keep using it, get a licence from Vyranium.',
    expired: 'Please pay the monthly fee to Vyranium and enter the new code. All your data is safe.',
    revoked: 'Please contact Vyranium. All your data is safe.',
    clock: 'Set the correct date and time (Settings → Date & time → Automatic), then open the app again.',
  };
  return (
    <div className="lockscreen">
      <div className="lock-card">
        <div className="lock-ic">
          <Icon name={L.kind === 'clock' ? 'clock' : 'lock-key'} size={34} fill />
        </div>
        <h1>{title[L.kind] ?? 'Locked'}</h1>
        <p className="muted center">{text[L.kind]}</p>
        {L.kind !== 'clock' && <CodeBox />}
        <Contact />
        <button
          className="linkbtn center"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await saveBackupFile(shop?.nameEn ?? 'Shop');
              say('Backup file saved');
            } catch (e) {
              say(String((e as Error)?.message ?? e), 'error');
            }
            setBusy(false);
          }}
        >
          <Icon name="cloud-arrow-up" size={16} /> Save a backup file of my data
        </button>
      </div>
    </div>
  );
}

const FEATURE_NAMES: [keyof import('../../core/licence').Features, string][] = [
  ['inv', 'Stock / inventory'], ['ins', 'Detailed insights'], ['exp', 'Expenses & profit'], ['del', 'Delivery orders'], ['sync', 'Online sync & backup'],
];

/** What Vyranium has set for this shop (from the code): features, bill rules, locked settings, waiting changes. */
function Controls() {
  const L = useApp((s) => s.licence);
  const st = useApp((s) => s.licState);
  const on = (k: (typeof FEATURE_NAMES)[number][0]) => (k === 'ins' ? L.features.ins >= 2 : !!L.features[k]);
  const rc = L.rc;
  const bill: string[] = [];
  if (rc.cr) bill.push(rc.cr.length ? `Credit: ${rc.cr.join(' / ')}` : 'No credit line');
  if (rc.ad) bill.push(`Extra line: ${rc.ad}`);
  if (rc.hd) bill.push('Header set by Vyranium');
  if (rc.ft) bill.push('Footer set by Vyranium');
  if (rc.hide?.length) bill.push(`Hidden: ${rc.hide.join(', ')}`);
  return (
    <Section title="Set by Vyranium" ur="وائرینیم کی ترتیبات" hint="These come inside the signed code and can't be changed on this device.">
      <div className="pad">
        <div className="feat-list">
          {FEATURE_NAMES.map(([k, n]) => (
            <span key={k} className={`feat ${on(k) ? 'on' : 'off'}`}>
              <Icon name={on(k) ? 'check-circle' : 'prohibit'} size={15} fill /> {n}
            </span>
          ))}
          {L.features.dev > 0 && <span className="feat on"><Icon name="device-mobile" size={15} /> Up to {L.features.dev} devices</span>}
        </div>
        {bill.length > 0 && <p className="muted small">Bills – {bill.join(' · ')}</p>}
        {L.locked.length > 0 && <p className="muted small">Locked settings: {L.locked.join(', ')}</p>}
        {(st?.queue ?? []).map((q) => (
          <p key={q.payload.i} className="small"><Icon name="clock" size={14} /> A change from Vyranium starts {new Date(q.payload.at ?? 0).toLocaleString('en-GB')}.</p>
        ))}
      </div>
    </Section>
  );
}
