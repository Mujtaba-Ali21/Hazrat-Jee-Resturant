/**
 * Today's tokens: every order of the day, newest first.
 * Tap an order to see its slips, print one again, or cancel it (owner).
 */
import { orderPayParts } from '../../core/money';
import { typeLabel } from './Done';
import { useEffect, useMemo, useState } from 'react';
import { checkPin } from '../../core/pin';
import { rs } from '../../core/money';
import { buildSlips, tokenLabel } from '../../core/slips';
import { addDays, businessDay, clock, shortDate } from '../../core/time';
import type { Order } from '../../core/types';
import { cancelOrder, log, ordersBetween } from '../../data/repo';
import { useApp } from '../../state/app';
import { sync } from '../../sync/sync';
import { Ur } from '../components/bits';
import { Icon } from '../components/Icon';
import { Confirm, Sheet } from '../components/Sheet';
import { SlipView, slipCaption } from '../components/SlipView';
import { PinPad } from './Pin';
import { PAY_LABEL } from './Order';

export function TokensScreen() {
  const shop = useApp((s) => s.shop)!;
  const counters = useApp((s) => s.counters);
  const lastId = useApp((s) => s.last?.order.id);
  const today = businessDay(Date.now(), shop.dayStartHour);
  const [day, setDay] = useState(today);
  const [orders, setOrders] = useState<Order[]>([]);
  const [counter, setCounter] = useState<string>('all');
  const [openId, setOpenId] = useState<string | null>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let alive = true;
    ordersBetween(day, day).then((o) => alive && setOrders(o.reverse()));
    return () => {
      alive = false;
    };
  }, [day, reload, lastId]);

  const shown = useMemo(
    () => (counter === 'all' ? orders : orders.filter((o) => o.tokens.some((t) => t.counterId === counter))),
    [orders, counter],
  );
  const done = orders.filter((o) => o.status === 'done');
  const total = done.reduce((s, o) => s + o.total, 0);
  const cash = done.reduce((s, o) => s + orderPayParts(o).filter(([k]) => k === 'cash').reduce((a, [, v]) => a + v, 0), 0);
  const opened = orders.find((o) => o.id === openId) ?? null;

  return (
    <div className="screen list-screen">
      <header className="ptitle">
        <div className="l">
          <b>{day === today ? 'Today’s tokens' : 'Tokens'}</b>
          <Ur>{day === today ? 'آج کے ٹوکن' : 'ٹوکن'}</Ur>
        </div>
        <div className="daynav">
          <button className="iconbtn sm" onClick={() => setDay(addDays(day, -1))} aria-label="Day before">
            <Icon name="caret-left" size={16} />
          </button>
          <span>{day === today ? 'Today' : day === addDays(today, -1) ? 'Yesterday' : shortDate(day)}</span>
          <button className="iconbtn sm" disabled={day >= today} onClick={() => setDay(addDays(day, 1))} aria-label="Next day">
            <Icon name="caret-right" size={16} />
          </button>
        </div>
      </header>

      <div className="scroll">
        <div className="tiles three">
          <div className="tile">
            <div className="k">
              Orders <Ur>آرڈر</Ur>
            </div>
            <div className="v">{done.length}</div>
          </div>
          <div className="tile">
            <div className="k">
              Total <Ur>ٹوٹل</Ur>
            </div>
            <div className="v">{rs(total)}</div>
          </div>
          <div className="tile">
            <div className="k">
              Cash <Ur>کیش</Ur>
            </div>
            <div className="v">{rs(cash)}</div>
          </div>
        </div>

        {counters.length > 1 && shop.slipMode !== 'order' && (
          <div className="chips inline">
            <button className={`chip sm ${counter === 'all' ? 'on' : ''}`} onClick={() => setCounter('all')}>
              All
            </button>
            {counters.map((c) => (
              <button key={c.id} className={`chip sm ${counter === c.id ? 'on' : ''}`} onClick={() => setCounter(c.id)}>
                {c.name}
              </button>
            ))}
          </div>
        )}

        {shown.length === 0 ? (
          <div className="empty">
            <Icon name="receipt" size={36} />
            <b>No orders {day === today ? 'yet today' : 'on this day'}</b>
          </div>
        ) : (
          <div className="list">
            {shown.map((o) => (
              <button key={o.id} className={`orow ${o.status === 'cancelled' ? 'cxl' : ''}`} onClick={() => setOpenId(o.id)}>
                <div className="toknos">
                  {o.tokens.length ? (
                    o.tokens.slice(0, 3).map((t) => (
                      <span className="tokno" key={t.itemId}>
                        {tokenLabel(t)}
                      </span>
                    ))
                  ) : (
                    <span className="tokno muted">#{o.number}</span>
                  )}
                  {o.tokens.length > 3 && <span className="more">+{o.tokens.length - 3}</span>}
                </div>
                <div className="mid">
                  <div className="what">{o.lines.map((l) => `${l.nameEn}${l.qty > 1 ? ' ×' + l.qty : ''}`).join(', ')}</div>
                  <div className="meta">
                    <span className="tag time">{clock(o.createdAt)}</span>
                    {o.status === 'cancelled' ? (
                      <span className="tag cxl">Cancelled</span>
                    ) : (
                      <>
                        <span className="tag">{typeLabel(o)}</span>
                        {o.staff && <span className="tag">{o.staff}</span>}
                        <span className="tag">{PAY_LABEL[o.pay].en}</span>
                      </>
                    )}
                  </div>
                </div>
                <div className="amt">{rs(o.total)}</div>
              </button>
            ))}
          </div>
        )}
      </div>

      <OrderSheet
        order={opened}
        counters={counters}
        onClose={() => setOpenId(null)}
        onChanged={() => {
          setReload((r) => r + 1);
          sync.soon();
        }}
      />
    </div>
  );
}

function OrderSheet({ order, onClose, onChanged, counters }: { order: Order | null; onClose: () => void; onChanged: () => void; counters: ReturnType<typeof useApp.getState>['counters'] }) {
  const shop = useApp((s) => s.shop)!;
  const printer = useApp((s) => s.printer);
  const reprint = useApp((s) => s.reprint);
  const isUnlocked = useApp((s) => s.isUnlocked);
  const say = useApp((s) => s.say);
  const [asking, setAsking] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [pinErr, setPinErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const slipCtx = useApp((s) => s.slipCtx);
  const slips = order ? buildSlips(order, { ...slipCtx(), counters }) : [];

  const doCancel = async () => {
    if (!order) return;
    await cancelOrder(order);
    void log({ at: Date.now(), kind: 'cancel', text: `Order ${order.number} cancelled from Tokens`, amount: -order.total, by: useApp.getState().cashier || undefined }, useApp.getState().shop?.dayStartHour);
    say(`Order #${order.number} cancelled`);
    setAsking(false);
    onChanged();
    onClose();
  };

  return (
    <Sheet open={!!order} onClose={() => (setAsking(false), onClose())} title={order ? `Order #${order.number}` : ''} tall>
      {order && !asking && (
        <>
          <div className="facts left">
            <span className="fact">{clock(order.createdAt)}</span>
            <span className="fact">{typeLabel(order)}</span>
            {order.staff && <span className="fact">{order.staff}</span>}
            <span className="fact">{PAY_LABEL[order.pay].en}</span>
            <span className="fact strong">{rs(order.total)}</span>
            {order.status === 'cancelled' && <span className="fact bad">Cancelled</span>}
          </div>
          <div className="slip-strip in-sheet">
            {slips.map((s, i) => (
              <div className="slip-wrap" key={i}>
                <div className="slip-cap">
                  <span>{slipCaption(slips, i)}</span>
                  <button
                    className="linkbtn"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      await reprint(order, i);
                      setBusy(false);
                    }}
                  >
                    <Icon name="printer" size={15} /> Print this
                  </button>
                </div>
                <SlipView slip={s} paper={printer.paper} />
              </div>
            ))}
          </div>
          <div className="row-btns">
            <button
              className="btn ghost"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                await reprint(order);
                setBusy(false);
              }}
            >
              <Icon name="printer" size={18} /> Print all again
            </button>
            {order.status === 'done' && (
              <button className="btn danger" onClick={() => setConfirm(true)}>
                <Icon name="x-circle" size={18} /> Cancel order
              </button>
            )}
          </div>
          {order.status === 'done' && <p className="hint">Cancelled orders stay in the list but are left out of the sales.</p>}
        </>
      )}
      <Confirm
        open={confirm}
        title={`Cancel order #${order?.number ?? ''}?`}
        text="It stays in the list, marked cancelled, and is left out of the sales. Its token numbers are not used again."
        yes="Cancel order"
        danger
        onNo={() => setConfirm(false)}
        onYes={() => {
          setConfirm(false);
          if (isUnlocked()) void doCancel();
          else setAsking(true);
        }}
      />
      {order && asking && (
        <PinPad
          title="Owner PIN to cancel"
          error={pinErr}
          onDone={(p) => {
            if (checkPin(p, shop.pin)) {
              setPinErr(null);
              void doCancel();
            } else setPinErr('Wrong PIN.');
          }}
        />
      )}
    </Sheet>
  );
}
