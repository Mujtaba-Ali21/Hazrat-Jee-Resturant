/**
 * Small helpers for things that work differently on the phone apps and on the website.
 */
import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { Share } from '@capacitor/share';

/** 'android' | 'ios' | 'web' */
export const platform = Capacitor.getPlatform() as 'android' | 'ios' | 'web';
export const isNative = Capacitor.isNativePlatform();
export const isAndroid = platform === 'android';
export const isIOS = platform === 'ios';

/* ───────────── Haptics (a small buzz on taps; does nothing on the web) ───────────── */

export function buzz(kind: 'tap' | 'ok' | 'warn' = 'tap'): void {
  if (!isNative) return;
  const p =
    kind === 'tap'
      ? Haptics.impact({ style: ImpactStyle.Light })
      : Haptics.notification({ type: kind === 'ok' ? NotificationType.Success : NotificationType.Warning });
  p.catch(() => {});
}

/* ───────────── Picking a file (backup restore, photos on the website) ───────────── */

/**
 * Open the file picker and return the chosen file (or null if cancelled).
 * `capture` opens the camera directly on phones' browsers.
 * This uses a normal <input type="file">, which also works inside the
 * Android and iPhone apps.
 */
export function pickFile(accept: string, capture?: 'environment' | 'user'): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    if (capture) input.setAttribute('capture', capture);
    input.style.display = 'none';
    let done = false;
    const finish = (f: File | null) => {
      if (done) return;
      done = true;
      input.remove();
      resolve(f);
    };
    input.addEventListener('change', () => finish(input.files?.[0] ?? null));
    input.addEventListener('cancel', () => finish(null));
    document.body.appendChild(input);
    input.click();
  });
}

/* ───────────── Saving / sending a file (backup file) ───────────── */

/**
 * Phone apps: opens the share sheet so the owner can save the file to
 * Google Drive / Files or send it on WhatsApp.
 * Website: downloads the file.
 */
export async function shareTextFile(fileName: string, text: string, mime = 'application/json'): Promise<void> {
  if (isNative) {
    const res = await Filesystem.writeFile({
      path: fileName,
      data: text,
      directory: Directory.Cache,
      encoding: Encoding.UTF8,
    });
    await Share.share({ title: fileName, files: [res.uri], dialogTitle: 'Save or send the backup' });
    return;
  }
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/* ───────────── Misc ───────────── */

export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Blob → base64 text (without the "data:…;base64," part). */
export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1] ?? '');
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

/** base64 text → Blob */
export function base64ToBlob(b64: string, type = 'image/jpeg'): Blob {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type });
}

/** Uint8Array → base64 (to hand printer bytes to the native code). */
export function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) bin += String.fromCharCode(...bytes.subarray(i, i + step));
  return btoa(bin);
}
