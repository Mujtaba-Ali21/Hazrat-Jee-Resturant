/**
 * After "Print": the big token number(s), the change to give back, and
 * Print again / Undo / New order.
 */
import { useEffect, useRef, useState } from 'react';
import { buzz, isAndroid } from '../../platform/device';
import { askBluetoothOn, whenBluetoothOn } from '../../printing/ble';
import { BT_OFF } from '../../printing/printer';
import { rs } from '../../core/money';
import { tokenLabel, tokenName } from '../../core/slips';
import { retryLastPrint, useApp } from '../../state/app';
import { Ur, useNow } from '../components/bits';
import { useBackHandler } from '../components/back';
import { Icon } from '../components/Icon';
import { SlipView, slipCaption } from '../components/SlipView';
import { PAY_LABEL } from './Order';

export function DoneScreen() {
  const last = useApp((s) => s.last)!;
  const printer = useApp((s) => s.printer);
  const newOrder = useApp((s) => s.newOrder);
  const undoLast = useApp((s) => s.undoLast);
  const reprint = useApp((s) => s.reprint);
  const open = useApp((s) => s.open);
  const skip = useApp((s) => s.skip);
  const now = useNow(250);
  const [busy, setBusy] = useState(false);
  useBackHandler(true, newOrder);

  const { order, slips, state, progress, error } = last;
  // Bluetooth was off: print by itself the moment it comes back on (rush hour – no hunting for buttons).
  const btOff = state === 'failed' && error === BT_OFF;
  useEffect(() => {
    if (!btOff) return;
    return whenBluetoothOn(() => void retryLastPrint());
  }, [btOff, order.id]);
  const undoLeft = Math.max(0, Math.ceil((last.undoUntil - now) / 1000));
  const tokens = order.tokens;
  const many = tokens.length > 1;

  return (
    <div className="done">
      {/* "Back" top-left, like most apps: closes this screen and goes back to the order screen. */}
      <header className="done-top">
        <button className="back" onClick={newOrder}>
          <Icon name="caret-left" size={20} />
          <span>Back</span>
        </button>
      </header>
      <div className="done-scroll">
        <div className="ok">
          <Status state={state} progress={progress} error={error} count={slips.length} onSkip={() => skip.now?.()} />
        </div>

        {tokens.length === 0 ? (
          <div className="big">
            <small>Order</small>
            <div className="n">{order.number}</div>
          </div>
        ) : !many ? (
          <div className="big">
            <small>Token</small>
            <div className={`n len${Math.min(5, tokenLabel(tokens[0]).length)}`}>{tokenLabel(tokens[0])}</div>
            <div className="what">{order.staff ? `With ${order.staff}` : tokenName(order, tokens[0])}</div>
          </div>
        ) : (
          <div className="bigs">
            {tokens.map((t) => (
              <div className="bigrow" key={t.itemId}>
                <span className="n">{tokenLabel(t)}</span>
                <span className="what">{tokenName(order, t)}</span>
              </div>
            ))}
          </div>
        )}

        <div className="facts">
          <span className="fact">
            <Icon name={order.type === 'parcel' ? 'bag' : order.type === 'delivery' ? 'moped' : 'armchair'} size={18} fill />
            {typeLabel(order)}
          </span>
          <span className="fact">{rs(order.total)}</span>
          <span className="fact">{PAY_LABEL[order.pay].en}</span>
          {/* With one kitchen slip the token IS the order number – don't show it twice. */}
          {!(tokens.length === 1 && tokens[0].number === order.number && tokens[0].counterId === '') && <span className="fact">Order #{order.number}</span>}
        </div>

        {order.change ? (
          <div className="note change-note">
            <Icon name="hand-coins" size={28} />
            <span className="tx">
              <span>
                Give back <b>{rs(order.change)}</b>
              </span>
              <Ur>واپس کریں</Ur>
              <small>
                Customer gave {rs(order.given ?? 0)}
              </small>
            </span>
          </div>
        ) : null}

        {(state === 'preview' || state === 'failed') && (
          <div className="slip-strip">
            {slips.map((s, i) => (
              <div className="slip-wrap" key={i}>
                <div className="slip-cap">{slipCaption(slips, i)}</div>
                <SlipView slip={s} paper={printer.paper} />
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="acts">
        <div className="two">
          {btOff && isAndroid ? (
            <button
              className="btn2"
              onClick={async () => {
                if (await askBluetoothOn()) await retryLastPrint();
              }}
            >
              <Icon name="bluetooth" size={20} />
              <span className="lbl">Turn on Bluetooth</span>
            </button>
          ) : state === 'failed' ? (
            <button
              className="btn2"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                await retryLastPrint();
                setBusy(false);
              }}
            >
              <Icon name="arrows-clockwise" size={20} />
              <span className="lbl">Try again</span>
            </button>
          ) : state === 'preview' ? (
            <button className="btn2" onClick={() => open({ name: 'printer' })}>
              <Icon name="printer" size={20} />
              <span className="lbl">Set up printer</span>
            </button>
          ) : (
            <button
              className="btn2"
              disabled={busy || state === 'printing'}
              onClick={async () => {
                setBusy(true);
                await reprint(order);
                setBusy(false);
              }}
            >
              <Icon name="printer" size={20} />
              <span className="lbl">
                Print again
                <Ur>دوبارہ پرنٹ</Ur>
              </span>
            </button>
          )}
          <UndoButton secondsLeft={undoLeft} disabled={state === 'printing'} onUndo={() => undoLast()} />
        </div>
        {state === 'failed' && (
          <button className="btn2 wide" onClick={() => open({ name: 'printer' })}>
            <Icon name="gear" size={20} />
            <span className="lbl">Printer settings</span>
          </button>
        )}
        <button className="bigbtn dark center" onClick={newOrder}>
          <Icon name="plus" size={22} />
          <span className="lbl">
            <b>New order</b>
            <Ur>نیا آرڈر</Ur>
          </span>
        </button>
      </div>
    </div>
  );
}

function Status({
  state,
  progress,
  error,
  count,
  onSkip,
}: {
  state: string;
  progress?: { index: number; count: number; waiting: number };
  error?: string;
  count: number;
  onSkip: () => void;
}) {
  if (state === 'printing') {
    if (progress?.waiting) {
      return (
        <div className="status">
          <div className="row">
            <span className="ring wait">{progress.waiting}</span>
            Tear off slip {progress.index + 1}
          </div>
          <button className="skip" onClick={onSkip}>
            Print next now
          </button>
        </div>
      );
    }
    return (
      <div className="status">
        <div className="row">
          <span className="ring spin">
            <Icon name="spinner-gap" size={18} />
          </span>
          {count === 1 ? 'Printing…' : `Printing slip ${(progress?.index ?? 0) + 1} of ${count}…`}
        </div>
      </div>
    );
  }
  if (state === 'failed') {
    return (
      <div className="status">
        <div className="row bad">
          <span className="ring bad">
            <Icon name="warning" size={18} fill />
          </span>
          Not printed – order is saved
        </div>
        <p className="err">{error}</p>
      </div>
    );
  }
  if (state === 'preview') {
    return (
      <div className="status">
        <div className="row">
          <span className="ring">
            <Icon name="check" size={18} />
          </span>
          Order saved
        </div>
        <p className="err soft">No printer set up – the slips are shown below.</p>
      </div>
    );
  }
  return (
    <div className="status">
      <div className="row">
        <span className="ring">
          <Icon name="check" size={18} />
        </span>
        {count === 1 ? 'Slip printed' : `${count} slips printed`}
      </div>
      <Ur>ٹوکن پرنٹ ہو گیا</Ur>
    </div>
  );
}

/**
 * Undo.
 *  • First 10 seconds: a normal tap undoes (the countdown shows in the circle).
 *  • After that it still works, but only by PRESSING AND HOLDING for 1.5 s –
 *    the button fills up while held, so a stray tap can't undo an order by mistake.
 *    Let go early and it empties again.
 */
const HOLD_MS = 1500;

function UndoButton({ secondsLeft, disabled, onUndo }: { secondsLeft: number; disabled: boolean; onUndo: () => void }) {
  const say = useApp((s) => s.say);
  const [holding, setHolding] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const quick = secondsLeft > 0;

  const stop = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    setHolding(false);
  };
  useEffect(() => stop, []);

  if (quick) {
    return (
      <button className="btn2" disabled={disabled} onClick={onUndo}>
        <span className="cd">{secondsLeft}</span>
        <span className="lbl">
          Undo
          <Ur>واپس لیں</Ur>
        </span>
      </button>
    );
  }

  return (
    <button
      className={`btn2 hold ${holding ? 'holding' : ''}`}
      disabled={disabled}
      style={{ ['--hold' as string]: `${HOLD_MS}ms` }}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        buzz('tap');
        setHolding(true);
        timer.current = setTimeout(() => {
          timer.current = null;
          setHolding(false);
          buzz('ok');
          onUndo();
        }, HOLD_MS);
      }}
      onPointerUp={() => {
        if (timer.current) say('Keep holding the button to undo');
        stop();
      }}
      onPointerLeave={stop}
      onPointerCancel={stop}
      onContextMenu={(e) => e.preventDefault()}
    >
      <span className="hold-fill" aria-hidden="true" />
      <span className="hold-ring" aria-hidden="true">
        <svg viewBox="0 0 36 36">
          <circle className="track" cx="18" cy="18" r="15" />
          <circle className="bar" cx="18" cy="18" r="15" pathLength="100" />
        </svg>
        <Icon name="arrow-counter-clockwise" size={14} />
      </span>
      <span className="lbl">
        {holding ? 'Keep holding…' : 'Hold to undo'}
        <Ur>دبا کر رکھیں</Ur>
      </span>
    </button>
  );
}

/** Takeaway · Dine-in (table 4) · Delivery */
export function typeLabel(o: { type: string; table?: number }): string {
  return o.type === 'parcel' ? 'Takeaway' : o.type === 'delivery' ? 'Delivery' : o.table ? `Table ${o.table}` : 'Dine-in';
}
