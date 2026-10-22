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

/** Show the list of nearby Bluetooth devices and let the owner pick the printer. */
export async function chooseBlePrinter(): Promise<{ deviceId: string; name: string }> {
  await init();
  if (isNative && !(await BleClient.isEnabled())) {
    if (isAndroid) await BleClient.requestEnable();
    else throw new Error('Bluetooth is off. Switch it on in Control Centre.');
  }
  const d = await BleClient.requestDevice({ optionalServices: KNOWN.map((k) => k[0]) });
  return { deviceId: d.deviceId, name: d.name ?? 'Bluetooth printer' };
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
  await init();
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
      found = { service: svc.uuid, characteristic: ch.uuid, withResponse: ch.properties.write };
      break;
    }
  }
  if (!found) {
    for (const svc of services) {
      if (GENERIC.some((g) => svc.uuid.toLowerCase().startsWith(g))) continue;
      const ch = svc.characteristics.find((x) => x.properties.write || x.properties.writeWithoutResponse);
      if (ch) {
        found = { service: svc.uuid, characteristic: ch.uuid, withResponse: ch.properties.write };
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

async function send(l: Link, data: Uint8Array, speed: 'normal' | 'slow') {
  // Normal: as big as the connection allows (max 180 bytes – bigger confuses some printers).
  // Slow: tiny pieces with a pause, for printers that print garbage when rushed.
  const chunk = speed === 'slow' ? 20 : Math.max(20, Math.min(180, l.mtu - 3));
  const pause = speed === 'slow' ? 25 : l.withResponse ? 0 : 8;
  for (let i = 0; i < data.length; i += chunk) {
    const part = numbersToDataView(Array.from(data.subarray(i, i + chunk)));
    if (l.withResponse) await BleClient.write(l.deviceId, l.service, l.characteristic, part, { timeout: 8000 });
    else await BleClient.writeWithoutResponse(l.deviceId, l.service, l.characteristic, part, { timeout: 8000 });
    if (pause) await sleep(pause);
  }
}

export async function bleDisconnect(): Promise<void> {
  if (link) await BleClient.disconnect(link.deviceId).catch(() => {});
  link = null;
}
