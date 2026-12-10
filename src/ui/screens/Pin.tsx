/**
 * Owner PIN: the lock screen for owner pages, "Forgot PIN?", and changing the PIN.
 *
 * Forgot PIN: the owner calls the developer, who tells him the reset code
 * from src/config/developer.ts (PIN_RESET_CODE). Typing it lets him set a new PIN.
 */
import { LICENCE } from '../../config/licence';
import { checkPinReset, loadLicence } from '../../data/licence';
import { useEffect, useState } from 'react';
import { checkPin, makePin, validPin } from '../../core/pin';
import { buzz } from '../../platform/device';
import { useApp } from '../../state/app';
import { Field, Ur } from '../components/bits';
import { useBackHandler } from '../components/back';
import { Icon } from '../components/Icon';
import { Keypad } from '../components/Keypad';
import { Sheet } from '../components/Sheet';

/** Dots + number keys. Calls onDone when `length` digits are typed (or on ✓ for 4–6 digit PINs). */
export function PinPad({
  title,
  ur,
  hint,
  error,
  onDone,
  length,
  children,
}: {
  /** Shown under the message (e.g. "Forgot PIN?"). */
  children?: React.ReactNode;
  title: string;
  ur?: string;
  hint?: string;
  error?: string | null;
  onDone: (pin: string) => void;
  /** Known length (checking a saved PIN), or undefined while choosing a new one (4–6). */
  length?: number;
}) {
  const [pin, setPin] = useState('');
  const [shake, setShake] = useState(false);
  useEffect(() => {
    if (error) {
      setShake(true);
      setPin('');
      const t = setTimeout(() => setShake(false), 400);
      return () => clearTimeout(t);
    }
  }, [error]);
  const max = length ?? 6;
  const press = (k: string) => {
    if (k === 'del') return setPin((p) => p.slice(0, -1));
    if (pin.length >= max) return;
    const p = pin + k;
    setPin(p);
    if (length && p.length === length) setTimeout(() => onDone(p), 120);
  };
  return (
    <div className="pinpad">
      {/* Upright: one column. On a short screen on its side: message left, keys right. */}
      <div className="pin-l">
        <div className="lockc">
          <Icon name="lock-simple" size={30} fill />
        </div>
        <div className="msg">
          <b>{title}</b>
          {ur && <Ur>{ur}</Ur>}
          {hint && <p>{hint}</p>}
          {error && <p className="err">{error}</p>}
        </div>
        <div className={`dots ${shake ? 'shake' : ''}`}>
          {Array.from({ length: length ?? Math.max(4, pin.length) }, (_, i) => (
            <i key={i} className={i < pin.length ? 'f' : ''} />
          ))}
        </div>
      </div>
      <div className="pin-r">
        <Keypad onKey={press} />
        {!length && (
          <button className="btn primary pin-ok" disabled={!validPin(pin)} onClick={() => onDone(pin)}>
            OK
          </button>
        )}
      </div>
      {children}
    </div>
  );
}

/** The page shown when an owner screen is opened while locked. */
export function PinScreen() {
  const shop = useApp((s) => s.shop);
  const unlock = useApp((s) => s.unlock);
  const back = useApp((s) => s.back);
  const [error, setError] = useState<string | null>(null);
  const [tries, setTries] = useState(0);
  const [forgot, setForgot] = useState(false);
  useBackHandler(true, () => back());
  const len = guessLength(shop?.pin ?? null);
  return (
    <div className="page pin-page">
      <header className="topnav">
        <button className="back" onClick={() => back()}>
          <Icon name="caret-left" size={20} />
          <span>Back</span>
        </button>
      </header>
      <PinPad
        title="Owner PIN"
        ur="مالک کا پن"
        hint="Sales, menu and settings are for the owner."
        error={error}
        length={len}
        onDone={(pin) => {
          if (unlock(pin)) return;
          buzz('warn');
          setTries((t) => t + 1);
          setError(tries >= 2 ? 'Wrong PIN. Forgot it? Tap "Forgot PIN" below.' : 'Wrong PIN, try again.');
        }}
      >
        <button className="linkbtn forgot" onClick={() => setForgot(true)}>
          Forgot PIN?
        </button>
      </PinPad>
      <ForgotSheet open={forgot} onClose={() => setForgot(false)} />
    </div>
  );
}

/**
 * The saved PIN's length isn't stored (only a hash), so the pad can't know it.
 * We remember it on this phone when it's set (pinLength in localStorage) – handy
 * so the pad checks right after the last digit. Falls back to "press OK".
 */
function guessLength(pin: unknown): number | undefined {
  if (!pin) return undefined;
  try {
    const n = Number(localStorage.getItem('pinLength'));
    return n >= 4 && n <= 6 ? n : undefined;
  } catch {
    return undefined;
  }
}

export function rememberPinLength(len: number | null) {
  try {
    if (len) localStorage.setItem('pinLength', String(len));
    else localStorage.removeItem('pinLength');
  } catch {
    /* private mode */
  }
}

function ForgotSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [code, setCode] = useState('');
  const [ok, setOk] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const saveShop = useApp((s) => s.saveShop);
  const unlock = useApp((s) => s.unlock);
  const close = () => {
    setCode('');
    setOk(false);
    setErr(null);
    onClose();
  };
  return (
    <Sheet open={open} onClose={close} title={ok ? 'Choose a new PIN' : 'Forgot PIN'} tall={ok}>
      {!ok ? (
        <>
          <p className="muted">WhatsApp Vyranium (<bdi dir="ltr">{LICENCE.contact.phone}</bdi>) for a PIN reset code. Paste it here to choose a new PIN. It works for 48 hours.</p>
          <Field label="Reset code" value={code} onChange={setCode} placeholder="VYR1.…" autoFocus />
          {err && <p className="err">{err}</p>}
          <button
            className="btn primary block"
            onClick={async () => {
              const st = useApp.getState().licState ?? (await loadLicence());
              if (await checkPinReset(st, code)) setOk(true);
              else setErr('That code is not right, has expired, or is for another shop.');
            }}
          >
            Continue
          </button>
        </>
      ) : (
        <NewPinFlow
          onDone={async (pin) => {
            await saveShop({ pin: makePin(pin) });
            rememberPinLength(pin.length);
            unlock(pin);
            close();
          }}
        />
      )}
    </Sheet>
  );
}

/** Type a new PIN twice. */
export function NewPinFlow({ onDone }: { onDone: (pin: string) => void }) {
  const [first, setFirst] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  return first === null ? (
    <PinPad key="a" title="New PIN" ur="نیا پن" hint="4 to 6 numbers" error={error} onDone={(p) => (setError(null), setFirst(p))} />
  ) : (
    <PinPad
      key="b"
      title="Type it again"
      ur="دوبارہ لکھیں"
      length={first.length}
      onDone={(p) => {
        if (p === first) onDone(p);
        else {
          setFirst(null);
          setError('The two PINs were different. Start again.');
        }
      }}
    />
  );
}

/** Settings → Owner PIN: set, change or remove. */
export function ChangePinSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const shop = useApp((s) => s.shop);
  const saveShop = useApp((s) => s.saveShop);
  const say = useApp((s) => s.say);
  const [step, setStep] = useState<'current' | 'new' | 'menu'>('menu');
  const [error, setError] = useState<string | null>(null);
  const [then, setThen] = useState<'change' | 'remove'>('change');
  const has = !!shop?.pin;
  const close = () => {
    setStep('menu');
    setError(null);
    onClose();
  };
  return (
    <Sheet open={open} onClose={close} title="Owner PIN" titleUr="مالک کا پن" tall={step !== 'menu'}>
      {step === 'menu' && (
        <>
          <p className="muted">
            {has
              ? 'The PIN protects Sales, Menu and Settings. Cashiers can still take orders and print.'
              : 'No PIN yet: anyone can open Sales, Menu and Settings. Set a PIN to keep them for the owner.'}
          </p>
          <button
            className="btn primary block"
            onClick={() => {
              setThen('change');
              setStep(has ? 'current' : 'new');
            }}
          >
            {has ? 'Change PIN' : 'Set a PIN'}
          </button>
          {has && (
            <button
              className="btn ghost block"
              onClick={() => {
                setThen('remove');
                setStep('current');
              }}
            >
              Remove PIN
            </button>
          )}
        </>
      )}
      {step === 'current' && (
        <PinPad
          title="Current PIN"
          ur="موجودہ پن"
          error={error}
          length={guessLength(shop?.pin)}
          onDone={async (p) => {
            if (!checkPin(p, shop?.pin ?? null)) return setError('Wrong PIN.');
            setError(null);
            if (then === 'remove') {
              await saveShop({ pin: null });
              rememberPinLength(null);
              say('PIN removed');
              close();
            } else setStep('new');
          }}
        />
      )}
      {step === 'new' && (
        <NewPinFlow
          onDone={async (p) => {
            await saveShop({ pin: makePin(p) });
            rememberPinLength(p.length);
            say('New PIN saved');
            close();
          }}
        />
      )}
    </Sheet>
  );
}

/**
 * Ask for the owner PIN before an important change (switching the shift, changing
 * its hours). With no PIN set, it asks "Are you sure?" instead.
 */
export function ConfirmPinSheet({ open, title, ur, onClose, onOk }: { open: boolean; title: string; ur?: string; onClose: () => void; onOk: () => void }) {
  const shop = useApp((s) => s.shop);
  const [error, setError] = useState<string | null>(null);
  const close = () => {
    setError(null);
    onClose();
  };
  if (!shop?.pin) {
    return (
      <Sheet open={open} onClose={close} title={title} titleUr={ur}
        foot={<button className="btn primary block" onClick={() => { onOk(); close(); }}>Yes, change it</button>}>
        <p className="muted">No owner PIN is set, so anyone can do this. Set one in Settings → Owner PIN.</p>
      </Sheet>
    );
  }
  return (
    <Sheet open={open} onClose={close} title={title} titleUr={ur} tall>
      <PinPad
        title="Owner PIN to confirm"
        ur="تصدیق کے لیے مالک کا پن"
        error={error}
        length={guessLength(shop.pin)}
        onDone={(pin) => {
          if (!checkPin(pin, shop.pin)) return setError('Wrong PIN – try again.');
          onOk();
          close();
        }}
      />
    </Sheet>
  );
}
