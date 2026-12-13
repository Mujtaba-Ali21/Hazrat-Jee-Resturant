/**
 * Backup: the free online backup (Firebase) and the backup file.
 */
import { useEffect, useState } from 'react';
import { clock, shortDate, ymd } from '../../core/time';
import { restoreBackupFile, saveBackupFile } from '../../data/backup';
import { BLOCK, firstNumber } from '../../core/numbers';
import type { DeviceDoc } from '../../core/types';
import { getNumberBlock, listDevices, registerDevice, setNumberBase } from '../../data/devices';
import { getMeta } from '../../data/repo';
import { pickFile } from '../../platform/device';
import { useApp } from '../../state/app';
import { firebaseConfigured } from '../../sync/firebase';
import { sync, type SyncInfo } from '../../sync/sync';
import { Field, Page, Row, Section, Seg, Switch } from '../components/bits';
import { Icon } from '../components/Icon';
import { Confirm, Sheet } from '../components/Sheet';

/** The online backup's status, kept up to date. */
export function useSync(): SyncInfo {
  const [info, setInfo] = useState(sync.info);
  useEffect(() => sync.subscribe(setInfo), []);
  return info;
}

function when(ts: number | null): string {
  if (!ts) return 'never';
  const d = new Date(ts);
  return ymd(d) === ymd(new Date()) ? `today ${clock(ts)}` : `${shortDate(ymd(d))} ${clock(ts)}`;
}

export function BackupScreen() {
  const info = useSync();
  const shop = useApp((s) => s.shop)!;
  const reloadMenu = useApp((s) => s.reloadMenu);
  const refreshNext = useApp((s) => s.refreshNext);
  const say = useApp((s) => s.say);
  const [lastFile, setLastFile] = useState<number | null>(null);
  const [joining, setJoining] = useState(false);
  const [chooseStart, setChooseStart] = useState(false);
  const startNew = async () => {
    setChooseStart(false);
    setBusy(true);
    try {
      await sync.enableNew();
    } catch (e) {
      setErr(String((e as Error)?.message ?? e));
    }
    setBusy(false);
  };
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [confirmOff, setConfirmOff] = useState(false);
  const on = info.status !== 'off' && info.status !== 'not-configured';

  useEffect(() => {
    getMeta<number>('lastBackupAt').then((t) => setLastFile(t ?? null));
  }, []);

  const shareCode = async () => {
    if (!info.shopCode) return;
    try {
      await navigator.clipboard.writeText(info.shopCode);
      say('Shop code copied');
    } catch {
      say(info.shopCode);
    }
  };

  return (
    <Page title="Backup" ur="بیک اپ">
      <Section
        title="Online backup (free)"
        hint="Sales and the menu are copied online whenever there is internet. Photos stay on the phone. Works the same without internet – it catches up later."
      >
        {!firebaseConfigured ? (
          <Row
            title="Not set up in this app"
            hint="The developer adds the Firebase settings (.env file) when building the app. Until then use the backup file below."
          />
        ) : (
          <>
            <Row title="Online backup" hint={statusText(info)}>
              <Switch
                on={on}
                onChange={async (v) => {
                  setErr(null);
                  if (!v) return setConfirmOff(true);
                  setChooseStart(true);
                }}
                label="Online backup"
              />
            </Row>
            <Sheet open={chooseStart} onClose={() => setChooseStart(false)} title="Switch on online backup">
              <p className="muted">
                Is the app already running on another phone or tablet of this shop? Then <b>link</b> this one to it – the menu, sales and the licence come
                over by themselves. Starting a new backup makes this phone a separate shop.
              </p>
              <div className="col-btns">
                <button className="btn primary block" onClick={() => (setChooseStart(false), setJoining(true))}>
                  Link to my shop (another phone has it)
                </button>
                <button className="btn ghost block" onClick={() => void startNew()}>
                  This is the shop’s first phone – start
                </button>
              </div>
            </Sheet>
            {on && info.shopCode && (
              <div className="shopcode">
                <span className="lab">Shop code – keep it secret</span>
                <button className="code" onClick={shareCode}>
                  {info.shopCode}
                  <Icon name="copy" size={18} />
                </button>
                <span className="hint">Type this code on another phone or on the website to see this shop there. Anyone with the code can see the sales.</span>
              </div>
            )}
            {on && (
              <Row title="Save now" hint={`Last saved: ${when(info.lastSyncAt)}${info.pending ? ` · ${info.pending} waiting` : ''}`}>
                <button className="btn ghost sm" disabled={info.status === 'syncing'} onClick={() => sync.syncNow()}>
                  <Icon name="cloud-arrow-up" size={16} /> {info.status === 'syncing' ? 'Saving…' : 'Sync'}
                </button>
              </Row>
            )}
            {!on && (
              <Row title="Link to my shop" hint="Already using the app on another phone? Type its shop code here." onClick={() => setJoining(true)} chevron />
            )}
            {on && (
              <Row
                title="Link to a different shop"
                hint="This phone started its own backup by mistake? Type the shop code of the shop’s main phone. Sales made here are kept and copied over."
                onClick={() => setJoining(true)}
                chevron
              />
            )}
            {(err || info.error) && <p className="err pad">{err ?? info.error}</p>}
            {busy && <p className="hint pad">Starting…</p>}
          </>
        )}
      </Section>

      {on && <DeviceNumbers syncedAt={info.lastSyncAt} />}

      <Section title="Backup file" hint="One file with everything – menu, photos and all sales. Keep it on Google Drive or send it to yourself on WhatsApp. On a new phone, restore it here.">
        <Row title="Save backup file" hint={`Last saved: ${when(lastFile)}`}>
          <button
            className="btn primary sm"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await saveBackupFile(shop.nameEn);
                setLastFile(Date.now());
              } catch (e) {
                const msg = String((e as Error)?.message ?? e);
                if (!/cancel/i.test(msg)) say('Could not save the file: ' + msg, 'error');
              }
              setBusy(false);
            }}
          >
            <Icon name="download-simple" size={16} /> Save
          </button>
        </Row>
        <Row title="Restore from a file" hint="Adds what's in the file. Newer changes on this phone are kept.">
          <button
            className="btn ghost sm"
            disabled={busy}
            onClick={async () => {
              const f = await pickFile('application/json,.json');
              if (!f) return;
              setBusy(true);
              try {
                const r = await restoreBackupFile(f);
                await reloadMenu();
                await refreshNext();
                sync.soon();
                say(`Restored: ${r.items} items and ${r.orders} orders`);
              } catch (e) {
                say(String((e as Error)?.message ?? e), 'error');
              }
              setBusy(false);
            }}
          >
            <Icon name="upload-simple" size={16} /> Restore
          </button>
        </Row>
      </Section>

      <JoinSheet open={joining} code={code} setCode={setCode} onClose={() => setJoining(false)} />
      <Confirm
        open={confirmOff}
        title="Switch off online backup?"
        text="Nothing is deleted – not on this phone, not online. New sales just stop being copied. To switch it on again later with the same data, use “Link to my shop” and the shop code."
        yes="Switch off"
        onNo={() => setConfirmOff(false)}
        onYes={async () => {
          setConfirmOff(false);
          await sync.disable();
        }}
      />
    </Page>
  );
}

/**
 * "Token numbers on this device": each device counts in its own block
 * (website 1, 2, 3… – phone 501, 502…), so tokens never clash, even without
 * internet. See core/numbers.ts.
 */
function DeviceNumbers({ syncedAt }: { syncedAt: number | null }) {
  const refreshNext = useApp((s) => s.refreshNext);
  const say = useApp((s) => s.say);
  const [base, setBase] = useState<number | null>(null);
  const [me, setMe] = useState('');
  const [devices, setDevices] = useState<DeviceDoc[]>([]);
  const [name, setName] = useState('');
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let alive = true;
    void (async () => {
      const b = await getNumberBlock();
      const l = await listDevices();
      if (!alive) return;
      setBase(b.base);
      setMe(l.me);
      setDevices(l.devices);
      setName((n) => n || (l.devices.find((d) => d.id === l.me)?.name ?? ''));
    })();
    return () => {
      alive = false;
    };
  }, [syncedAt, reload]);

  if (base === null) return null;
  // Only devices seen in the last 30 days can clash.
  const recent = devices.filter((d) => d.id !== me && Date.now() - (d.lastSeen ?? 0) < 30 * 86400_000);
  const clash = recent.filter((d) => d.numberBase === base);
  const choices = [0, BLOCK, 2 * BLOCK, 3 * BLOCK];
  if (!choices.includes(base)) choices.push(base);

  return (
    <Section
      title="Token numbers"
      ur="ٹوکن نمبر"
      hint={devices.length >= 2
        ? `With internet all ${devices.length} devices share one count: one prints 5, the next prints 6. Without internet this device uses its own numbers (from ${firstNumber((base ?? 0) + 500)}), so no token is ever given twice; back online it continues the shared count.`
        : 'This device counts 1, 2, 3 … every day. Link a second device and both share one count online.'}
    >
      <div className="pad">
        <p className="hint">{devices.length >= 2 ? 'This device’s own range (used only without internet):' : 'Tokens on this device start at:'}</p>
        <Seg
          value={base}
          options={choices.map((b) => ({ value: b, label: String(firstNumber(b)) }))}
          onChange={async (b) => {
            await setNumberBase(b);
            setBase(b);
            await refreshNext();
            setReload((r) => r + 1);
            say(`Tokens on this device now start at ${firstNumber(b)}`);
          }}
        />
      </div>
      {clash.length > 0 && (
        <p className="err pad">
          {clash.map((d) => d.name).join(', ')} also starts at {firstNumber(base)}. Pick another start here, or the same token can come out twice when the internet is off.
        </p>
      )}
      <div className="pad">
        <Field
          label="Name of this device"
          value={name}
          onChange={setName}
          placeholder="Counter laptop, Owner’s phone…"
          maxLength={30}
        />
        <button
          className="btn ghost sm"
          disabled={!name.trim() || name.trim() === devices.find((d) => d.id === me)?.name}
          onClick={async () => {
            await registerDevice({ force: true, name });
            setReload((r) => r + 1);
            say('Saved');
          }}
        >
          Save name
        </button>
      </div>
      {devices.map((d) => (
        <Row
          key={d.id}
          title={
            <>
              {d.name}
              {d.id === me && <span className="tag">this device</span>}
            </>
          }
          hint={`Tokens from ${firstNumber(d.numberBase)} · last seen ${when(d.lastSeen)}`}
        />
      ))}
    </Section>
  );
}

function statusText(i: SyncInfo): string {
  switch (i.status) {
    case 'ok':
      return i.pending ? `${i.pending} changes waiting` : `All saved · ${when(i.lastSyncAt)}`;
    case 'syncing':
      return 'Saving…';
    case 'offline':
      return `No internet – ${i.pending} changes will be saved later`;
    case 'error':
      return 'Problem – see below';
    default:
      return 'Off';
  }
}

/** Type a shop code to connect this phone (or the website) to an existing shop. */
export function JoinSheet({ open, onClose, code, setCode, onJoined }: { open: boolean; onClose: () => void; code: string; setCode: (v: string) => void; onJoined?: () => void }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const reloadMenu = useApp((s) => s.reloadMenu);
  const refreshNext = useApp((s) => s.refreshNext);
  const say = useApp((s) => s.say);
  return (
    <Sheet open={open} onClose={onClose} title="Link to my shop">
      <p className="muted">On the phone that already has the shop: Settings → Backup → shop code.</p>
      <Field label="Shop code" value={code} onChange={(v) => setCode(v.toUpperCase())} placeholder="XXXX-XXXX-XXXX-XXXX" autoFocus />
      {err && <p className="err">{err}</p>}
      <button
        className="btn primary block"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setErr(null);
          // The code is checked first (a wrong code shows here). Then the sheet closes – after
          // 5 seconds at most – and the licence, menu and sales keep coming in the background
          // (licence first). Nobody waits at the counter for the sales history.
          let closed = false;
          const close = () => {
            if (closed) return;
            closed = true;
            setBusy(false);
            onClose();
            onJoined?.();
          };
          try {
            const done = sync.join(code, () => {
              say('Linked – getting the shop’s licence and menu…');
              setTimeout(close, 5000);
            });
            await done;
            await reloadMenu();
            await refreshNext();
            // The shop's licence comes with it (the "control" record): use it now, not at the next check.
            await useApp.getState().refreshLicence(false, true);
            const lic = useApp.getState().licence;
            if (sync.info.status !== 'ok') say('Linked. The rest of the sales history is still downloading – this carries on by itself.');
            else say(lic.demo ? 'Linked! The shop’s menu and sales are here now.' : `Linked! Licence ${lic.id}, menu and sales are here now.`);
            close();
          } catch (e) {
            if (closed) say(String((e as Error)?.message ?? e), 'error');
            else {
              setErr(String((e as Error)?.message ?? e));
              setBusy(false);
            }
          }
        }}
      >
        {busy ? 'Linking…' : 'Link'}
      </button>
    </Sheet>
  );
}
