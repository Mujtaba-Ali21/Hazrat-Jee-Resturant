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
import { bleWrite } from './ble';
import { encodeCanvas, encodeSlip } from './encode';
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
  if (cfg.mode === 'image') return encodeCanvas(await drawSlip(slip, cfg.paper), cfg);
  return encodeSlip(slip, cfg);
}

/** Send raw printer bytes over the chosen connection. */
async function sendBytes(cfg: PrinterConfig, data: Uint8Array): Promise<void> {
  switch (cfg.kind) {
    case 'ble':
      if (!cfg.deviceId) throw new Error('Choose the Bluetooth printer first (Settings → Printer).');
      return bleWrite(cfg.deviceId, data, cfg.bleSpeed);
    case 'classic':
      if (!cfg.deviceId) throw new Error('Choose the Bluetooth printer first (Settings → Printer).');
      return PosPrinter.classicWrite({
        address: cfg.deviceId,
        data: bytesToBase64(data),
        chunkSize: cfg.bleSpeed === 'slow' ? 64 : 512,
        delayMs: cfg.bleSpeed === 'slow' ? 30 : 5,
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
    return systemPrint(slipsToHtml(slips, cfg.paper), 'Token slips');
  }

  try {
    for (let i = 0; i < slips.length; i++) {
      opts.onProgress?.({ index: i, count: slips.length, waiting: 0 });
      await sendBytes(cfg, await slipBytes(slips[i], cfg));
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
function friendly(e: unknown, cfg: PrinterConfig): string {
  const msg = String((e as Error)?.message ?? e);
  if (/not.*enabled|bluetooth.*off|disabled/i.test(msg)) return 'Bluetooth is off. Switch it on and try again.';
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
