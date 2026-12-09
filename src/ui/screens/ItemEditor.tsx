/**
 * Add or edit a menu item: photo (camera / gallery / drawing), names, prices,
 * which stall makes it, its choices, and the fridge / sold-out switches.
 */
import { useState } from 'react';
import { newId } from '../../core/ids';
import type { Item, OptionGroup, Size } from '../../core/types';
import { deletePhoto, pickPhoto, savePhoto } from '../../data/photos';
import { useApp } from '../../state/app';
import { FOOD_ART, FOOD_LABELS } from '../art/food';
import { Field, Page, Section, Switch, Ur, Row } from '../components/bits';
import { FoodArt, FoodImage } from '../components/Food';
import { Icon } from '../components/Icon';
import { Confirm, Sheet } from '../components/Sheet';
import { RecipeEditor } from './Stock';
import type { DealPart } from '../../core/types';

function DealParts({ value, onChange }: { value: DealPart[]; onChange: (v: DealPart[]) => void }) {
  const items = useApp((s) => s.items);
  const costs = useApp((s) => s.costs);
  const set = (i: number, p: Partial<DealPart>) => onChange(value.map((x, k) => (k === i ? { ...x, ...p } : x)));
  const all = items.filter((i) => !i.parts?.length);
  return (
    <div className="recipe">
      {value.map((p, i) => {
        const it = items.find((x) => x.id === p.itemId);
        const size = it?.sizes.find((z) => z.id === p.sizeId) ?? it?.sizes[0];
        const cost = (size?.recipe ?? []).reduce((a, r) => a + r.qty * (costs[r.stockId] ?? 0), 0) * p.qty;
        return (
          <div key={i} className="rrow">
            <select className="input" value={`${p.itemId}|${p.sizeId}`} onChange={(e) => { const [itemId, sizeId] = e.target.value.split('|'); set(i, { itemId, sizeId }); }}>
              <option value="|">Choose…</option>
              {all.flatMap((x) => x.sizes.map((z) => <option key={`${x.id}|${z.id}`} value={`${x.id}|${z.id}`}>{x.nameEn}{z.nameEn ? ` (${z.nameEn})` : ''}</option>))}
            </select>
            <input className="input q" inputMode="numeric" value={p.qty} onChange={(e) => set(i, { qty: parseInt(e.target.value) || 1 })} aria-label="How many" />
            <span className="muted small c">Rs {Math.round(cost)}</span>
            <button className="iconbtn" onClick={() => onChange(value.filter((_, k) => k !== i))} aria-label="Remove"><Icon name="x" size={16} /></button>
          </div>
        );
      })}
      <div className="rfoot"><button className="btn2 sm" onClick={() => onChange([...value, { itemId: '', sizeId: '', qty: 1 }])}><Icon name="plus" size={15} /> Add an item</button></div>
    </div>
  );
}

export function ItemEditor({ id }: { id?: string }) {
  const inv = useApp((s) => !!s.licence.features.inv);
  const costs = useApp((s) => s.costs);
  const items = useApp((s) => s.items);
  const categories = useApp((s) => s.categories);
  const counters = useApp((s) => s.counters);
  const groups = useApp((s) => s.optionGroups);
  const saveDocs = useApp((s) => s.saveDocs);
  const deleteDoc = useApp((s) => s.deleteDoc);
  const back = useApp((s) => s.back);
  const say = useApp((s) => s.say);
  const original = items.find((i) => i.id === id);

  const [d, setD] = useState<Item>(
    () =>
      original ?? {
        id: newId(),
        updatedAt: 0,
        nameEn: '',
        nameUr: '',
        categoryId: categories[0]?.id ?? '',
        counterId: counters[0]?.id ?? '',
        sizes: [{ id: newId(), nameEn: '', nameUr: '', price: 0 }],
        optionGroupIds: [],
        defaultChoiceIds: [],
        fridge: false,
        available: true,
        sort: (items.reduce((m, i) => Math.max(m, i.sort), 0) || 0) + 1,
      },
  );
  const [prices, setPrices] = useState<string[]>(() => d.sizes.map((s) => (s.price ? String(s.price) : '')));
  const [photoSheet, setPhotoSheet] = useState(false);
  const [artSheet, setArtSheet] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const set = (patch: Partial<Item>) => setD((x) => ({ ...x, ...patch }));
  const setSize = (i: number, patch: Partial<Size>) => set({ sizes: d.sizes.map((s, k) => (k === i ? { ...s, ...patch } : s)) });

  const takePhoto = async (source: 'camera' | 'gallery') => {
    setPhotoSheet(false);
    try {
      const blob = await pickPhoto(source);
      if (!blob) return;
      const photoId = await savePhoto(blob);
      set({ photoId });
    } catch (e) {
      say('Could not use that photo: ' + String((e as Error)?.message ?? e), 'error');
    }
  };

  const save = async () => {
    const sizes = d.sizes
      .map((s, i) => ({ ...s, nameEn: s.nameEn.trim(), nameUr: s.nameUr.trim(), price: Math.round(Number(prices[i] || 0)) }))
      .filter((s, i) => s.price > 0 || prices[i]);
    if (!d.nameEn.trim()) return setError('Type the item’s name.');
    if (!sizes.length || sizes.some((s) => !(s.price > 0))) return setError('Every size needs a price.');
    if (sizes.length > 1 && sizes.filter((s) => !s.nameEn).length && new Set(sizes.map((s) => s.price)).size < sizes.length)
      return setError('Two sizes have the same price – give them names (like Small / Large).');
    if (!counters.some((c) => c.id === d.counterId)) return setError('Choose its section.');
    setBusy(true);
    // Keep only defaults that belong to the item's choice groups.
    const allowed = new Set(groups.filter((g) => d.optionGroupIds.includes(g.id)).flatMap((g) => g.choices.map((c) => c.id)));
    const parts = d.parts?.filter((p) => p.itemId);
    await saveDocs('items', [{ ...d, parts: parts?.length ? parts : undefined, nameEn: d.nameEn.trim(), nameUr: d.nameUr.trim(), sizes, defaultChoiceIds: d.defaultChoiceIds.filter((c) => allowed.has(c)) }]);
    // A replaced photo is deleted from the phone.
    if (original?.photoId && original.photoId !== d.photoId) await deletePhoto(original.photoId);
    say(original ? 'Saved' : 'Item added');
    back();
  };

  const toggleGroup = (g: OptionGroup) => {
    const on = d.optionGroupIds.includes(g.id);
    set({
      optionGroupIds: on ? d.optionGroupIds.filter((x) => x !== g.id) : [...d.optionGroupIds, g.id],
      defaultChoiceIds: on ? d.defaultChoiceIds.filter((c) => !g.choices.some((x) => x.id === c)) : d.defaultChoiceIds,
    });
  };
  const toggleDefault = (g: OptionGroup, choiceId: string) => {
    const others = d.defaultChoiceIds.filter((c) => !g.choices.some((x) => x.id === c));
    const mine = d.defaultChoiceIds.filter((c) => g.choices.some((x) => x.id === c));
    if (g.kind === 'one') set({ defaultChoiceIds: [...others, choiceId] });
    else set({ defaultChoiceIds: [...others, ...(mine.includes(choiceId) ? mine.filter((c) => c !== choiceId) : [...mine, choiceId])] });
  };

  return (
    <Page
      title={original ? 'Edit item' : 'New item'}
      ur={original ? 'آئٹم بدلیں' : 'نیا آئٹم'}
      footer={
        <>
          {error && <p className="err">{error}</p>}
          <button className="bigbtn" onClick={save} disabled={busy}>
            <Icon name="check" size={22} />
            <span className="lbl">
              <b>Save</b>
              <Ur>محفوظ کریں</Ur>
            </span>
          </button>
        </>
      }
    >
      <div className="photo">
        <FoodImage item={d} />
        <button className="cam" onClick={() => setPhotoSheet(true)}>
          <Icon name="camera" size={18} /> {d.photoId ? 'Change photo' : 'Add photo'}
        </button>
      </div>

      <div className="form">
        <Field label="Name" value={d.nameEn} onChange={(v) => set({ nameEn: v })} placeholder="e.g. Zinger Burger" />
        <Field label="Name in Urdu" ur="اردو نام" value={d.nameUr} onChange={(v) => set({ nameUr: v })} dir="rtl" placeholder="زنگر برگر" />

        <div className="fl">
          <span className="lab">
            <span>Prices</span>
            <Ur>قیمت</Ur>
          </span>
          {d.sizes.map((s, i) => (
            <div className="sizerow" key={s.id}>
              <input
                className="input"
                value={s.nameEn}
                placeholder={d.sizes.length > 1 ? 'Size name (optional)' : 'Size (optional)'}
                onChange={(e) => setSize(i, { nameEn: e.target.value })}
              />
              <div className="input money">
                <span>Rs</span>
                <input
                  inputMode="numeric"
                  value={prices[i] ?? ''}
                  placeholder="0"
                  onChange={(e) => setPrices(prices.map((p, k) => (k === i ? e.target.value.replace(/\D/g, '').slice(0, 6) : p)))}
                />
              </div>
              {d.sizes.length > 1 && (
                <button
                  className="x"
                  aria-label="Remove size"
                  onClick={() => {
                    set({ sizes: d.sizes.filter((_, k) => k !== i) });
                    setPrices(prices.filter((_, k) => k !== i));
                  }}
                >
                  <Icon name="x" size={16} />
                </button>
              )}
            </div>
          ))}
          <button
            className="addsize"
            onClick={() => {
              set({ sizes: [...d.sizes, { id: newId(), nameEn: '', nameUr: '', price: 0 }] });
              setPrices([...prices, '']);
            }}
          >
            <Icon name="plus" size={16} /> Add a size <Ur>سائز</Ur>
          </button>
          <p className="hint">For fries sold by price (Rs 50, Rs 100…) leave the size names empty – the buttons will show the prices.</p>
        </div>

        {inv && (
          <div className="fl">
            <span className="lab">
              <span>{d.parts?.length ? 'Deal contents' : 'Recipe – stock used by one'}</span>
              <Ur>{d.parts?.length ? 'ڈیل میں کیا ہے' : 'ریسیپی'}</Ur>
            </span>
            {d.parts?.length ? (
              <DealParts value={d.parts} onChange={(parts) => set({ parts })} />
            ) : (
              d.sizes.map((z, i) => {
                const price = Number(prices[i] || 0);
                const cost = (z.recipe ?? []).reduce((a, r) => a + r.qty * (costs[r.stockId] ?? 0), 0);
                return (
                  <div key={z.id} className="size-recipe">
                    <RecipeEditor title={`${z.nameEn || (d.sizes.length > 1 ? `Size ${i + 1}` : 'One piece')}${price && cost ? ` · profit Rs ${Math.round(price - cost)} (${Math.round(((price - cost) / price) * 100)}%)` : ''}`} value={z.recipe ?? []} onChange={(recipe) => setSize(i, { recipe })} />
                  </div>
                );
              })
            )}
            <button className="addsize" onClick={() => set({ parts: d.parts?.length ? undefined : [{ itemId: '', sizeId: '', qty: 1 }] })}>
              <Icon name={d.parts?.length ? 'x' : 'plus'} size={16} /> {d.parts?.length ? 'Not a deal (use a recipe)' : 'This is a deal made of other items'}
            </button>
            <p className="hint">Sales take this out of stock by themselves, and Insights shows each item’s profit. Amounts of kg / litre items are in grams / ml.</p>
          </div>
        )}

        <div className="fl">
          <span className="lab">
            <span>Group</span>
            <Ur>گروپ</Ur>
          </span>
          <div className="minichips">
            {categories.map((c) => (
              <button key={c.id} className={`tog ${d.categoryId === c.id ? 'on' : ''}`} onClick={() => set({ categoryId: c.id })}>
                <span className="ck">{d.categoryId === c.id && <Icon name="check" size={13} />}</span>
                {c.nameEn}
              </button>
            ))}
          </div>
        </div>

        <div className="fl">
          <span className="lab">
            <span>Section</span>
            <Ur>کس اسٹال پر</Ur>
          </span>
          <div className="minichips">
            {counters.map((c) => (
              <button key={c.id} className={`tog ${d.counterId === c.id ? 'on' : ''}`} onClick={() => set({ counterId: c.id })}>
                <span className="ck">{d.counterId === c.id && <Icon name="check" size={13} />}</span>
                {c.name}
              </button>
            ))}
          </div>
          <p className="hint">Used when Settings → Kitchen slips is “Per section”: the slip goes to this section with its next token number.</p>
        </div>

        {groups.length > 0 && (
          <div className="fl">
            <span className="lab">
              <span>Choices offered</span>
              <Ur>پسند</Ur>
            </span>
            <div className="minichips">
              {groups.map((g) => (
                <button key={g.id} className={`tog ${d.optionGroupIds.includes(g.id) ? 'on' : ''}`} onClick={() => toggleGroup(g)}>
                  <span className="ck">{d.optionGroupIds.includes(g.id) && <Icon name="check" size={13} />}</span>
                  {g.nameEn}
                </button>
              ))}
            </div>
            {groups
              .filter((g) => d.optionGroupIds.includes(g.id))
              .map((g) => (
                <div className="defaults" key={g.id}>
                  <div className="defaults-h">
                    {g.nameEn}: ticked when the item is tapped
                  </div>
                  <div className="minichips">
                    {g.choices.map((c) => {
                      const on = d.defaultChoiceIds.includes(c.id) || (g.kind === 'one' && !g.choices.some((x) => d.defaultChoiceIds.includes(x.id)) && g.choices[0]?.id === c.id);
                      return (
                        <button key={c.id} className={`tog small ${on ? 'on' : ''}`} onClick={() => toggleDefault(g, c.id)}>
                          <span className="ck">{on && <Icon name="check" size={12} />}</span>
                          {c.nameEn}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
          </div>
        )}

        <Section title="More">
          <Row title="From the fridge / counter" ur="فرج سے" hint="Cold drinks, water: handed over at the counter. Listed on the bill instead of getting a kitchen slip (see Settings).">
            <Switch on={d.fridge} onChange={(v) => set({ fridge: v })} label="Product" />
          </Row>
          <Row title="Available today" ur="دستیاب" hint="Switch off when it’s sold out.">
            <Switch on={d.available} onChange={(v) => set({ available: v })} label="Available" />
          </Row>
        </Section>

        {original && (
          <button className="btn danger block" onClick={() => setConfirmDelete(true)}>
            <Icon name="trash" size={18} /> Delete this item
          </button>
        )}
      </div>

      <Sheet open={photoSheet} onClose={() => setPhotoSheet(false)} title="Photo" titleUr="تصویر">
        <div className="photo-choices">
          <button onClick={() => takePhoto('camera')}>
            <Icon name="camera" size={26} />
            <span>Take a photo</span>
          </button>
          <button onClick={() => takePhoto('gallery')}>
            <Icon name="image" size={26} />
            <span>From gallery</span>
          </button>
          <button onClick={() => (setPhotoSheet(false), setArtSheet(true))}>
            <Icon name="palette" size={26} />
            <span>Use a drawing</span>
          </button>
          {(d.photoId || d.art) && (
            <button onClick={() => (setPhotoSheet(false), set({ photoId: undefined, art: undefined }))}>
              <Icon name="trash" size={26} />
              <span>No picture</span>
            </button>
          )}
        </div>
        <p className="hint">Photos stay on this phone (they are not uploaded). The backup file includes them.</p>
      </Sheet>

      <Sheet open={artSheet} onClose={() => setArtSheet(false)} title="Choose a drawing" tall>
        <div className="art-grid">
          {Object.keys(FOOD_ART).map((k) => (
            <button key={k} className={d.art === k && !d.photoId ? 'on' : ''} onClick={() => (set({ art: k, photoId: undefined }), setArtSheet(false))}>
              <FoodArt art={k} />
              <span>{FOOD_LABELS[k] ?? k}</span>
            </button>
          ))}
        </div>
      </Sheet>

      <Confirm
        open={confirmDelete}
        title={`Delete ${d.nameEn || 'this item'}?`}
        text="It disappears from the list. Old orders and sales keep it."
        yes="Delete"
        danger
        onNo={() => setConfirmDelete(false)}
        onYes={async () => {
          setConfirmDelete(false);
          if (original) {
            await deleteDoc('items', original);
            if (original.photoId) await deletePhoto(original.photoId);
          }
          say('Item deleted');
          back();
        }}
      />
    </Page>
  );
}
