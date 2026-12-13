/**
 * Printing an order: sends each slip to the printer chosen in Settings.
 *
 *  Slip 1 ──► printer ──► (cut, or pause so it can be torn off) ──► Slip 2 ──► …
 *
 * Printers WITH a cutter cut each slip off by themselves.
 * Printers WITHOUT a cutter ("tear-off") get a short pause between slips, so
 * the cashier can tear each one off against the printer's teeth before the
 * next one comes out. The pause can be skipped with a tap.
 */
import type { Slip } from '../core/slips';
import type { PrinterConfig } from '../core/types';
import { bytesToBase64, isNative, platform, sleep } from '../platform/device';
import { askBluetoothOn, bleDisconnect, bleWrite, bluetoothState } from './ble';
import { encodeBits, encodeSlip } from './encode';
import { canvasBits } from './escpos';
import { PosPrinter } from './nativePlugin';
import { drawSlip } from './raster';
import { slipsToHtml } from './slipHtml';

export interface PrintProgress {
  /** Slip being printed (0-based) and how many in total. */
  index: number;
  count: number;
  /** Seconds left in the tear-off pause (0 = not waiting). */
  waiting: number;
}

export interface PrintOptions {
  onProgress?: (p: PrintProgress) => void;
  /** Call `skip.now()` from a button to end the tear-off pause early. */
  skip?: { now?: () => void };
}

/** What each printer type can do on this device. */
export function kindsAvailable(): PrinterConfig['kind'][] {
  const all: PrinterConfig['kind'][] = ['ble', 'classic', 'usb', 'tcp', 'system', 'preview'];
  return all.filter((k) => {
    if (k === 'classic' || k === 'usb') return platform === 'android';
    if (k === 'tcp') return isNative;
    if (k === 'ble') return isNative || 'bluetooth' in navigator;
    return true;
  });
}

/** The bytes for one slip, in text or picture mode. */
export async function slipBytes(slip: Slip, cfg: PrinterConfig): Promise<Uint8Array> {
  const s = withoutLogo(slip, cfg);
  if (cfg.mode === 'image') return encodeBits(await slipDots(s, cfg.paper), cfg);
  return encodeSlip(s, cfg, await logoCanvases(s, cfg.paper));
}

/**
 * A slip drawn and turned into printer dots ONCE: printing and the slip on the screen
 * (Done screen) share it, so a slow tablet doesn't draw every slip twice while printing.
 */
const dotsCache = new Map<string, Promise<SlipDots>>();
type SlipDots = ReturnType<typeof canvasBits> & { canvas: HTMLCanvasElement };
function slipDots(slip: Slip, paper: 58 | 80): Promise<SlipDots> {
  const key = paper + JSON.stringify(slip.lines);
  let hit = dotsCache.get(key);
  if (!hit) {
    hit = (async () => {
      const canvas = await drawSlip(slip, paper, await logoCanvases(slip, paper));
      return { ...canvasBits(canvas, 150), canvas };
    })();
    hit.catch(() => dotsCache.delete(key));
    dotsCache.set(key, hit);
    while (dotsCache.size > 16) dotsCache.delete(dotsCache.keys().next().value!);
  }
  return hit;
}

/** Draw the logo and load the fonts once at start, so the first order of the day prints as fast as the rest. */
export async function warmUpPrinting(paper: 58 | 80, logo?: string): Promise<void> {
  try {
    if (logo) await logoCanvas(logo, paper);
    await drawSlip({ lines: [{ t: 'text', text: 'Hazrat Jee 123', bold: true, size: 2 }] } as Slip, paper, {});
  } catch {
    /* only a head start */
  }
}

/**
 * The slip as a picture of the exact dots the printer makes (picture mode), for the screen.
 * Cached, because the same slips are shown again and again.
 */
const pictureCache = new Map<string, string>();
export async function slipPictureUrl(slip: Slip, paper: 58 | 80): Promise<string> {
  const key = paper + JSON.stringify(slip.lines);
  const hit = pictureCache.get(key);
  if (hit) return hit;
  const { bits, widthBytes, height, canvas: drawn } = await slipDots(slip, paper);
  // A copy: the drawn canvas stays as it is for printing.
  const canvas = document.createElement('canvas');
  canvas.width = drawn.width;
  canvas.height = drawn.height;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(canvas.width, height);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < canvas.width; x++) {
      const on = bits[y * widthBytes + (x >> 3)] & (0x80 >> (x & 7));
      const i = (y * canvas.width + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = on ? 24 : 255;
      img.data[i + 3] = on ? 255 : 0; // white = the paper shows through
    }
  ctx.clearRect(0, 0, canvas.width, height);
  ctx.putImageData(img, 0, 0);
  const url = canvas.toDataURL('image/png');
  if (pictureCache.size > 60) pictureCache.clear();
  pictureCache.set(key, url);
  return url;
}

/** "Print the logo" switched off for this printer (some cheap printers print pictures as rubbish). */
export function withoutLogo(slip: Slip, cfg: Pick<PrinterConfig, 'logo'>): Slip {
  if (cfg.logo !== false) return slip;
  return { ...slip, lines: slip.lines.filter((l) => l.t !== 'logo') };
}

/** How wide the logo prints: about half of 80 mm paper, three-fifths of 58 mm (less paper, still clear). Same as the on-screen preview. */
export function logoDots(paper: 58 | 80): number {
  return paper === 80 ? 312 : 240;
}

const logoCache = new Map<string, HTMLCanvasElement>();

/**
 * The logo as pure black-and-white dots, the width the printer needs (a multiple of 8).
 * Colour pictures are turned into black and white with dithering, so photos still look right.
 */
export async function logoCanvas(src: string, paper: 58 | 80): Promise<HTMLCanvasElement | null> {
  const key = `${paper}|${src}`;
  const hit = logoCache.get(key);
  if (hit) return hit;
  try {
    const img = new Image();
    img.src = src;
    await img.decode();
    const w = logoDots(paper);
    const h = Math.max(8, Math.ceil((img.naturalHeight * w) / img.naturalWidth / 8) * 8);
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, Math.round((img.naturalHeight * w) / img.naturalWidth));
    toBlackAndWhite(ctx, w, h);
    logoCache.set(key, c);
    return c;
  } catch {
    return null; // a broken picture never stops printing
  }
}

/** Floyd–Steinberg dithering to pure black / white (keeps flat logos crisp, photos recognisable). */
export function toBlackAndWhite(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  const g = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const a = d[i * 4 + 3] / 255;
    g[i] = (0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2]) * a + 255 * (1 - a);
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const v = g[i] < 128 ? 0 : 255;
      const err = g[i] - v;
      g[i] = v;
      if (x + 1 < w) g[i + 1] += (err * 7) / 16;
      if (y + 1 < h) {
        if (x > 0) g[i + w - 1] += (err * 3) / 16;
        g[i + w] += (err * 5) / 16;
        if (x + 1 < w) g[i + w + 1] += err / 16;
      }
    }
  }
  for (let i = 0; i < w * h; i++) {
    d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = g[i];
    d[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
}

async function logoCanvases(slip: Slip, paper: 58 | 80): Promise<Record<string, HTMLCanvasElement>> {
  const out: Record<string, HTMLCanvasElement> = {};
  for (const l of slip.lines) {
    if (l.t !== 'logo' || out[l.src]) continue;
    const c = await logoCanvas(l.src, paper);
    if (c) out[l.src] = c;
  }
  return out;
}

/** Send raw printer bytes over the chosen connection. */
async function sendBytes(cfg: PrinterConfig, data: Uint8Array): Promise<void> {
  switch (cfg.kind) {
    case 'ble':
      if (!cfg.deviceId) throw new Error('Choose the Bluetooth printer first (Settings → Printer).');
      return bleWrite(cfg.deviceId, data, cfg.bleSpeed);
    case 'classic':
      if (!cfg.deviceId) throw new Error('Choose the Bluetooth printer first (Settings → Printer).');
      // Bluetooth off: Android asks right here ("Turn on Bluetooth?") instead of failing.
      if (isNative && (await bluetoothState()) === 'off' && !(await askBluetoothOn())) throw new Error('Bluetooth is off');
      await bleDisconnect(); // a printer talks to one connection at a time
      return PosPrinter.classicWrite({
        address: cfg.deviceId,
        data: bytesToBase64(data),
        // Normal ≈ 50 KB/s (a picture bill in about 2 s – Bluetooth itself holds back when the
        // printer is busy); Slow ≈ 10 KB/s for printers that print half a slip or garbage.
        chunkSize: cfg.bleSpeed === 'slow' ? 256 : 1024,
        delayMs: cfg.bleSpeed === 'slow' ? 26 : 20,
      });
    case 'usb':
      if (!cfg.deviceId) throw new Error('Choose the USB printer first (Settings → Printer).');
      return PosPrinter.usbWrite({ id: cfg.deviceId, data: bytesToBase64(data) });
    case 'tcp':
      if (!cfg.host) throw new Error('Type the printer\'s IP address first (Settings → Printer).');
      return PosPrinter.tcpWrite({ host: cfg.host, port: cfg.port || 9100, data: bytesToBase64(data), timeoutMs: 6000 });
    default:
      throw new Error('No printer chosen.');
  }
}

/**
 * Print slips. Throws an Error with a message the cashier can understand.
 * ('preview' and 'none' don't print – the screen shows the slips instead.)
 */
export async function printSlips(slips: Slip[], cfg: PrinterConfig, opts: PrintOptions = {}): Promise<void> {
  if (!slips.length || cfg.kind === 'none' || cfg.kind === 'preview') return;

  if (cfg.kind === 'system') {
    opts.onProgress?.({ index: 0, count: slips.length, waiting: 0 });
    return systemPrint(slipsToHtml(slips.map((s) => withoutLogo(s, cfg)), cfg.paper), 'Token slips');
  }

  try {
    // The next slip is drawn while the one before is still going over Bluetooth / WiFi.
    let ready = slipBytes(slips[0], cfg);
    for (let i = 0; i < slips.length; i++) {
      opts.onProgress?.({ index: i, count: slips.length, waiting: 0 });
      const bytes = await ready;
      if (i + 1 < slips.length) {
        ready = slipBytes(slips[i + 1], cfg);
        ready.catch(() => {}); // a failure shows when it is awaited
      }
      await sendBytes(cfg, bytes);
      const last = i === slips.length - 1;
      if (!last && cfg.cut !== 'cutter' && cfg.tearPauseSec > 0) {
        // Wait for the slip to come out + the time to tear it off.
        const seconds = Math.ceil(printSeconds(slips[i], cfg) + cfg.tearPauseSec);
        await countdown(seconds, i, slips.length, opts);
      }
    }
  } catch (e) {
    throw new Error(friendly(e, cfg));
  }
}

/** Roughly how long a cheap printer takes to print a slip (≈ 50 mm per second, ≈ 4 mm per line). */
function printSeconds(slip: Slip, cfg: PrinterConfig): number {
  let lines = cfg.feedLines;
  for (const l of slip.lines) {
    if (l.t === 'gap') lines += l.n;
    else if (l.t === 'logo') lines += cfg.logo === false ? 0 : 8;
    else if (l.t === 'text') lines += l.size && l.size > 1 ? l.size : l.tall ? 2 : 1;
    else lines += 1;
  }
  return (lines * 4) / 50 * (cfg.mode === 'image' ? 1.6 : 1);
}

async function countdown(seconds: number, index: number, count: number, opts: PrintOptions) {
  let skipped = false;
  if (opts.skip) opts.skip.now = () => (skipped = true);
  for (let s = seconds; s > 0 && !skipped; s--) {
    opts.onProgress?.({ index, count, waiting: s });
    for (let t = 0; t < 10 && !skipped; t++) await sleep(100);
  }
  if (opts.skip) opts.skip.now = undefined;
}

/** The phone's / browser's own print screen. */
async function systemPrint(html: string, name: string): Promise<void> {
  if (isNative) return PosPrinter.printHtml({ html, name });
  // Website: print a hidden frame (only the slips, not the app).
  const frame = document.createElement('iframe');
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;';
  document.body.appendChild(frame);
  const doc = frame.contentDocument!;
  doc.open();
  doc.write(html);
  doc.close();
  await sleep(250);
  frame.contentWindow!.focus();
  frame.contentWindow!.print();
  setTimeout(() => frame.remove(), 60_000);
}

/** Turn technical errors into plain words. */
/** The message when Bluetooth is off (screens look for it to offer "Turn on Bluetooth"). */
export const BT_OFF = 'Bluetooth is off. Switch it on – the slips print by themselves then.';

function friendly(e: unknown, cfg: PrinterConfig): string {
  const msg = String((e as Error)?.message ?? e);
  if (/not.*enabled|bluetooth.*off|powered off|disabled/i.test(msg)) return BT_OFF;
  if (/permission/i.test(msg)) return 'The app is not allowed to use the printer. Allow it in the phone\'s settings and try again.';
  if (/timeout|timed out|ETIMEDOUT/i.test(msg)) {
    return cfg.kind === 'tcp'
      ? 'The WiFi printer did not answer. Is it on and on the same WiFi? Check its IP address.'
      : 'The printer did not answer. Is it switched on and close by?';
  }
  if (/not found|no device|unknown device|connect/i.test(msg)) return 'Could not connect to the printer. Is it switched on? (Try switching it off and on.)';
  if (/cancel/i.test(msg)) return 'Printing was cancelled.';
  return msg;
}
