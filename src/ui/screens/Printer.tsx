/**
 * Settings → Printer: choose how this phone reaches its printer, test it,
 * and tune it (paper width, cutter or tear-off, speed).
 * Printer settings belong to this phone only.
 */
import { BleClient } from '@capacitor-community/bluetooth-le';
import { useEffect, useRef, useState } from 'react';
import { testSlip } from '../../core/slips';
import type { PrinterConfig, PrinterKind } from '../../core/types';
import { isAndroid, isIOS, isNative } from '../../platform/device';
import { askBluetoothOn, bleDisconnect, bluetoothState, openBluetoothSettings, scanForPrinters, whenBluetoothOn, type BtState, type FoundDevice } from '../../printing/ble';
import { PosPrinter, type PairedDevice, type UsbPrinter } from '../../printing/nativePlugin';
import { kindsAvailable, printSlips } from '../../printing/printer';
import { MAX_BOTTOM_MM, MIN_BOTTOM_MM, bottomMmOf, topMmOf } from '../../printing/encode';
import { useApp } from '../../state/app';
import { Field, Page, Row, Section, Seg } from '../components/bits';
import { Icon } from '../components/Icon';
import type { IconName } from '../icons-data';
import { Sheet } from '../components/Sheet';
import { SlipView } from '../components/SlipView';

const KINDS: Record<PrinterKind, { title: string; hint: string; icon: IconName }> = {
  ble: {
    title: 'Bluetooth',
    hint: isIOS ? 'Bluetooth printers that work with iPhone (“BLE”).' : 'Most small receipt printers. Finds printers nearby.',
    icon: 'bluetooth',
  },
  classic: { title: 'Bluetooth – paired', hint: 'For printers you paired in Android’s Bluetooth settings (PIN is usually 0000 or 1234).', icon: 'bluetooth' },
  usb: { title: 'USB cable', hint: 'Printer plugged into the phone with an OTG adapter.', icon: 'usb' },
  tcp: { title: 'WiFi / network', hint: 'Printer on the same WiFi, by its IP address (printed on its self-test page).', icon: 'wifi-high' },
  system: {
    title: isNative ? 'Phone’s print screen' : 'Browser print',
    hint: isIOS ? 'AirPrint printers.' : isAndroid ? 'Printers with an Android print app (e.g. the maker’s “print service”).' : 'Any printer installed on this computer.',
    icon: 'printer',
  },
  preview: { title: 'No printer – show on screen', hint: 'Slips appear on the screen. Good for trying the app.', icon: 'device-mobile' },
  none: { title: 'Not set up', hint: '', icon: 'printer' },
};

export function printerName(p: PrinterConfig): string {
  if (p.kind === 'none') return 'Not set up';
  if (p.kind === 'tcp') return `WiFi printer ${p.host ?? ''}`;
  if (p.deviceName) return `${KINDS[p.kind].title}: ${p.deviceName}`;
  return KINDS[p.kind].title;
}

export function PrinterScreen() {
  const cfg = useApp((s) => s.printer);
  const setPrinter = useApp((s) => s.setPrinter);
  const shopName = useApp((s) => s.shop?.nameEn ?? 'Shop');
  const say = useApp((s) => s.say);
  const [paired, setPaired] = useState<PairedDevice[] | null>(null);
  const [pairedOff, setPairedOff] = useState(false);
  const stopPairedWait = useRef<null | (() => void)>(null);
  useEffect(() => () => stopPairedWait.current?.(), []);
  const [usb, setUsb] = useState<UsbPrinter[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [askCut, setAskCut] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState(false);
  const [host, setHost] = useState(cfg.host ?? '');
  const [port, setPort] = useState(String(cfg.port ?? 9100));

  const update = (patch: Partial<PrinterConfig>) => setPrinter({ ...cfg, ...patch });

  const chooseKind = (kind: PrinterKind) => {
    setError(null);
    if (kind !== cfg.kind) {
      void bleDisconnect();
      update({ kind, deviceId: undefined, deviceName: undefined });
    }
  };

  // Load the lists of paired Bluetooth / USB printers when those kinds are chosen.
  useEffect(() => {
    if (cfg.kind === 'classic') loadPaired();
    if (cfg.kind === 'usb') loadUsb();
  }, [cfg.kind]); // eslint-disable-line react-hooks/exhaustive-deps

  // Coming back from Android's Bluetooth settings (after pairing a printer there): read the
  // paired list again by itself – no "Nothing paired yet" until someone finds Refresh.
  useEffect(() => {
    if (cfg.kind !== 'classic' && cfg.kind !== 'usb') return;
    const again = () => {
      if (document.visibilityState !== 'visible') return;
      if (cfg.kind === 'classic') void loadPaired();
      else void loadUsb();
    };
    document.addEventListener('visibilitychange', again);
    document.addEventListener('resume', again); // Capacitor: the app came back to the front
    window.addEventListener('focus', again);
    return () => {
      document.removeEventListener('visibilitychange', again);
      document.removeEventListener('resume', again);
      window.removeEventListener('focus', again);
    };
  }, [cfg.kind]); // eslint-disable-line react-hooks/exhaustive-deps

  async function loadPaired() {
    try {
      const r = await PosPrinter.listPaired();
      setPaired([...r.devices].sort((a, b) => Number(b.printer) - Number(a.printer)));
      setPairedOff(!r.enabled);
      if (!r.enabled) {
        stopPairedWait.current?.();
        stopPairedWait.current = whenBluetoothOn(() => void loadPaired());
      }
    } catch (e) {
      setError(String((e as Error)?.message ?? e));
    }
  }
  async function loadUsb() {
    try {
      setUsb((await PosPrinter.listUsb()).devices);
    } catch (e) {
      setError(String((e as Error)?.message ?? e));
    }
  }

  // Our own list of nearby Bluetooth printers (the phone's list is full of "Unknown" devices).
  // The sheet always opens: with Bluetooth off it says so, offers to switch it on, and starts
  // looking by itself the moment Bluetooth comes on (no sheet that flashes and vanishes).
  const [scan, setScan] = useState<{ open: boolean; list: FoundDevice[]; looking: boolean; bt: BtState; err?: string }>({ open: false, list: [], looking: false, bt: 'on' });
  const stopScan = useRef<null | (() => Promise<void>)>(null);
  const stopWait = useRef<null | (() => void)>(null);
  const endScan = () => {
    void stopScan.current?.();
    stopScan.current = null;
    stopWait.current?.();
    stopWait.current = null;
    setScan((x) => ({ ...x, looking: false }));
  };
  const pickBle = async () => {
    setError(null);
    endScan();
    await bleDisconnect();
    setScan({ open: true, list: [], looking: true, bt: 'on' });
    const bt = await bluetoothState();
    if (bt !== 'on') {
      setScan({ open: true, list: [], looking: false, bt });
      if (bt === 'off') stopWait.current = whenBluetoothOn(() => void pickBle());
      return;
    }
    try {
      stopScan.current = await scanForPrinters((list) => setScan((x) => ({ ...x, list })), 20_000);
      setTimeout(() => setScan((x) => ({ ...x, looking: false })), 20_000);
    } catch (e) {
      const msg = String((e as Error)?.message ?? e);
      const st = await bluetoothState();
      setScan({ open: true, list: [], looking: false, bt: st, err: st === 'on' && !/cancel/i.test(msg) ? msg : undefined });
      if (st === 'off') stopWait.current = whenBluetoothOn(() => void pickBle());
    }
  };
  const chooseFound = (d: FoundDevice) => {
    endScan();
    setScan((x) => ({ ...x, open: false }));
    update({ kind: 'ble', deviceId: d.deviceId, deviceName: d.name });
    say(`Printer chosen: ${d.name}`);
  };
  useEffect(() => () => void stopScan.current?.(), []);

  const test = async () => {
    setError(null);
    if (cfg.kind === 'preview') return setPreview(true);
    setBusy(true);
    try {
      await printSlips([testSlip(shopName, cfg.paper)], cfg);
      if (cfg.kind !== 'system') setAskCut(true);
    } catch (e) {
      setError(String((e as Error)?.message ?? e));
    } finally {
      setBusy(false);
    }
  };

  const ready =
    cfg.kind === 'preview' || cfg.kind === 'system' || (cfg.kind === 'tcp' && !!cfg.host) || ((cfg.kind === 'ble' || cfg.kind === 'classic' || cfg.kind === 'usb') && !!cfg.deviceId);
  const bytes = cfg.kind === 'ble' || cfg.kind === 'classic' || cfg.kind === 'usb' || cfg.kind === 'tcp';

  return (
    <Page title="Printer" ur="پرنٹر">
      <Section title="How is the printer connected?">
        {kindsAvailable().map((k) => (
          <button key={k} className={`kind ${cfg.kind === k ? 'on' : ''}`} onClick={() => chooseKind(k)}>
            <span className="kind-ic">
              <Icon name={KINDS[k].icon} size={22} />
            </span>
            <span className="kind-t">
              <b>{KINDS[k].title}</b>
              <small>{KINDS[k].hint}</small>
            </span>
            <span className="radio">{cfg.kind === k && <i />}</span>
          </button>
        ))}
        {/* The others exist too – just not on this device (a browser can't reach WiFi / USB printers). */}
        {(['tcp', 'usb', 'classic', 'ble'] as PrinterKind[]).filter((k) => !kindsAvailable().includes(k)).map((k) => (
          <div key={k} className="kind off" aria-disabled="true">
            <span className="kind-ic">
              <Icon name={KINDS[k].icon} size={22} />
            </span>
            <span className="kind-t">
              <b>{KINDS[k].title}</b>
              <small>{k === 'classic' || k === 'usb' ? 'In the Android app (tablet / phone).' : isNative ? 'Not on this phone.' : 'In the installed app (Android tablet / iPhone) – a browser cannot reach this printer.'}</small>
            </span>
          </div>
        ))}
      </Section>

      {cfg.kind === 'ble' && (
        <Section title="Bluetooth printer">
          <Row title={cfg.deviceName ?? 'No printer chosen'} hint={cfg.deviceName ? 'Chosen printer' : 'Switch the printer on, then tap “Find printer”.'}>
            <button className="btn primary sm" onClick={pickBle}>
              <Icon name="magnifying-glass" size={16} /> {cfg.deviceId ? 'Change' : 'Find printer'}
            </button>
          </Row>
          {isAndroid && (
            <Row title="Not in the list?" hint="Many printers are “paired” printers instead – choose “Bluetooth – paired” above." />
          )}
        </Section>
      )}

      {cfg.kind === 'classic' && (
        <Section
          title="Paired printers"
          hint={
            <span className="row-gap">
              <button className="linkbtn" onClick={loadPaired}>
                <Icon name="arrows-clockwise" size={15} /> Refresh
              </button>
              <button className="linkbtn" onClick={() => BleClient.openBluetoothSettings().catch(() => {})}>
                <Icon name="gear" size={15} /> Open Bluetooth settings to pair
              </button>
            </span>
          }
        >
          {pairedOff && <BtOff state="off" onOn={() => void loadPaired()} />}
          {paired === null && <Row title="Looking…" />}
          {paired?.length === 0 && <Row title="Nothing paired yet" hint="Pair the printer in Android’s Bluetooth settings first, then tap Refresh." />}
          {paired?.map((d) => (
            <button key={d.address} className={`kind ${cfg.deviceId === d.address ? 'on' : ''}`} onClick={() => update({ deviceId: d.address, deviceName: d.name })}>
              <span className="kind-ic">
                <Icon name={d.printer ? 'printer' : 'bluetooth'} size={20} />
              </span>
              <span className="kind-t">
                <b>{d.name}</b>
                <small>
                  {d.address}
                  {d.printer ? ' · printer' : ''}
                </small>
              </span>
              <span className="radio">{cfg.deviceId === d.address && <i />}</span>
            </button>
          ))}
        </Section>
      )}

      {cfg.kind === 'usb' && (
        <Section
          title="USB printers"
          hint={
            <button className="linkbtn" onClick={loadUsb}>
              <Icon name="arrows-clockwise" size={15} /> Refresh
            </button>
          }
        >
          {usb?.length === 0 && <Row title="No USB printer found" hint="Plug the printer in with an OTG adapter, switch it on, then tap Refresh." />}
          {usb?.map((d) => (
            <button key={d.id} className={`kind ${cfg.deviceId === d.id ? 'on' : ''}`} onClick={() => update({ deviceId: d.id, deviceName: d.name })}>
              <span className="kind-ic">
                <Icon name="usb" size={20} />
              </span>
              <span className="kind-t">
                <b>{d.name}</b>
                <small>
                  ID {d.vendorId.toString(16)}:{d.productId.toString(16)}
                </small>
              </span>
              <span className="radio">{cfg.deviceId === d.id && <i />}</span>
            </button>
          ))}
        </Section>
      )}

      {cfg.kind === 'tcp' && (
        <Section title="WiFi printer">
          <div className="pad">
            <Field label="IP address" value={host} onChange={setHost} placeholder="192.168.1.100" inputMode="decimal" />
            <Field label="Port" value={port} onChange={(v) => setPort(v.replace(/\D/g, '').slice(0, 5))} placeholder="9100" inputMode="numeric" />
            <button className="btn primary block" onClick={() => update({ host: host.trim(), port: Number(port) || 9100, deviceName: host.trim() })}>
              Save address
            </button>
            {isIOS && <p className="hint">The first time, iPhone asks to “find devices on your local network” – tap Allow.</p>}
          </div>
        </Section>
      )}

      {cfg.kind !== 'none' && (
        <Section title="Paper and test">
          <div className="srow col">
            <div className="srow-text">
              <div className="srow-title">
                <b>Paper width</b>
              </div>
              <div className="srow-hint">Small printers use 58 mm rolls. Big counter printers use 80 mm.</div>
            </div>
            <Seg
              value={cfg.paper}
              onChange={(paper) => update({ paper })}
              options={[
                { value: 58, label: '58 mm' },
                { value: 80, label: '80 mm' },
              ]}
            />
          </div>
          {bytes && (
          <div className="srow col">
            <div className="srow-text">
              <div className="srow-title">
                <b>Print as</b>
              </div>
              <div className="srow-hint">
                {cfg.mode === 'image'
                  ? 'Picture: the app’s own clean letters. A moment slower than text on Bluetooth.'
                  : 'Text: the printer’s own letters. Fastest. The logo still prints as a picture.'}
              </div>
            </div>
            <Seg
              value={cfg.mode}
              onChange={(mode) => update({ mode })}
              options={[
                { value: 'image', label: 'Picture (best look)' },
                { value: 'text', label: 'Text (fastest)' },
              ]}
            />
          </div>
          )}
          <div className="pad">
            <button className="bigbtn" disabled={!ready || busy} onClick={test}>
              <Icon name="printer" size={24} fill />
              <span className="lbl">
                <b>{busy ? 'Printing…' : cfg.kind === 'preview' ? 'Show test slip' : 'Print test slip'}</b>
              </span>
            </button>
            {error && <p className="err">{error}</p>}
          </div>
        </Section>
      )}

      {bytes && (
        <Section title="Fine tuning" hint="Change these only if slips don’t come out right.">
          <div className="srow col">
            <div className="srow-text">
              <div className="srow-title">
                <b>Cutting</b>
              </div>
              <div className="srow-hint">
                {cfg.cut === 'cutter'
                  ? 'This printer cuts each slip by itself.'
                  : cfg.cut === 'tear'
                    ? 'Tear-off printer: the app waits between slips so each one can be torn off.'
                    : 'Print a test slip and the app will ask.'}
              </div>
            </div>
            <Seg
              value={cfg.cut === 'cutter' ? 'cutter' : 'tear'}
              onChange={(cut) => update({ cut })}
              options={[
                { value: 'tear', label: 'Tear off' },
                { value: 'cutter', label: 'Cuts itself' },
              ]}
            />
          </div>
          {cfg.cut !== 'cutter' && (
            <Stepper title="Pause between slips" hint="Seconds to tear off a slip before the next one prints." value={cfg.tearPauseSec} min={0} max={10} unit="s" onChange={(tearPauseSec) => update({ tearPauseSec })} />
          )}
          <Stepper
            title="Space above (mm)"
            hint={cfg.cut === 'cutter' ? 'Extra space before the first line. 0 = as little as the printer allows (about 1.5 cm always stays: the gap between its print head and cutter).' : 'Extra space before the first line. 0 saves paper.'}
            value={topMmOf(cfg)}
            min={0}
            max={20}
            onChange={(topMm) => update({ topMm, topLines: 0 })}
          />
          {cfg.cut === 'cutter' ? (
            <Stepper
              title={cfg.mode === 'image' ? 'Space below (mm) – picture' : 'Space below (mm) – text'}
              hint={`Paper fed after the last line, before the cut. Picture and text each keep their own number (Speed-X: picture 30, text 8). If the cut touches the last line, add a little.`}
              value={bottomMmOf(cfg)}
              min={MIN_BOTTOM_MM}
              max={MAX_BOTTOM_MM}
              onChange={(mm) => update(cfg.mode === 'image' ? { bottomMmPic: mm } : { bottomMm: mm })}
            />
          ) : (
            <Stepper
              title="Blank lines after each slip"
              hint="More lines if the last line stays inside the printer."
              value={cfg.feedLines}
              min={0}
              max={10}
              onChange={(feedLines) => update({ feedLines })}
            />
          )}
          {(cfg.kind === 'ble' || cfg.kind === 'classic') && (
            <div className="srow col">
              <div className="srow-text">
                <div className="srow-title">
                  <b>Bluetooth speed</b>
                </div>
                <div className="srow-hint">Choose “Slow” if slips print half-way or garbled.</div>
              </div>
              <Seg
                value={cfg.bleSpeed}
                onChange={(bleSpeed) => update({ bleSpeed })}
                options={[
                  { value: 'normal', label: 'Normal' },
                  { value: 'slow', label: 'Slow' },
                ]}
              />
            </div>
          )}
        </Section>
      )}

      <Sheet
        open={scan.open}
        onClose={() => (endScan(), setScan((x) => ({ ...x, open: false })))}
        title={scan.looking ? 'Looking for printers…' : 'Bluetooth printers nearby'}
      >
        {scan.bt !== 'on' ? (
          <BtOff state={scan.bt} onOn={() => void pickBle()} />
        ) : (<>
        <p className="muted">Switch the printer on and keep it close. Tap it when it appears.</p>
        {scan.err && <p className="err">{scan.err}</p>}
        <div className="scanlist">
          {scan.list.map((d) => (
            <button key={d.deviceId} className={`kind ${cfg.deviceId === d.deviceId ? 'on' : ''}`} onClick={() => chooseFound(d)}>
              <span className="kind-ic">
                <Icon name={d.printer ? 'printer' : 'bluetooth'} size={20} />
              </span>
              <span className="kind-t">
                <b>{d.name}</b>
                <small>{[d.printer ? 'Printer' : 'Other device', signal(d.rssi)].filter(Boolean).join(' · ')}</small>
              </span>
              <span className="radio">{cfg.deviceId === d.deviceId && <i />}</span>
            </button>
          ))}
          {scan.looking && (
            <div className="scanning">
              <span className="spin" /> Searching…
            </div>
          )}
          {!scan.looking && !scan.list.length && <Row title="No printer found" hint="Is it switched on? Is Bluetooth on? Try again." />}
        </div>
        {!scan.looking && (
          <button className="btn ghost block" onClick={pickBle}>
            <Icon name="arrows-clockwise" size={16} /> Search again
          </button>
        )}
        </>)}
      </Sheet>

      <Sheet open={askCut} onClose={() => setAskCut(false)} title="Did it print?">
        <p className="muted">Look at the test slip. Did the paper cut by itself at the end?</p>
        <div className="col-btns">
          <button className="btn primary block" onClick={() => (update({ cut: 'cutter', feedLines: 0 }), setAskCut(false), say('Saved: the printer cuts by itself'))}>
            Yes, it cut the paper
          </button>
          <button className="btn ghost block" onClick={() => (update({ cut: 'tear' }), setAskCut(false), say('Saved: tear-off printer'))}>
            No, I tear it off
          </button>
          <button className="btn ghost block" onClick={() => (setAskCut(false), setError('Nothing printed? Check the printer is on, has paper (shiny side out) and is close by. Try “Bluetooth – paired”, “Slow” speed or “Picture” below.'))}>
            Nothing came out
          </button>
        </div>
      </Sheet>

      <Sheet open={preview} onClose={() => setPreview(false)} title="Test slip">
        <div className="slip-strip in-sheet">
          <SlipView slip={testSlip(shopName, cfg.paper)} paper={cfg.paper} />
        </div>
      </Sheet>
    </Page>
  );
}

/** Signal strength in words. */
function signal(rssi?: number): string {
  if (rssi == null) return '';
  return rssi > -60 ? 'very close' : rssi > -75 ? 'close' : 'far';
}

function Stepper({ title, hint, value, min, max, unit = '', onChange }: { title: string; hint: string; value: number; min: number; max: number; unit?: string; onChange: (v: number) => void }) {
  return (
    <Row title={title} hint={hint}>
      <span className="stepper small">
        <button onClick={() => onChange(Math.max(min, value - 1))} disabled={value <= min} aria-label="Less">
          <Icon name="minus" size={16} />
        </button>
        <span className="v">
          {value}
          {unit}
        </span>
        <button onClick={() => onChange(Math.min(max, value + 1))} disabled={value >= max} aria-label="More">
          <Icon name="plus" size={16} />
        </button>
      </span>
    </Row>
  );
}

/** Bluetooth is off / not allowed: say it plainly and offer the way out. */
export function BtOff({ state, onOn }: { state: BtState; onOn: () => void }) {
  const say = useApp((s) => s.say);
  return (
    <div className="btoff">
      <span className="btoff-ic"><Icon name="bluetooth" size={30} /><i /></span>
      {state === 'denied' ? (
        <>
          <b>Bluetooth is not allowed for this app</b>
          <p className="muted">Allow “Bluetooth” for this app in the phone’s settings, then come back.</p>
          <button className="btn primary block" onClick={() => void openBluetoothSettings()}><Icon name="gear" size={17} /> Open settings</button>
        </>
      ) : state === 'none' ? (
        <>
          <b>No Bluetooth on this device</b>
          <p className="muted">Use a WiFi or USB printer instead.</p>
        </>
      ) : (
        <>
          <b>Bluetooth is off</b>
          {isAndroid ? (
            <>
              <p className="muted">Switch it on to find and use the printer.</p>
              <button className="btn primary block" onClick={async () => ((await askBluetoothOn()) ? onOn() : say('Bluetooth is still off'))}>
                <Icon name="bluetooth" size={17} /> Turn on Bluetooth
              </button>
            </>
          ) : (
            <p className="muted">Swipe down from the top-right corner and tap the Bluetooth button. This continues by itself once it is on.</p>
          )}
          <div className="scanning"><span className="spin" /> Waiting for Bluetooth…</div>
        </>
      )}
    </div>
  );
}
