/**
 * Editors for the smaller lists: stalls (counters), food groups (categories)
 * and choice groups (sauces, extras…).
 */
import { useState } from 'react';
import { newId } from '../../core/ids';
import type { Category, Counter, OptionChoice, OptionGroup } from '../../core/types';
import { useApp } from '../../state/app';
import { Field, Page, Seg, Ur } from '../components/bits';
import { Icon } from '../components/Icon';
import { Confirm, Sheet } from '../components/Sheet';

/** Move an item up or down in a sorted list and give everyone a fresh sort number. */
function move<T extends { sort: number }>(list: T[], index: number, dir: -1 | 1): T[] {
  const j = index + dir;
  if (j < 0 || j >= list.length) return [];
  const copy = list.slice();
  [copy[index], copy[j]] = [copy[j], copy[index]];
  return copy.map((x, i) => ({ ...x, sort: i + 1 }));
}

function OrderButtons({ onUp, onDown, first, last }: { onUp: () => void; onDown: () => void; first: boolean; last: boolean }) {
  return (
    <span className="updown">
      <button onClick={onUp} disabled={first} aria-label="Move up">
        <Icon name="caret-up" size={16} />
      </button>
      <button onClick={onDown} disabled={last} aria-label="Move down">
        <Icon name="caret-down" size={16} />
      </button>
    </span>
  );
}

/* ───────────────────────── Stalls / counters ───────────────────────── */

export function CountersEditor() {
  const counters = useApp((s) => s.counters);
  const items = useApp((s) => s.items);
  const dayStart = useApp((s) => s.shop?.dayStartHour ?? 4);
  const saveDocs = useApp((s) => s.saveDocs);
  const deleteDoc = useApp((s) => s.deleteDoc);
  const say = useApp((s) => s.say);
  const [edit, setEdit] = useState<Counter | null>(null);
  const [del, setDel] = useState<Counter | null>(null);

  const save = async (c: Counter) => {
    if (!c.name.trim()) return say('Type the section’s name', 'error');
    // Tokens are plain numbers now, so the old token letter is cleared.
    await saveDocs('counters', [{ ...c, name: c.name.trim(), code: '' }]);
    setEdit(null);
  };

  return (
    <Page title="Sections" ur="سیکشن" right={<button className="addbtn sm" onClick={() => setEdit({ id: newId(), updatedAt: 0, name: '', code: '', sort: counters.length + 1 })}><Icon name="plus" size={16} /> Add</button>}>
      <p className="intro">
        Each kitchen section (Kitchen, Pizza, BBQ & Rolls…) can get its own slips, with its <b>own token numbers</b> (1, 2, 3…) when Settings → Kitchen slips is “Per section”. Each counts by
        themselves. The stall’s name is printed under the number.
        Numbers start again from 1 every day at {dayStart === 0 ? '12' : dayStart > 12 ? dayStart - 12 : dayStart} {dayStart >= 12 ? 'PM' : 'AM'}.
      </p>
      <div className="grp-card">
        {counters.map((c, i) => {
          const n = items.filter((it) => it.counterId === c.id).length;
          return (
            <div className="mrow" key={c.id}>
              <button className="mrow-hit" onClick={() => setEdit(c)}>
                <span className="kind-ic">
                  <Icon name="storefront" size={20} />
                </span>
                <div className="mid">
                  <div className="nm">
                    <b>{c.name}</b>
                  </div>
                  <div className="pr">
                    {n} item{n === 1 ? '' : 's'} · tokens 1, 2, 3…
                  </div>
                </div>
              </button>
              <OrderButtons
                first={i === 0}
                last={i === counters.length - 1}
                onUp={() => saveDocs('counters', move(counters, i, -1))}
                onDown={() => saveDocs('counters', move(counters, i, 1))}
              />
            </div>
          );
        })}
      </div>
      <p className="hint">The order here is the order slips print in.</p>

      <Sheet open={!!edit} onClose={() => setEdit(null)} title={counters.some((c) => c.id === edit?.id) ? 'Edit section' : 'New section'}>
        {edit && (
          <>
            <Field label="Section name" value={edit.name} onChange={(v) => setEdit({ ...edit, name: v })} placeholder="e.g. Pizza" autoFocus />
            <p className="hint">Printed under the token number so the customer knows where to go.</p>
            <div className="row-btns">
              {counters.some((c) => c.id === edit.id) && (
                <button
                  className="btn ghost"
                  onClick={() => {
                    if (items.some((it) => it.counterId === edit.id)) return say('Move this stall’s items to another stall first (edit each item).', 'error');
                    setDel(edit);
                  }}
                >
                  <Icon name="trash" size={16} /> Delete
                </button>
              )}
              <button className="btn primary" onClick={() => save(edit)}>
                Save
              </button>
            </div>
          </>
        )}
      </Sheet>
      <Confirm
        open={!!del}
        title={`Delete ${del?.name}?`}
        yes="Delete"
        danger
        onNo={() => setDel(null)}
        onYes={async () => {
          if (del) await deleteDoc('counters', del);
          setDel(null);
          setEdit(null);
        }}
      />
    </Page>
  );
}

/* ───────────────────────── Food groups / categories ───────────────────────── */

export function CategoriesEditor() {
  const categories = useApp((s) => s.categories);
  const items = useApp((s) => s.items);
  const saveDocs = useApp((s) => s.saveDocs);
  const deleteDoc = useApp((s) => s.deleteDoc);
  const say = useApp((s) => s.say);
  const [edit, setEdit] = useState<Category | null>(null);
  const [del, setDel] = useState<Category | null>(null);

  return (
    <Page title="Menu groups" ur="گروپ" right={<button className="addbtn sm" onClick={() => setEdit({ id: newId(), updatedAt: 0, nameEn: '', nameUr: '', sort: categories.length + 1 })}><Icon name="plus" size={16} /> Add</button>}>
      <p className="intro">The buttons along the top of the Order screen (Fries, Rolls, Drinks…).</p>
      <div className="grp-card">
        {categories.map((c, i) => (
          <div className="mrow" key={c.id}>
            <button className="mrow-hit" onClick={() => setEdit(c)}>
              <div className="mid">
                <div className="nm">
                  <b>{c.nameEn}</b>
                  <Ur>{c.nameUr}</Ur>
                </div>
                <div className="pr">{items.filter((it) => it.categoryId === c.id).length} items</div>
              </div>
            </button>
            <OrderButtons
              first={i === 0}
              last={i === categories.length - 1}
              onUp={() => saveDocs('categories', move(categories, i, -1))}
              onDown={() => saveDocs('categories', move(categories, i, 1))}
            />
          </div>
        ))}
      </div>

      <Sheet open={!!edit} onClose={() => setEdit(null)} title={categories.some((c) => c.id === edit?.id) ? 'Edit group' : 'New group'}>
        {edit && (
          <>
            <Field label="Name" value={edit.nameEn} onChange={(v) => setEdit({ ...edit, nameEn: v })} placeholder="e.g. Drinks" autoFocus />
            <Field label="Name in Urdu" ur="اردو نام" value={edit.nameUr} onChange={(v) => setEdit({ ...edit, nameUr: v })} dir="rtl" />
            <div className="row-btns">
              {categories.some((c) => c.id === edit.id) && (
                <button className="btn ghost" onClick={() => setDel(edit)}>
                  <Icon name="trash" size={16} /> Delete
                </button>
              )}
              <button
                className="btn primary"
                onClick={async () => {
                  if (!edit.nameEn.trim()) return say('Type a name', 'error');
                  await saveDocs('categories', [{ ...edit, nameEn: edit.nameEn.trim(), nameUr: edit.nameUr.trim() }]);
                  setEdit(null);
                }}
              >
                Save
              </button>
            </div>
          </>
        )}
      </Sheet>
      <Confirm
        open={!!del}
        title={`Delete ${del?.nameEn}?`}
        text="Its items stay on the list (under “Other”) – move them to another group by editing them."
        yes="Delete"
        danger
        onNo={() => setDel(null)}
        onYes={async () => {
          if (del) await deleteDoc('categories', del);
          setDel(null);
          setEdit(null);
        }}
      />
    </Page>
  );
}

/* ───────────────────────── Choice groups ───────────────────────── */

export function OptionGroupsEditor() {
  const groups = useApp((s) => s.optionGroups);
  const items = useApp((s) => s.items);
  const saveDocs = useApp((s) => s.saveDocs);
  const deleteDoc = useApp((s) => s.deleteDoc);
  const say = useApp((s) => s.say);
  const [edit, setEdit] = useState<OptionGroup | null>(null);
  const [del, setDel] = useState<OptionGroup | null>(null);
  const [prices, setPrices] = useState<string[]>([]);

  const begin = (g: OptionGroup) => {
    setEdit(g);
    setPrices(g.choices.map((c) => (c.price ? String(c.price) : '')));
  };
  const setChoice = (i: number, patch: Partial<OptionChoice>) => edit && setEdit({ ...edit, choices: edit.choices.map((c, k) => (k === i ? { ...c, ...patch } : c)) });

  return (
    <Page
      title="Choices"
      ur="پسند"
      right={
        <button className="addbtn sm" onClick={() => begin({ id: newId(), updatedAt: 0, nameEn: '', nameUr: '', kind: 'many', choices: [{ id: newId(), nameEn: '', nameUr: '', price: 0 }], sort: groups.length + 1 })}>
          <Icon name="plus" size={16} /> Add
        </button>
      }
    >
      <p className="intro">Choices appear when an item is pressed and held: spice level, extra cheese, no salad… Turn them on for each item in its page.</p>
      <div className="grp-card">
        {groups.map((g) => (
          <div className="mrow" key={g.id}>
            <button className="mrow-hit" onClick={() => begin(g)}>
              <div className="mid">
                <div className="nm">
                  <b>{g.nameEn}</b>
                  <Ur>{g.nameUr}</Ur>
                </div>
                <div className="pr">
                  {g.kind === 'one' ? 'Pick one' : 'Pick any'} · {g.choices.map((c) => c.nameEn + (c.price ? ` +${c.price}` : '')).join(', ')}
                </div>
              </div>
            </button>
            <Icon name="caret-right" size={16} className="chev" />
          </div>
        ))}
      </div>

      <Sheet open={!!edit} onClose={() => setEdit(null)} title={groups.some((g) => g.id === edit?.id) ? 'Edit choices' : 'New choices'} tall>
        {edit && (
          <>
            <Field label="Name" value={edit.nameEn} onChange={(v) => setEdit({ ...edit, nameEn: v })} placeholder="e.g. Sauces" />
            <Field label="Name in Urdu" ur="اردو نام" value={edit.nameUr} onChange={(v) => setEdit({ ...edit, nameUr: v })} dir="rtl" />
            <div className="fl">
              <span className="lab">How many can be picked</span>
              <Seg
                value={edit.kind}
                onChange={(kind) => setEdit({ ...edit, kind })}
                options={[
                  { value: 'one', label: 'Exactly one' },
                  { value: 'many', label: 'Any number' },
                ]}
              />
            </div>
            <div className="fl">
              <span className="lab">Choices (extra price optional)</span>
              {edit.choices.map((c, i) => (
                <div className="sizerow" key={c.id}>
                  <input className="input" value={c.nameEn} placeholder="Name" onChange={(e) => setChoice(i, { nameEn: e.target.value })} />
                  <input className="input ur-input" dir="rtl" value={c.nameUr} placeholder="اردو" onChange={(e) => setChoice(i, { nameUr: e.target.value })} />
                  <div className="input money small">
                    <span>+</span>
                    <input inputMode="numeric" value={prices[i] ?? ''} placeholder="0" onChange={(e) => setPrices(prices.map((p, k) => (k === i ? e.target.value.replace(/\D/g, '').slice(0, 5) : p)))} />
                  </div>
                  {edit.choices.length > 1 && (
                    <button
                      className="x"
                      aria-label="Remove"
                      onClick={() => {
                        setEdit({ ...edit, choices: edit.choices.filter((_, k) => k !== i) });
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
                  setEdit({ ...edit, choices: [...edit.choices, { id: newId(), nameEn: '', nameUr: '', price: 0 }] });
                  setPrices([...prices, '']);
                }}
              >
                <Icon name="plus" size={16} /> Add a choice
              </button>
            </div>
            <div className="row-btns">
              {groups.some((g) => g.id === edit.id) && (
                <button className="btn ghost" onClick={() => setDel(edit)}>
                  <Icon name="trash" size={16} /> Delete
                </button>
              )}
              <button
                className="btn primary"
                onClick={async () => {
                  const choices = edit.choices
                    .map((c, i) => ({ ...c, nameEn: c.nameEn.trim(), nameUr: c.nameUr.trim(), price: Math.round(Number(prices[i] || 0)) }))
                    .filter((c) => c.nameEn);
                  if (!edit.nameEn.trim()) return say('Type a name for the group', 'error');
                  if (!choices.length) return say('Add at least one choice', 'error');
                  await saveDocs('optionGroups', [{ ...edit, nameEn: edit.nameEn.trim(), nameUr: edit.nameUr.trim(), choices }]);
                  setEdit(null);
                }}
              >
                Save
              </button>
            </div>
          </>
        )}
      </Sheet>
      <Confirm
        open={!!del}
        title={`Delete ${del?.nameEn}?`}
        text={`${items.filter((i) => del && i.optionGroupIds.includes(del.id)).length} items offer these choices; they simply won’t any more.`}
        yes="Delete"
        danger
        onNo={() => setDel(null)}
        onYes={async () => {
          if (del) await deleteDoc('optionGroups', del);
          setDel(null);
          setEdit(null);
        }}
      />
    </Page>
  );
}
