/**
 * Bluetooth LE printers (Android, iPhone, and Chrome on the website).
 *
 * Bluetooth printers don't all use the same "channel" (service) for print
 * data, so we know the common ones and, failing that, use the first channel
 * that accepts data.
 */
import { BleClient, ConnectionPriority, numbersToDataView } from '@capacitor-community/bluetooth-le';
import { isAndroid, isNative, sleep } from '../platform/device';

/** [service, characteristic] pairs used by popular cheap printers. */
const KNOWN: [string, string][] = [
  ['000018f0-0000-1000-8000-00805f9b34fb', '00002af1-0000-1000-8000-00805f9b34fb'], // most 58 mm printers
  ['e7810a71-73ae-499d-8c15-faa9aef0c3f2', 'bef8d6c9-9c21-4c9e-b632-bd58c1009f9f'], // many Chinese thermal printers
  ['49535343-fe7d-4ae5-8fa9-9fafd205e455', '49535343-8841-43f4-a8d4-ecbe34729bb3'], // Microchip/ISSC modules
  ['0000ff00-0000-1000-8000-00805f9b34fb', '0000ff02-0000-1000-8000-00805f9b34fb'],
  ['0000ffe0-0000-1000-8000-00805f9b34fb', '0000ffe1-0000-1000-8000-00805f9b34fb'], // HM-10 style modules
  ['6e400001-b5a3-f393-e0a9-e50e24dcca9e', '6e400002-b5a3-f393-e0a9-e50e24dcca9e'], // Nordic UART
  ['0000ae30-0000-1000-8000-00805f9b34fb', '0000ae01-0000-1000-8000-00805f9b34fb'],
  ['0000fee7-0000-1000-8000-00805f9b34fb', '0000fec7-0000-1000-8000-00805f9b34fb'],
];
const GENERIC = ['00001800', '00001801', '0000180a', '0000180f']; // name, battery… – never print data

let ready: Promise<void> | null = null;
function init(): Promise<void> {
  if (!ready) {
    // androidNeverForLocation: on Android 12+ we only ask for "Nearby devices", not location.
    ready = BleClient.initialize({ androidNeverForLocation: true }).catch((e) => {
      ready = null;
      throw e;
    });
  }
  return ready;
}

export interface FoundDevice {
  deviceId: string;
  name: string;
  rssi?: number;
  /** Looks like a printer (name or the data channel it announces). */
  printer: boolean;
}

const PRINTER_NAME = /print|printer|pos|thermal|receipt|speed|hoin|xprinter|rongta|gprinter|munbyn|mpt|rpp|pt-?\d|xp-?\d|tp-?\d|mtp|hm-?e|bt-?\d|bluetooth printer/i;

/** Bluetooth right now: on, off, not allowed for this app, or not there at all. */
export type BtState = 'on' | 'off' | 'denied' | 'none';

export async function bluetoothState(): Promise<BtState> {
  if (!isNative) return 'on';
  try {
    await init();
  } catch (e) {
    const m = String((e as Error)?.message ?? e);
    if (/unauthori|denied|permission|not allowed/i.test(m)) return 'denied';
    if (/unsupported|not available|no bluetooth/i.test(m)) return 'none';
    return 'off'; // iPhone: starting Bluetooth fails while it is switched off
  }
  try {
    return (await BleClient.isEnabled()) ? 'on' : 'off';
  } catch {
    return 'off';
  }
}

/** Android: the phone's own "Turn on Bluetooth?" box. iPhone can't – returns false. */
export async function askBluetoothOn(): Promise<boolean> {
  if (!isAndroid) return (await bluetoothState()) === 'on';
  try {
    await init();
    await BleClient.requestEnable();
  } catch {
    /* said no */
  }
  return (await bluetoothState()) === 'on';
}

/** Android: Bluetooth settings. iPhone: this app's settings (where Bluetooth can be allowed). */
export async function openBluetoothSettings(): Promise<void> {
  try {
    if (isAndroid) await BleClient.openBluetoothSettings();
    else await BleClient.openAppSettings();
  } catch {
    /* nothing to open (website) */
  }
}

/** Calls `onOn` once Bluetooth is on (checks every 1.5 s). Returns a stop function. */
export function whenBluetoothOn(onOn: () => void): () => void {
  let stopped = false;
  const tick = async () => {
    if (stopped) return;
    if ((await bluetoothState()) === 'on') {
      stopped = true;
      onOn();
    } else setTimeout(tick, 1500);
  };
  setTimeout(tick, 1500);
  return () => {
    stopped = true;
  };
}

async function bluetoothOn(): Promise<void> {
  const st = await bluetoothState();
  if (st === 'denied') throw new Error('permission: Bluetooth is not allowed for this app');
  if (st === 'off' && !(await askBluetoothOn())) throw new Error('Bluetooth is off');
  await init();
  if (isNative && !(await BleClient.isEnabled())) {
    if (isAndroid) await BleClient.requestEnable();
    else throw new Error('Bluetooth is off');
  }
}

/**
 * Look for Bluetooth devices nearby (our own list – not the phone's, which
 * shows every headphone and "Unknown" thing around). Devices without a name
 * are skipped; ones that look like printers come first.
 * Calls `onChange` with the growing list; returns a function that stops looking.
 */
export async function scanForPrinters(onChange: (list: FoundDevice[]) => void, ms = 20_000): Promise<() => Promise<void>> {
  await bluetoothOn();
  const found = new Map<string, FoundDevice>();
  const knownServices = KNOWN.map((k) => k[0]);
  let stopped = false;
  const stop = async () => {
    if (stopped) return;
    stopped = true;
    clearTimeout(timer);
    await BleClient.stopLEScan().catch(() => {});
  };
  const timer = setTimeout(() => void stop(), ms);
  await BleClient.requestLEScan({ allowDuplicates: false }, (r) => {
    const name = (r.localName || r.device.name || '').trim();
    if (!name) return;
    const printer = PRINTER_NAME.test(name) || !!r.uuids?.some((u) => knownServices.includes(u.toLowerCase()));
    const old = found.get(r.device.deviceId);
    found.set(r.device.deviceId, { deviceId: r.device.deviceId, name, rssi: r.rssi ?? old?.rssi, printer });
    onChange(
      [...found.values()].sort((a, b) => Number(b.printer) - Number(a.printer) || (b.rssi ?? -999) - (a.rssi ?? -999)),
    );
  });
  return stop;
}

interface Link {
  deviceId: string;
  service: string;
  characteristic: string;
  withResponse: boolean;
  mtu: number;
}

let link: Link | null = null;

async function connect(deviceId: string): Promise<Link> {
  if (link?.deviceId === deviceId) return link;
  await bluetoothOn(); // off: Android asks to switch it on; iPhone says so plainly
  if (link) await BleClient.disconnect(link.deviceId).catch(() => {});
  link = null;
  // After the app restarts, iPhone and Chrome first need to "find" the remembered printer again.
  await BleClient.getDevices([deviceId]).catch(() => []);
  await BleClient.connect(deviceId, () => {
    if (link?.deviceId === deviceId) link = null; // printer switched off / out of range
  }, { timeout: 12_000 });
  if (isAndroid) await BleClient.requestConnectionPriority(deviceId, ConnectionPriority.CONNECTION_PRIORITY_HIGH).catch(() => {});

  const services = await BleClient.getServices(deviceId);
  let found: Omit<Link, 'deviceId' | 'mtu'> | null = null;
  for (const [s, c] of KNOWN) {
    const svc = services.find((x) => x.uuid.toLowerCase() === s);
    const ch = svc?.characteristics.find((x) => x.uuid.toLowerCase() === c);
    if (svc && ch && (ch.properties.write || ch.properties.writeWithoutResponse)) {
      found = { service: svc.uuid, characteristic: ch.uuid, withResponse: !ch.properties.writeWithoutResponse };
      break;
    }
  }
  if (!found) {
    for (const svc of services) {
      if (GENERIC.some((g) => svc.uuid.toLowerCase().startsWith(g))) continue;
      const ch = svc.characteristics.find((x) => x.properties.write || x.properties.writeWithoutResponse);
      if (ch) {
        found = { service: svc.uuid, characteristic: ch.uuid, withResponse: !ch.properties.writeWithoutResponse };
        break;
      }
    }
  }
  if (!found) {
    await BleClient.disconnect(deviceId).catch(() => {});
    throw new Error('This Bluetooth device doesn\'t accept print data. Is it really the printer?');
  }
  let mtu = 23;
  try {
    mtu = await BleClient.getMtu(deviceId);
  } catch {
    /* web: unknown */
  }
  link = { deviceId, ...found, mtu };
  return link;
}

/** Send bytes. Reconnects once if the printer was switched off and on. */
export async function bleWrite(deviceId: string, data: Uint8Array, speed: 'normal' | 'slow'): Promise<void> {
  try {
    await send(await connect(deviceId), data, speed);
  } catch {
    link = null;
    await BleClient.disconnect(deviceId).catch(() => {});
    await send(await connect(deviceId), data, speed); // second try
  }
}

/**
 * Bytes per second we send. Cheap printers pass Bluetooth data to the printer
 * through a slow serial line inside (often 115200 baud ≈ 11 KB/s); sending
 * faster overflows their small memory and parts of the slip come out blank.
 * So we pace ourselves just below that. "Slow" is for printers that still miss bits.
 */
const RATE = { normal: 9000, slow: 4000 };

async function send(l: Link, data: Uint8Array, speed: 'normal' | 'slow') {
  // Pieces as big as the connection allows (max 180 bytes – bigger confuses some printers).
  const chunk = Math.max(20, Math.min(180, l.mtu - 3));
  const rate = RATE[speed];
  const start = performance.now();
  for (let i = 0; i < data.length; i += chunk) {
    const part = numbersToDataView(Array.from(data.subarray(i, i + chunk)));
    if (l.withResponse) await BleClient.write(l.deviceId, l.service, l.characteristic, part, { timeout: 8000 });
    else await BleClient.writeWithoutResponse(l.deviceId, l.service, l.characteristic, part, { timeout: 8000 });
    // Wait until we are back on schedule (sent bytes ÷ rate).
    const ahead = ((i + chunk) / rate) * 1000 - (performance.now() - start);
    if (ahead > 1) await sleep(ahead);
  }
}

export async function bleDisconnect(): Promise<void> {
  if (link) await BleClient.disconnect(link.deviceId).catch(() => {});
  link = null;
}
