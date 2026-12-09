/**
 * Menu (owner only): every item by food group, with a quick "sold out" switch.
 * Tap an item to edit it; "Add" makes a new one.
 */
import { rs } from '../../core/money';
import type { Item } from '../../core/types';
import { useApp } from '../../state/app';
import { Switch, Ur } from '../components/bits';
import { FoodImage } from '../components/Food';
import { Icon } from '../components/Icon';

export function MenuScreen() {
  const items = useApp((s) => s.items);
  const categories = useApp((s) => s.categories);
  const counters = useApp((s) => s.counters);
  const open = useApp((s) => s.open);
  const saveDocs = useApp((s) => s.saveDocs);
  const lockNow = useApp((s) => s.lockNow);
  const hasPin = useApp((s) => !!s.shop?.pin);

  const groups = [
    ...categories.map((c) => ({ id: c.id, en: c.nameEn, ur: c.nameUr, items: items.filter((i) => i.categoryId === c.id) })),
    { id: 'other', en: 'No group', ur: '', items: items.filter((i) => !categories.some((c) => c.id === i.categoryId)) },
  ].filter((g) => g.items.length);

  const toggle = (it: Item, available: boolean) => saveDocs('items', [{ ...it, available }]);

  return (
    <div className="screen list-screen">
      <header className="ptitle">
        <div className="l">
          <b>Menu</b>
          <Ur>سروسز</Ur>
        </div>
        <div className="ptitle-r">
          {hasPin && (
            <button className="lockbtn" onClick={lockNow}>
              <Icon name="lock-simple-open" size={15} fill /> Lock
            </button>
          )}
          <button className="addbtn" onClick={() => open({ name: 'item' })}>
            <Icon name="plus" size={18} /> Add <Ur>نیا</Ur>
          </button>
        </div>
      </header>

      <div className="scroll">
        <div className="menu-tools">
          <button onClick={() => open({ name: 'counters' })}>
            <Icon name="storefront" size={20} />
            <span>
              <b>Sections</b>
              <small>{counters.length} · own token numbers</small>
            </span>
          </button>
          <button onClick={() => open({ name: 'categories' })}>
            <Icon name="squares-four" size={20} />
            <span>
              <b>Groups</b>
              <small>{categories.length} groups</small>
            </span>
          </button>
          <button onClick={() => open({ name: 'optionGroups' })}>
            <Icon name="sliders-horizontal" size={20} />
            <span>
              <b>Choices</b>
              <small>sauces, extras…</small>
            </span>
          </button>
        </div>

        {groups.length === 0 && (
          <div className="empty">
            <Icon name="fork-knife" size={36} />
            <b>No items yet</b>
            <span>Tap “Add” to put your first item on the menu.</span>
          </div>
        )}

        {groups.map((g) => (
          <div className="grp" key={g.id}>
            <div className="gh">
              <span>{g.en}</span>
              <Ur>{g.ur}</Ur>
              <span className="c">
                {g.items.length} item{g.items.length === 1 ? '' : 's'}
              </span>
            </div>
            <div className="grp-card">
              {g.items.map((it) => {
                const counter = counters.find((c) => c.id === it.counterId);
                return (
                  <div className={`mrow ${it.available ? '' : 'off'}`} key={it.id}>
                    <button className="mrow-hit" onClick={() => open({ name: 'item', id: it.id })}>
                      <div className="well">
                        <FoodImage item={it} />
                      </div>
                      <div className="mid">
                        <div className="nm">
                          <b>{it.nameEn}</b>
                          <Ur>{it.nameUr}</Ur>
                        </div>
                        <div className="pr">
                          {it.sizes.map((s) => (s.nameEn ? `${s.nameEn} ${s.price}` : rs(s.price))).join(' · ')}
                        </div>
                        <div className="tags">
                          {counter && (
                            <span className="tag">
                              <Icon name="storefront" size={11} /> {counter.name}
                            </span>
                          )}
                          {it.fridge && (
                            <span className="tag">
                              <Icon name="bag" size={11} /> Product
                            </span>
                          )}
                          {!it.available && <span className="outtag">Sold out</span>}
                        </div>
                      </div>
                    </button>
                    <Switch on={it.available} onChange={(v) => toggle(it, v)} label={`${it.nameEn} available`} />
                  </div>
                );
              })}
            </div>
          </div>
        ))}
        <p className="hint center">Switch an item off when it’s finished for today – it disappears from the order screen.</p>
      </div>
    </div>
  );
}
