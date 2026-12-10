/**
 * The app's own small native plugin, "PosPrinter".
 * Source code: plugins/pos-printer/  (Java for Android, Swift for iPhone).
 *
 * It does the printer jobs the standard plugins can't:
 *   • Bluetooth "classic" printers (most cheap 58 mm printers)  – Android only
 *   • USB printers through an OTG cable                         – Android only
 *   • WiFi / network printers (raw TCP, port 9100)              – Android + iPhone
 *   • The phone's own print screen (AirPrint / print services)  – Android + iPhone
 *
 * Printer data is passed as base64 text.
 */
import { registerPlugin } from '@capacitor/core';

export interface PairedDevice {
  name: string;
  address: string;
  /** true when Android thinks it's a printer (by its Bluetooth class) */
  printer: boolean;
}

export interface UsbPrinter {
  id: string;
  name: string;
  vendorId: number;
  productId: number;
}

export interface PosPrinterPlugin {
  /** Bluetooth devices already paired in Android's Bluetooth settings. */
  listPaired(): Promise<{ devices: PairedDevice[]; enabled: boolean }>;
  /** Send bytes to a paired printer (connects if needed, stays connected). */
  classicWrite(options: { address: string; data: string; chunkSize?: number; delayMs?: number }): Promise<void>;
  classicDisconnect(): Promise<void>;

  /** USB printers plugged in right now. */
  listUsb(): Promise<{ devices: UsbPrinter[] }>;
  /** Send bytes to a USB printer (asks for permission the first time). */
  usbWrite(options: { id: string; data: string }): Promise<void>;

  /** Send bytes to a network printer. */
  tcpWrite(options: { host: string; port: number; data: string; timeoutMs?: number }): Promise<void>;

  /** Open the phone's print screen with this web page. */
  printHtml(options: { html: string; name: string }): Promise<void>;
  /** Android: colour behind the status / navigation bars (#rrggbb). */
  setWindowColor(options: { color: string }): Promise<void>;
  /** Android: send the camera-hole sizes to the page again. */
  refreshInsets(): Promise<void>;
}

export const PosPrinter = registerPlugin<PosPrinterPlugin>('PosPrinter');
