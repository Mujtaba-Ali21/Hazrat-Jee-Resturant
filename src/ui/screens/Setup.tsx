/**
 * First start: name the shop, pick a starting menu, and (optionally) set the owner PIN.
 */
import { useState } from 'react';
import { makePin } from '../../core/pin';
import { useApp } from '../../state/app';
import { SAMPLE_HINT, SAMPLE_TITLE, seedShop } from '../../brand/seed';
import { BRAND } from '../../brand';
import { firebaseConfigured } from '../../sync/firebase';
import { sync } from '../../sync/sync';
import { Field } from '../components/bits';
import { Icon } from '../components/Icon';
import { JoinSheet } from './Backup';
import { NewPinFlow, rememberPinLength } from './Pin';

export function SetupScreen() {
  const setupShop = useApp((s) => s.setupShop);
  const saveShop = useApp((s) => s.saveShop);
  const linkedShop = useApp((s) => s.linkedShop);
  const say = useApp((s) => s.say);
  const start = seedShop();
  const [kind, setKind] = useState<'sample' | 'blank' | null>(null);
  const [en, setEn] = useState(start.nameEn);
  const [ur, setUr] = useState(start.nameUr);
  // After the PIN: offer the online backup (websites lose data if the browser is cleared).
  const [askBackup, setAskBackup] = useState<{ pin: string | null } | null>(null);
  const offerBackup = firebaseConfigured;
  const [busy, setBusy] = useState(false);
  const [join, setJoin] = useState(false);
  const [code, setCode] = useState('');

  /** Create the shop (after the PIN step), then the app shows the Order screen. */
  const finish = async (pin: string | null, backup = false) => {
    if (!kind || busy) return;
    setBusy(true);
    await setupShop(kind, en, ur);
    if (pin) {
      await saveShop({ pin: makePin(pin) });
      rememberPinLength(pin.length);
    }
    if (backup) {
      try {
        const code = await sync.enableNew();
        say(`Online backup on. Shop code: ${code} (Settings → Backup)`);
      } catch (e) {
        say('Online backup could not start: ' + String((e as Error)?.message ?? e) + ' – try again in Settings → Backup.', 'error');
      }
    }
  };
  const afterPin = (pin: string | null) => (offerBackup ? setAskBackup({ pin }) : finish(pin));

  if (askBackup) {
    return (
      <div className="setup">
        <div className="setup-card">
          <div className="setup-logo">
            <Icon name="cloud-check" size={40} />
          </div>
          <h1>Online backup</h1>
          <p className="muted center">
            Copies the menu, stock and every sale to a free online backup whenever there is internet. If this browser or phone is ever cleared or lost, nothing is
            lost – and the owner can see the sales on his own phone too. Photos stay here.
          </p>
          <button className="btn primary block" disabled={busy} onClick={() => finish(askBackup.pin, true)}>
            Turn on online backup
          </button>
          <button className="btn ghost block" disabled={busy} onClick={() => finish(askBackup.pin)}>
            Not now
          </button>
        </div>
      </div>
    );
  }

  if (kind) {
    return (
      <div className="setup">
        <div className="setup-card">
          <NewPinFlow onDone={(pin) => afterPin(pin)} />
          <p className="hint center">An owner PIN keeps Insights, Stock, Menu and Settings for you. Cashiers can still take orders and print.</p>
          <button className="linkbtn center" disabled={busy} onClick={() => afterPin(null)}>
            Skip – set it later in Settings
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="setup">
      <div className="setup-card">
        <div className="setup-logo img">
          <img src={BRAND.logoUrl} alt="" />
        </div>
        <h1>Welcome</h1>
        <p className="muted center">Let’s get your shop ready. Everything is saved on this device and works without internet.</p>
        <Field label="Shop name" value={en} onChange={setEn} />
        <Field label="Shop name in Urdu" ur="دکان کا نام" value={ur} onChange={setUr} dir="rtl" />

        <div className="setup-choices">
          <button onClick={() => setKind('sample')}>
            <Icon name="bowl-food" size={26} />
            <span>
              <b>{SAMPLE_TITLE}</b>
              <small>{SAMPLE_HINT}</small>
            </span>
          </button>
          <button onClick={() => setKind('blank')}>
            <Icon name="plus-circle" size={26} />
            <span>
              <b>Start with an empty list</b>
              <small>Add your own items with photos.</small>
            </span>
          </button>
          {firebaseConfigured && (
            <button onClick={() => setJoin(true)}>
              <Icon name="link" size={26} />
              <span>
                <b>Link to my shop</b>
                <small>Already using the app on another phone? Use its shop code.</small>
              </span>
            </button>
          )}
        </div>
      </div>
      <JoinSheet open={join} code={code} setCode={setCode} onClose={() => setJoin(false)} onJoined={() => linkedShop()} />
    </div>
  );
}
