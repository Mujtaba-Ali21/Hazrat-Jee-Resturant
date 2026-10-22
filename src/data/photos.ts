/**
 * Item photos – they stay on this phone and are NEVER uploaded.
 *
 *   Android / iPhone → JPEG files in the app's private folder:  photos/<id>.jpg
 *   Website          → the browser's IndexedDB ("photos" table)
 *
 * Every photo is cropped to 4:3 and shrunk to 640×480 (about 40–70 KB),
 * so even 200 menu photos take only ~10 MB.
 *
 * The backup file includes the photos, so moving to a new phone keeps them.
 * The online backup (Firebase) does not – the website shows the built-in
 * drawing or the first letter of the name instead.
 */
import { Camera, MediaTypeSelection } from '@capacitor/camera';
import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { newId } from '../core/ids';
import { base64ToBlob, blobToBase64, isNative, pickFile } from '../platform/device';

const DIR = 'photos';
const W = 640;
const H = 480;

/* ───────────────────────── Taking / picking a photo ───────────────────────── */

/**
 * Let the owner take a picture or choose one from the gallery.
 * Returns the shrunk photo, or null if he cancelled.
 */
export async function pickPhoto(source: 'camera' | 'gallery'): Promise<Blob | null> {
  let original: Blob | null = null;
  try {
    if (isNative) {
      const webPath =
        source === 'camera'
          ? (await Camera.takePhoto({ quality: 85, targetWidth: 1280, targetHeight: 1280, correctOrientation: true, saveToGallery: false })).webPath
          : (await Camera.chooseFromGallery({ mediaType: MediaTypeSelection.Photo, allowMultipleSelection: false, quality: 85, targetWidth: 1280, targetHeight: 1280, correctOrientation: true })).results[0]?.webPath;
      if (!webPath) return null;
      original = await (await fetch(webPath)).blob();
    } else {
      // Website: a normal file picker (on phones "capture" opens the camera).
      original = await pickFile('image/*', source === 'camera' ? 'environment' : undefined);
    }
  } catch (e) {
    // Closing the camera / gallery without choosing is not an error.
    if (/cancel/i.test(String((e as Error)?.message ?? e))) return null;
    throw e;
  }
  if (!original) return null;
  return shrink(original);
}

/** Crop to 4:3 from the centre and resize to 640×480 JPEG. */
export async function shrink(blob: Blob): Promise<Blob> {
  const img = await loadImage(blob);
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  const scale = Math.max(W / img.width, H / img.height);
  const sw = W / scale;
  const sh = H / scale;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, W, H);
  ctx.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, 0, 0, W, H);
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not read the photo'))), 'image/jpeg', 0.82),
  );
}

function loadImage(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('This file is not a photo the app can read'));
    };
    img.src = url;
  });
}

/* ───────────────────────── Saving and showing ───────────────────────── */

const urlCache = new Map<string, string>();

/** Save a photo and return its id (store the id on the item). */
export async function savePhoto(blob: Blob, id = newId()): Promise<string> {
  if (isNative) {
    await Filesystem.writeFile({
      path: `${DIR}/${id}.jpg`,
      data: await blobToBase64(blob),
      directory: Directory.Data,
      recursive: true,
    });
  } else {
    const { webDb } = await import('./webStore');
    await webDb.photos.put({ id, blob });
  }
  urlCache.delete(id);
  return id;
}

/** A URL to show the photo in an <img>, or null if this device doesn't have it. */
export async function photoUrl(id: string): Promise<string | null> {
  const cached = urlCache.get(id);
  if (cached) return cached;
  let url: string | null = null;
  try {
    if (isNative) {
      const { uri } = await Filesystem.getUri({ path: `${DIR}/${id}.jpg`, directory: Directory.Data });
      await Filesystem.stat({ path: `${DIR}/${id}.jpg`, directory: Directory.Data }); // throws if missing
      url = Capacitor.convertFileSrc(uri);
    } else {
      const { webDb } = await import('./webStore');
      const row = await webDb.photos.get(id);
      if (row) url = URL.createObjectURL(row.blob);
    }
  } catch {
    url = null;
  }
  if (url) urlCache.set(id, url);
  return url;
}

export async function deletePhoto(id: string): Promise<void> {
  urlCache.delete(id);
  try {
    if (isNative) await Filesystem.deleteFile({ path: `${DIR}/${id}.jpg`, directory: Directory.Data });
    else {
      const { webDb } = await import('./webStore');
      await webDb.photos.delete(id);
    }
  } catch {
    /* already gone */
  }
}

/* ───────────────────────── For the backup file ───────────────────────── */

export async function photoBase64(id: string): Promise<string | null> {
  try {
    if (isNative) {
      const r = await Filesystem.readFile({ path: `${DIR}/${id}.jpg`, directory: Directory.Data });
      return typeof r.data === 'string' ? r.data : await blobToBase64(r.data);
    }
    const { webDb } = await import('./webStore');
    const row = await webDb.photos.get(id);
    return row ? await blobToBase64(row.blob) : null;
  } catch {
    return null;
  }
}

export async function restorePhoto(id: string, b64: string): Promise<void> {
  await savePhoto(base64ToBlob(b64), id);
}
