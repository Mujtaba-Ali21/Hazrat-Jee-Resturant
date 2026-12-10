/**
 * The Order screen – where the cashier spends the whole day.
 *
 *   Tap a picture        → adds 1 (with the usual toppings)
 *   Tap a size button    → adds 1 of that size
 *   Press and hold       → opens the choices (size, masala, sauces, extras, how many)
 *   –  on a picture      → takes 1 away
 *   The dark bar         → open the order (cash, change, eat here / parcel)
 *   Print                → saves the order and prints one slip per product
 */
import { BRAND } from '../../brand';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { cartCount, cartTotal, defaultChoices, lineDetail, lineTotal, qtyInCart } from '../../core/cart';
import { quickCash, rs } from '../../core/money';
import { groupLines, tokenLabel } from '../../core/slips';
import type { Item, OptionGroup, PayMethod } from '../../core/types';
import { useApp } from '../../state/app';
import { L, Ur, Seg, usePress, useT } from '../components/bits';
import { onShift } from '../../core/shifts';
import { FoodImage } from '../components/Food';
import { Icon } from '../components/Icon';
import { LicenceBar } from './Licence';
import { UdharPicker } from './Khata';
import { UpdateBar } from './More';
import { Keypad } from '../components/Keypad';
import { Sheet } from '../components/Sheet';

export const PAY_LABEL: Record<PayMethod, { en: string; ur: string }> = {
  cash: { en: 'Cash', ur: 'کیش' },
  online: { en: 'Online', ur: 'آن لائن' },
  jazzcash: { en: 'Online', ur: 'آن لائن' },
  easypaisa: { en: 'Online', ur: 'آن لائن' },
  card: { en: 'Card', ur: 'کارڈ' },
  udhar: { en: 'Udhar', ur: 'ادھار' },
};

export function OrderScreen() {
  const items = useApp((s) => s.items);
  const categories = useApp((s) => s.categories);
  const cart = useApp((s) => s.cart);
  const printer = useApp((s) => s.printer);
  const open = useApp((s) => s.open);
  const shifts = useApp((s) => s.shop?.shifts);
  useApp((s) => s.clockTick); // redraw every minute: the menu follows the clock
  useApp((s) => s.shiftManual); // redraw when the menu is switched by hand
  const shift = useApp((s) => s.shiftNow)();
  const t = useT();
  const [cat, setCat] = useState<string>('all');
  const [q, setQ] = useState<string | null>(null);
  const [optionsFor, setOptionsFor] = useState<{ item: Item; sizeId?: string } | null>(null);
  const [cartOpen, setCartOpen] = useState(false);
  const wide = useWide();
  const panel = wide && cart.length > 0;
  // When the order panel opens (first item) or closes, the menu gets narrower / wider and its
  // rows move. Keep the card that was just tapped exactly where it was under the finger.
  const scrollRef = useRef<HTMLDivElement>(null);
  const anchor = useRef<{ id: string; top: number; rects: Map<string, DOMRect> } | null>(null);
  /** On every touch: where the cards on screen are now (the tapped one, or the first one, is the anchor). */
  const rememberAnchor = (e: React.PointerEvent) => {
    const sc = scrollRef.current;
    if (!sc) return;
    const box = sc.getBoundingClientRect();
    const rects = new Map<string, DOMRect>();
    sc.querySelectorAll('[data-item]').forEach((el) => {
      const r = el.getBoundingClientRect();
      if (r.bottom > box.top && r.top < box.bottom) rects.set(el.getAttribute('data-item')!, r);
    });
    const tapped = (e.target as Element).closest('[data-item]');
    const id = tapped && sc.contains(tapped) ? tapped.getAttribute('data-item')! : rects.keys().next().value;
    anchor.current = id ? { id, top: rects.get(id)?.top ?? 0, rects } : null;
  };
  const firstPanel = useRef(true);
  useLayoutEffect(() => {
    if (firstPanel.current) return void (firstPanel.current = false);
    const a = anchor.current;
    const sc = scrollRef.current;
    if (!a || !sc) return;
    const el = sc.querySelector(`[data-item="${CSS.escape(a.id)}"]`);
    if (el) sc.scrollTop += el.getBoundingClientRect().top - a.top;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    // Each card glides from where it was to where it is now (no jump).
    sc.querySelectorAll<HTMLElement>('[data-item]').forEach((card) => {
      const old = a.rects.get(card.getAttribute('data-item')!);
      if (!old) return;
      const now = card.getBoundingClientRect();
      const dx = old.left - now.left, dy = old.top - now.top;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1 && Math.abs(old.width - now.width) < 1) return;
      card.animate(
        [{ transformOrigin: 'top left', transform: `translate(${dx}px, ${dy}px) scale(${old.width / now.width}, ${old.height / now.height})` }, { transformOrigin: 'top left', transform: 'none' }],
        { duration: 280, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' },
      );
    });
  }, [panel]);

  // Items with no price yet (coming soon, or only used inside deals) stay off the order screen,
  // and so do items of the other menu (day / evening).
  const visible = useMemo(() => items.filter((i) => !i.deleted && i.sizes.some((z) => z.price > 0) && onShift(i, shift)), [items, shift]);
  // Day items still waiting for a price (biryani, pulao, nashta…): say so, so the owner knows where they are.
  const unpriced = useMemo(() => (shift === 'day' ? items.filter((i) => !i.deleted && i.shift === 'day' && !i.sizes.some((z) => z.price > 0)) : []), [items, shift]);
  const go = useApp((s) => s.go);
  const usedCats = useMemo(() => categories.filter((c) => visible.some((i) => i.categoryId === c.id)), [categories, visible]);
  const ql = (q ?? '').trim().toLowerCase();

  // Items grouped under their food group (category), in the owner's order.
  const sections = useMemo(() => {
    if (ql) {
      const hits = visible.filter((i) => `${i.nameEn} ${i.nameUr} ${i.desc ?? ''}`.toLowerCase().includes(ql));
      return [{ cat: { id: 'search', nameEn: 'Found', nameUr: 'ملے', sort: 0, updatedAt: 0 }, items: hits }];
    }
    const current = usedCats.some((c) => c.id === cat) ? cat : 'all';
    const cats = usedCats.filter((c) => current === 'all' || c.id === current);
    const out = cats.map((c) => ({ cat: c, items: visible.filter((i) => i.categoryId === c.id) })).filter((s) => s.items.length);
    if (current === 'all') {
      const orphans = visible.filter((i) => !categories.some((c) => c.id === i.categoryId));
      if (orphans.length) out.push({ cat: { id: 'other', nameEn: 'Other', nameUr: 'دیگر', sort: 999, updatedAt: 0 }, items: orphans });
    }
    return out;
  }, [visible, usedCats, categories, cat, ql]);
  const curCat = usedCats.some((c) => c.id === cat) ? cat : 'all';

  const screen = (
    <div className="screen order-screen">
      <header className="appbar">
        <Logo />
        <div className="sp" />
        <NextPill />
        <button className={`iconbtn ${q !== null ? 'on' : ''}`} onClick={() => setQ(q === null ? '' : null)} aria-label="Search">
          <Icon name={q === null ? 'magnifying-glass' : 'x'} size={21} />
        </button>
        <button className="iconbtn" onClick={() => open({ name: 'printer' })} aria-label="Printer">
          <Icon name="printer" size={21} />
          <span className={`dot ${printer.kind === 'none' ? 'bad' : printer.kind === 'preview' ? 'meh' : ''}`} />
        </button>
        <button className="iconbtn" onClick={() => open({ name: 'settings' })} aria-label="Settings">
          <Icon name="gear" size={21} />
        </button>
      </header>

      <LicenceBar />
      <UpdateBar />

      {q !== null ? (
        <div className="searchbar">
          <Icon name="magnifying-glass" size={18} />
          <input autoFocus className="input" placeholder={t('Search the menu…', 'مینو میں تلاش کریں…')} value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      ) : (
        <nav className="chips" aria-label="Menu groups">
          {shifts?.on && <ShiftChip />}
          <button className={`chip ${curCat === 'all' ? 'on' : ''}`} onClick={() => setCat('all')}>
            <L en="All" ur="سب" />
          </button>
          {usedCats.map((c) => (
            <button key={c.id} className={`chip ${curCat === c.id ? 'on' : ''}`} onClick={() => setCat(c.id)}>
              <L en={c.nameEn} ur={c.nameUr} />
            </button>
          ))}
        </nav>
      )}

      <div ref={scrollRef} className={`scroll menu-scroll ${cart.length ? 'with-bar' : ''}`}>
        {printer.kind === 'none' && (
          <button className="banner" onClick={() => open({ name: 'printer' })}>
            <Icon name="printer" size={22} />
            <span className="tx">
              <b><L en="No printer set up yet" ur="ابھی پرنٹر نہیں لگا" /></b>
              <span>{t('Slips will show on the screen. Tap to set up the printer.', 'پرچیاں اسکرین پر نظر آئیں گی۔ پرنٹر لگانے کے لیے یہاں دبائیں۔')}</span>
            </span>
            <Icon name="caret-right" size={16} />
          </button>
        )}
        {unpriced.length > 0 && !ql && (
          <button className="banner soft" onClick={() => go('menu')}>
            <Icon name="tag" size={22} />
            <span className="tx">
              <b>{t(`${unpriced.length} day item${unpriced.length > 1 ? 's' : ''} need a price`, `${unpriced.length} دن کے آئٹم کی قیمت باقی ہے`)}</b>
              <span>{t(`${unpriced.slice(0, 3).map((i) => i.nameEn).join(', ')}${unpriced.length > 3 ? '…' : ''} – they show here once the owner sets a price in Menu.`, 'مینو میں قیمت لگائیں، پھر یہاں نظر آئیں گے۔')}</span>
            </span>
            <Icon name="caret-right" size={16} />
          </button>
        )}
        {sections.length === 0 && (
          <div className="empty">
            <Icon name="bowl-food" size={36} />
            <b>{ql ? t('Nothing found', 'کچھ نہیں ملا') : t('No items yet', 'ابھی کوئی آئٹم نہیں')}</b>
            <span>{ql ? t('Try another word.', 'کوئی اور لفظ لکھیں۔') : t('Add your items in the Menu tab.', 'مینو والے حصے میں آئٹم ڈالیں۔')}</span>
          </div>
        )}
        {sections.map((s) => (
          <section key={s.cat.id} className="menu-sec">
            {(curCat === 'all' || ql) && sections.length > 1 && (
              <h3 className="menu-h">
                <L en={s.cat.nameEn} ur={s.cat.nameUr} />
              </h3>
            )}
            {/* Items with sizes (wide cards) flow in their own row and stretch to fill it, so no
                empty hole is ever left beside them; the normal cards follow in the grid. */}
            {s.items.some((it) => it.sizes.length > 1) && (
              <div className="hero-flow">
                {s.items.filter((it) => it.sizes.length > 1).map((it) => (
                  <HeroCard key={it.id} item={it} onOptions={(sizeId) => setOptionsFor({ item: it, sizeId })} />
                ))}
              </div>
            )}
            {s.items.some((it) => it.sizes.length <= 1) && (
              <div className="grid">
                {s.items.filter((it) => it.sizes.length <= 1).map((it) => (
                  <ItemCard key={it.id} item={it} onOptions={() => setOptionsFor({ item: it })} />
                ))}
              </div>
            )}
          </section>
        ))}
      </div>

      {cart.length > 0 && !wide && <OrderBar onOpen={() => setCartOpen(true)} />}

      <OptionsSheet pick={optionsFor} onClose={() => setOptionsFor(null)} />
      {!wide && <CartSheet open={cartOpen && cart.length > 0} onClose={() => setCartOpen(false)} />}
    </div>
  );
  // Nothing picked yet: the menu gets the whole width; the order panel appears with the first item.
  // The same wrapper stays in both cases, so the menu keeps its scroll place when the panel appears.
  return (
    <div className={`order-wrap ${panel ? 'order-wide' : ''}`} onPointerDownCapture={rememberAnchor}>
      {screen}
      {panel && <CartSheet open panel onClose={() => {}} />}
    </div>
  );
}

/** The shop's logo at the top (from the menu card), with the shop name next to it. */
export function Logo() {
  const shop = useApp((s) => s.shop);
  const name = shop?.nameEn ?? BRAND.nameEn;
  const ownLogo = BRAND.logoMatch.test(name);
  return (
    <div className="logo logo-cb">
      {ownLogo ? <img src={BRAND.logoUrl} alt="" className="cb-img" /> : <span className="mark"><Icon name="hamburger" size={19} fill /></span>}
      <span className="t">
        <b>{name}</b>
        {shop?.nameUr && <Ur className="small">{shop.nameUr}</Ur>}
      </span>
    </div>
  );
}

/** Which shift is on (read only – the owner changes it in Settings → Shifts). */
function ShiftChip() {
  const s = useApp((x) => x.shop?.shifts)!;
  useApp((x) => x.shiftManual);
  useApp((x) => x.clockTick);
  const shift = useApp((x) => x.shiftNow)();
  const t = useT();
  return (
    <span className={`shiftchip ${shift}`} title="Shift">
      <Icon name={shift === 'day' ? 'sun' : 'moon'} size={15} fill />
      {shift === 'day' ? t(s.dayName || 'Day shift', s.dayNameUr || 'دن کی شفٹ') : t('Evening', 'شام')}
    </span>
  );
}

/** "Next tokens  Fries 32  Burger 13": the numbers the next slips will get. */
function NextPill() {
  const counters = useApp((s) => s.counters);
  const items = useApp((s) => s.items);
  const next = useApp((s) => s.next);
  const fridgeSlips = useApp((s) => s.shop?.fridgeSlips ?? false);
  const mode = useApp((s) => s.shop?.slipMode ?? 'product');
  const t = useT();
  // One kitchen slip per order: the token is simply the next order number.
  if (mode === 'order') {
    return (
      <div className="tokpill" title="Next token number">
        <span className="l">{t('Next token', 'اگلا ٹوکن')}</span>
        <span className="n">{next.orderNo}</span>
      </div>
    );
  }
  const used = counters.filter((c) => items.some((i) => i.counterId === c.id && !i.deleted && (fridgeSlips || !i.fridge)));
  if (!used.length) return null;
  // One stall: "NEXT TOKEN 32". Several: each stall's next number with its short name.
  return (
    <div className="tokpill" title="Next token numbers">
      <span className="l">{used.length === 1 ? 'Next token' : 'Next'}</span>
      <span className="n">
        {used.slice(0, 3).map((c) => (
          <span key={c.id}>
            {used.length > 1 && <small>{c.name.split(/[\s&]+/)[0]}</small>}
            {tokenLabel({ code: c.code, number: next.tokens[c.id] ?? next.first })}
          </span>
        ))}
      </span>
    </div>
  );
}

/** A normal item: one price. Tap = add one, hold = choices. */
function ItemCard({ item, onOptions }: { item: Item; onOptions: () => void }) {
  const tapItem = useApp((s) => s.tapItem);
  const minusItem = useApp((s) => s.minusItem);
  const qty = useApp((s) => qtyInCart(s.cart, item.id));
  const press = usePress(() => tapItem(item), onOptions);
  const out = !item.available;
  return (
    <div className={`card ${qty ? 'on' : ''} ${out ? 'out' : ''}`} data-item={item.id}>
      <button className="card-hit" {...press} disabled={out} aria-label={`Add ${item.nameEn}`}>
        <div className="well">
          <FoodImage item={item} />
          {out && <span className="soldtag"><L en="Sold out" ur="ختم" /></span>}
        </div>
        <div className="tx">
          <div className="en">{item.nameEn}</div>
          <Ur className="card-ur">{item.nameUr}</Ur>
          {item.desc && <div className="desc">{item.desc}</div>}
          <div className="pr">
            {rs(item.sizes[0]?.price ?? 0)}
            {item.sizes[0]?.nameEn && <small>{item.sizes[0].nameEn}</small>}
            {item.optionGroupIds.length > 0 && <Icon name="sliders-horizontal" size={13} className="opt-hint" />}
          </div>
        </div>
      </button>
      {qty > 0 && (
        <>
          <span key={qty} className="badge">{qty}</span>
          <button className="minus" onClick={() => minusItem(item.id)} aria-label={`Remove one ${item.nameEn}`}>
            <Icon name="minus" size={16} />
          </button>
        </>
      )}
    </div>
  );
}

/** An item with sizes (fries Rs 50 / 100 / 150…): one button per size. */
function HeroCard({ item, onOptions }: { item: Item; onOptions: (sizeId?: string) => void }) {
  const tapItem = useApp((s) => s.tapItem);
  const minusItem = useApp((s) => s.minusItem);
  const cart = useApp((s) => s.cart);
  const groups = useApp((s) => s.optionGroups);
  const total = qtyInCart(cart, item.id);
  const out = !item.available;
  const head = usePress(() => onOptions(), () => onOptions());
  const defaults = defaultChoices(item, groups)
    .map((id) => groups.flatMap((g) => g.choices).find((c) => c.id === id)?.nameEn)
    .filter(Boolean)
    .join(', ');
  return (
    <div className={`hero ${total ? 'on' : ''} ${out ? 'out' : ''}`} data-item={item.id}>
      <button className="hero-top" {...head} disabled={out}>
        <div className="well">
          <FoodImage item={item} />
        </div>
        <div className="hero-t">
          <div className="nm">{item.nameEn}</div>
          <Ur className="hur">{item.nameUr}</Ur>
          <div className="sub">
            {out ? (
              <span className="outtag">Sold out</span>
            ) : item.optionGroupIds.length ? (
              <>
                <Icon name="sliders-horizontal" size={14} />
                <span>{defaults || 'Hold for choices'}</span>
              </>
            ) : (
              <>
                <Icon name="hand-tap" size={14} />
                <span>Tap a size</span>
              </>
            )}
          </div>
        </div>
      </button>
      {total > 0 && (
        <button className="minus hero-minus" onClick={() => minusItem(item.id)} aria-label={`Remove one ${item.nameEn}`}>
          <Icon name="minus" size={16} />
        </button>
      )}
      <div className="sizes">
        {item.sizes.map((s) => (
          <SizeButton key={s.id} item={item} sizeId={s.id} disabled={out} onTap={() => tapItem(item, s.id)} onLong={() => onOptions(s.id)} />
        ))}
      </div>
    </div>
  );
}

function SizeButton({ item, sizeId, disabled, onTap, onLong }: { item: Item; sizeId: string; disabled: boolean; onTap: () => void; onLong: () => void }) {
  const qty = useApp((s) => qtyInCart(s.cart, item.id, sizeId));
  const press = usePress(onTap, onLong);
  const size = item.sizes.find((s) => s.id === sizeId)!;
  return (
    <button className={`sz ${qty ? 'on' : ''}`} {...press} disabled={disabled}>
      {size.nameEn && <small>{size.nameEn}</small>}
      <span>{rs(size.price)}</span>
      {qty > 0 && <span className="badge">{qty}</span>}
    </button>
  );
}

/** The dark bar at the bottom: items + total, and the Print button. */
function OrderBar({ onOpen }: { onOpen: () => void }) {
  const cart = useApp((s) => s.cart);
  const placeOrder = useApp((s) => s.placeOrder);
  const count = cartCount(cart);
  const [busy, setBusy] = useState(false);
  return (
    <div className="orderbar">
      <button className="ob-open" onClick={onOpen}>
        <span className="up">
          <Icon name="caret-up" size={16} />
        </span>
        <span className="sum">
          <small>
            {count} item{count > 1 ? 's' : ''}
          </small>
          <b>{rs(cartTotal(cart))}</b>
        </span>
      </button>
      <button
        className="printbtn"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          await placeOrder();
          setBusy(false);
        }}
      >
        <Icon name="printer" size={24} fill />
        <span className="lbl">
          <b>Print</b>
          <Ur>پرنٹ</Ur>
        </span>
      </button>
    </div>
  );
}

/* ───────────────────────── Choices sheet (press and hold) ───────────────────────── */

function OptionsSheet({ pick, onClose }: { pick: { item: Item; sizeId?: string } | null; onClose: () => void }) {
  const groups = useApp((s) => s.optionGroups);
  const addPick = useApp((s) => s.addPick);
  const item = pick?.item;
  const [state, setState] = useState<{ key: string; sizeId: string; choiceIds: string[]; qty: number } | null>(null);

  // Start fresh each time the sheet opens for an item.
  const key = item ? `${item.id}|${pick?.sizeId ?? ''}` : '';
  if (item && state?.key !== key) {
    setState({ key, sizeId: pick?.sizeId ?? item.sizes[0]?.id, choiceIds: defaultChoices(item, groups), qty: 1 });
  }
  const itemGroups: OptionGroup[] = item ? item.optionGroupIds.map((id) => groups.find((g) => g.id === id)).filter((g): g is OptionGroup => !!g && !g.deleted) : [];
  const st = state;
  const size = item?.sizes.find((s) => s.id === st?.sizeId) ?? item?.sizes[0];
  const extras = itemGroups.flatMap((g) => g.choices).filter((c) => st?.choiceIds.includes(c.id)).reduce((s, c) => s + c.price, 0);
  const unit = (size?.price ?? 0) + extras;

  const toggle = (g: OptionGroup, choiceId: string) => {
    if (!st) return;
    const inGroup = g.choices.map((c) => c.id);
    let ids = st.choiceIds;
    if (g.kind === 'one') ids = [...ids.filter((id) => !inGroup.includes(id)), choiceId];
    else ids = ids.includes(choiceId) ? ids.filter((id) => id !== choiceId) : [...ids, choiceId];
    setState({ ...st, choiceIds: ids });
  };

  return (
    <Sheet open={!!item} onClose={onClose} className="options-sheet">
      {item && st && (
        <>
          <div className="opt-head">
            <div className="well">
              <FoodImage item={item} />
            </div>
            <div className="t">
              <b>{item.nameEn}</b>
              <Ur>{item.nameUr}</Ur>
            </div>
            <button className="xbtn" onClick={onClose} aria-label="Close">
              <Icon name="x" size={18} />
            </button>
          </div>

          {item.sizes.length > 1 && (
            <div className="sec">
              <div className="lab">
                <span>Size</span>
                <Ur>سائز</Ur>
              </div>
              <div className="sizes">
                {item.sizes.map((s) => (
                  <button key={s.id} className={`sz ${s.id === st.sizeId ? 'on' : ''}`} onClick={() => setState({ ...st, sizeId: s.id })}>
                    {s.nameEn && <small>{s.nameEn}</small>}
                    <span>{rs(s.price)}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {itemGroups.map((g) => (
            <div className="sec" key={g.id}>
              <div className="lab">
                <span>
                  {g.nameEn}
                  {g.kind === 'many' && <em> · pick any</em>}
                </span>
                <Ur>{g.nameUr}</Ur>
              </div>
              <div className="tgrid">
                {g.choices.map((c) => {
                  const on = st.choiceIds.includes(c.id);
                  return (
                    <button key={c.id} className={`tog ${on ? 'on' : ''} ${g.kind === 'one' ? 'one' : ''}`} onClick={() => toggle(g, c.id)}>
                      <span className="ck">{on && <Icon name="check" size={14} />}</span>
                      <span className="nm">
                        <span>{c.nameEn}</span>
                        <Ur>{c.nameUr}</Ur>
                      </span>
                      {c.price > 0 && <span className="pp">+{c.price}</span>}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}

          <div className="sec">
            <div className="lab">
              <span>How many</span>
              <Ur>کتنے</Ur>
            </div>
            <div className="stepper">
              <button onClick={() => setState({ ...st, qty: Math.max(1, st.qty - 1) })} aria-label="One less">
                <Icon name="minus" size={20} />
              </button>
              <span className="v">{st.qty}</span>
              <button onClick={() => setState({ ...st, qty: st.qty + 1 })} aria-label="One more">
                <Icon name="plus" size={20} />
              </button>
            </div>
          </div>

          <button
            className="bigbtn"
            onClick={() => {
              addPick({ item, sizeId: st.sizeId, choiceIds: st.choiceIds, qty: st.qty });
              onClose();
            }}
          >
            <Icon name="plus" size={24} />
            <span className="lbl">
              <b>Add to order</b>
              <Ur>آرڈر میں ڈالیں</Ur>
            </span>
            <span className="amt">{rs(unit * st.qty)}</span>
          </button>
        </>
      )}
    </Sheet>
  );
}

/* ───────────────────────── The order (cart) sheet ───────────────────────── */

/**
 * The open order. On phones it is a sheet that slides up from the dark bar; on
 * tablets in landscape and computers (wide screens) it stays open as a panel on
 * the right, like a real till.
 */
function CartSheet({ open, onClose, panel = false }: { open: boolean; onClose: () => void; panel?: boolean }) {
  const s = useApp();
  const Wrap = panel ? PanelWrap : Sheet;
  const [typing, setTyping] = useState(false);
  const sub = cartTotal(s.cart);
  const fee = s.orderType === 'delivery' ? s.deliveryFee : 0;
  const total = Math.max(0, sub - Math.min(sub, s.discount)) + fee;
  const quick = quickCash(total);
  const [discOpen, setDiscOpen] = useState(false);
  const canDel = s.licence.features.del;
  const change = s.given && s.given > total ? s.given - total : 0;
  const methods: PayMethod[] = [...(s.shop?.payMethods.length ? s.shop.payMethods : (['cash'] as PayMethod[])), ...(s.shop?.udhar ? (['udhar'] as PayMethod[]) : [])];
  const [busy, setBusy] = useState(false);
  const t = useT();

  // Which slips this order will print (numbers are given when Print is pressed).
  const mode = s.shop?.slipMode ?? 'product';
  const { groups, fridgeLines } = groupLines(s.cart, s.counters, s.shop?.fridgeSlips ?? false, mode);
  const slipCount = groups.length + (s.shop?.billSlip ? 1 : 0) + (!s.shop?.billSlip && !groups.length && fridgeLines.length ? 1 : 0);

  return (
    <Wrap
      open={open}
      onClose={onClose}
      className="cart-sheet"
      head={
        <div className="sheettop">
          <div className="t">
            <L en="Order" ur="آرڈر" />
          </div>
          <span className="tkchip num">{mode === 'order' ? `${t('Token', 'ٹوکن')} ${s.next.orderNo}` : `#${s.next.orderNo}`}</span>
          {s.staff && <span className="tkchip">{s.staff}</span>}
          <button
            className="textbtn"
            onClick={() => {
              s.clearCart();
              onClose();
            }}
          >
            {t('Clear', 'صاف کریں')}
          </button>
          <button className="xbtn" onClick={onClose} aria-label="Close">
            <Icon name="x" size={18} />
          </button>
        </div>
      }
      foot={
        <button
          className="bigbtn"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            onClose();
            await s.placeOrder();
            setBusy(false);
          }}
        >
          <Icon name="printer" size={26} fill />
          <span className="lbl">
            <L en={s.pay === 'udhar' ? `Udhar – print ${slipCount} slip${slipCount === 1 ? '' : 's'}` : `Print ${slipCount} slip${slipCount === 1 ? '' : 's'}`} ur={s.pay === 'udhar' ? 'ادھار – پرنٹ کریں' : 'پرنٹ کریں'} />
          </span>
          <span className="amt">{rs(total)}</span>
        </button>
      }
    >
      <Seg
        className="type-seg"
        value={s.orderType}
        onChange={s.setOrderType}
        options={[
          { value: 'parcel', label: 'Takeaway', ur: 'ٹیک اوے', icon: 'bag' },
          { value: 'eat', label: 'Dine-in', ur: 'یہاں کھانا', icon: 'armchair' },
          ...(canDel ? [{ value: 'delivery' as const, label: 'Delivery', ur: 'ڈیلیوری', icon: 'moped' as const }] : []),
        ]}
      />

      {s.orderType === 'eat' && (s.shop?.tables ?? 0) > 0 && (
        <div className="sec">
          <div className="lab"><L en="Table" ur="ٹیبل" /></div>
          <div className="qchips tables">
            {Array.from({ length: s.shop!.tables }, (_, i) => i + 1).map((n) => (
              <button key={n} className={`qchip ${s.table === n ? 'on' : ''}`} onClick={() => s.setTable(s.table === n ? null : n)}>{n}</button>
            ))}
          </div>
        </div>
      )}

      {s.orderType === 'delivery' && (
        <div className="sec delivery">
          <div className="lab"><L en="Delivery to" ur="ڈیلیوری کہاں" /></div>
          <div className="two-in">
            <input className="input num" inputMode="tel" placeholder={t('Phone 03xx…', 'فون 03xx…')} value={s.customer.phone} onChange={(e) => s.setDelivery(s.deliveryFee, { ...s.customer, phone: e.target.value })} />
            <input className="input" placeholder={t('Name', 'نام')} value={s.customer.name} onChange={(e) => s.setDelivery(s.deliveryFee, { ...s.customer, name: e.target.value })} />
          </div>
          <input className="input" placeholder={t('Address / landmark', 'پتہ / نشانی')} value={s.customer.address} onChange={(e) => s.setDelivery(s.deliveryFee, { ...s.customer, address: e.target.value })} />
          <label className="fee"><span>{t('Delivery charge', 'ڈیلیوری چارج')}</span><input className="input" inputMode="numeric" value={s.deliveryFee || ''} placeholder="0" onChange={(e) => s.setDelivery(parseInt(e.target.value.replace(/\D/g, '')) || 0, s.customer)} /></label>
        </div>
      )}

      {/* Who does the work (Settings → Staff). Tap again to clear. Printed on the slips; Sales shows each one's total. */}
      {(s.shop?.staff?.length ?? 0) > 0 && (
        <div className="sec staffsec">
          <div className="lab">
            <L en="Waiter" ur="ویٹر" />
          </div>
          <div className="staffgrid">
            {s.shop!.staff.map((n) => (
              <button key={n} className={`stf ${s.staff === n ? 'on' : ''}`} onClick={() => s.setStaff(s.staff === n ? null : n)}>
                {n}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="lines">
        {s.cart.map((l) => {
          const item = s.items.find((i) => i.id === l.itemId);
          return (
            <div className="ln" key={l.key}>
              <div className="well">{item ? <FoodImage item={item} /> : <div className="letter">{l.nameEn[0]}</div>}</div>
              <div className="info">
                <b>{l.nameEn}</b>
                {lineDetail(l) && <span className="o">{lineDetail(l)}</span>}
                <span className="p">{rs(lineTotal(l))}</span>
              </div>
              <div className="mini">
                <button onClick={() => s.setLineQty(l.key, l.qty - 1)} aria-label="One less">
                  <Icon name={l.qty === 1 ? 'trash' : 'minus'} size={15} />
                </button>
                <span className="v">{l.qty}</span>
                <button onClick={() => s.setLineQty(l.key, l.qty + 1)} aria-label="One more">
                  <Icon name="plus" size={15} />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {(s.discount > 0 || fee > 0) && (
        <div className="subrows">
          <div><span>Items</span><span>{rs(sub)}</span></div>
          {s.discount > 0 && <div className="disc"><span>Discount{s.discountNote ? ` (${s.discountNote})` : ''}</span><span>− {rs(Math.min(sub, s.discount))}</span></div>}
          {fee > 0 && <div><span>Delivery</span><span>{rs(fee)}</span></div>}
        </div>
      )}
      <div className="totrow">
        <div className="k">
          <L en="Total" ur="ٹوٹل" />
          <span className="cnt">{cartCount(s.cart)} {t('items', 'آئٹم')}</span>
        </div>
        <button className={`discbtn ${s.discount ? 'on' : ''}`} onClick={() => setDiscOpen(!discOpen)}><Icon name="percent" size={15} /> {s.discount ? t('Edit', 'بدلیں') : t('Discount', 'رعایت')}</button>
        <div className="v">{rs(total)}</div>
      </div>
      {discOpen && (
        <div className="qchips discs">
          {[5, 10, 15].map((p) => (
            <button key={p} className="qchip" onClick={() => { s.setDiscount(Math.round((sub * p) / 100), `${p}%`); setDiscOpen(false); }}>{p}%</button>
          ))}
          {[50, 100, 200].map((v) => (
            <button key={v} className="qchip" onClick={() => { s.setDiscount(v, ''); setDiscOpen(false); }}>{rs(v)}</button>
          ))}
          <input className="input disc-in" inputMode="numeric" placeholder="Rs" onKeyDown={(e) => { if (e.key === 'Enter') { s.setDiscount(parseInt((e.target as HTMLInputElement).value) || 0, ''); setDiscOpen(false); } }} onBlur={(e) => e.target.value && s.setDiscount(parseInt(e.target.value) || 0, '')} />
          {s.discount > 0 && <button className="qchip" onClick={() => { s.setDiscount(0, ''); setDiscOpen(false); }}>{t('No discount', 'رعایت نہیں')}</button>}
        </div>
      )}

      {methods.length > 1 && (
        <Seg
          className="pay-seg"
          value={s.pay}
          onChange={s.setPay}
          options={methods.map((m) => ({ value: m, label: t(PAY_LABEL[m].en, PAY_LABEL[m].ur), icon: m === 'cash' ? 'money' : m === 'udhar' ? 'notebook' : m === 'card' ? undefined : 'device-mobile' }))}
        />
      )}

      {s.pay === 'udhar' && <UdharPicker total={total} />}

      {s.pay === 'cash' && (
        <div className="sec">
          <div className="lab">
            <L en="Customer gave" ur="گاہک نے دیے" />
          </div>
          <div className="qchips">
            <button className={`qchip ${s.given === null ? 'on' : ''}`} onClick={() => s.setGiven(null)}>
              {t('Exact', 'پورے')}
            </button>
            {quick.map((v) => (
              <button key={v} className={`qchip ${s.given === v ? 'on' : ''}`} onClick={() => s.setGiven(v)}>
                {rs(v)}
              </button>
            ))}
            <button className={`qchip ${s.given !== null && !quick.includes(s.given) ? 'on' : ''}`} onClick={() => setTyping(true)}>
              {s.given !== null && !quick.includes(s.given) ? rs(s.given) : t('Other', 'اور')}
            </button>
          </div>
          {change > 0 && (
            <div className="change">
              <span className="k">
                <L en="Give back" ur="واپس کریں" />
              </span>
              <span className="v">{rs(change)}</span>
            </div>
          )}
        </div>
      )}

      <CashPad open={typing} total={total} onClose={() => setTyping(false)} onDone={(n) => s.setGiven(n > total ? n : null)} />
    </Wrap>
  );
}

/** The order as a fixed panel (wide screens): same parts as the sheet, always there. */
function PanelWrap({ head, foot, children }: { open: boolean; onClose: () => void; className?: string; head?: ReactNode; foot?: ReactNode; children: ReactNode }) {
  return (
    <aside className="cart-panel" aria-label="Order">
      <div className="cp-head">{head}</div>
      <div className="cp-body">{children}</div>
      <div className="cp-foot">{foot}</div>
    </aside>
  );
}

/** True on tablets in landscape and computers: the order stays open on the right. */
function useWide(): boolean {
  // Tablets in landscape, computers, and phones turned sideways: the order stays open on the right.
  const q = '(min-width: 640px) and (min-aspect-ratio: 5/4)';
  const [wide, setWide] = useState(() => typeof window !== 'undefined' && window.matchMedia?.(q).matches);
  useEffect(() => {
    const m = window.matchMedia?.(q);
    if (!m) return;
    const on = () => setWide(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return !!wide;
}

/** Type any amount the customer handed over. */
function CashPad({ open, total, onClose, onDone }: { open: boolean; total: number; onClose: () => void; onDone: (n: number) => void }) {
  const [v, setV] = useState('');
  const n = Number(v || 0);
  return (
    <Sheet open={open} onClose={onClose} title="Customer gave" titleUr="گاہک نے دیے">
      <div className="cashpad-v">{v ? rs(n) : <span className="ph">Rs 0</span>}</div>
      <div className={`cashpad-change ${n > total ? 'ok' : ''}`}>
        {n > total ? <>Give back {rs(n - total)}</> : n ? <>Less than the total ({rs(total)})</> : <>Total {rs(total)}</>}
      </div>
      <Keypad extra="00" onKey={(k) => setV((x) => (k === 'del' ? x.slice(0, -1) : (x + k).replace(/^0+/, '').slice(0, 6)))} />
      <button
        className="bigbtn dark"
        onClick={() => {
          onDone(n);
          setV('');
          onClose();
        }}
      >
        <span className="lbl">
          <b>Done</b>
        </span>
      </button>
    </Sheet>
  );
}
