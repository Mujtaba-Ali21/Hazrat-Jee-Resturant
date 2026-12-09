/**
 * The backup FILE (works without internet and without Firebase).
 *
 * "Save backup file" writes everything – menu, settings, all orders AND the
 * photos – into one .json file that the owner can keep on Google Drive,
 * WhatsApp to himself, or copy to a new phone. "Restore" reads it back.
 */
import { BRAND } from '../brand';
import type { BaseDoc, Collection, Item } from '../core/types';
import { ymd } from '../core/time';
import { shareTextFile } from '../platform/device';
import { photoBase64, restorePhoto } from './photos';
import { openStore } from './store';

const COLLECTIONS: Collection[] = ['settings', 'categories', 'counters', 'optionGroups', 'items', 'orders'];

interface BackupFile {
  app: string;
  version: 1;
  exportedAt: number;
  docs: Partial<Record<Collection, BaseDoc[]>>;
  /** photo id → JPEG as base64 */
  photos: Record<string, string>;
}

/** Build the backup and open the share sheet (phone) or download it (website). */
export async function saveBackupFile(shopName: string): Promise<void> {
  const db = await openStore();
  const docs: BackupFile['docs'] = {};
  for (const col of COLLECTIONS) {
    // Orders: every day ever (ordersBetween with the widest range). Others: everything.
    docs[col] = col === 'orders' ? await db.ordersBetween('0000-00-00', '9999-99-99') : await db.all(col);
  }
  const photos: Record<string, string> = {};
  for (const it of (docs.items ?? []) as Item[]) {
    if (it.photoId) {
      const b64 = await photoBase64(it.photoId);
      if (b64) photos[it.photoId] = b64;
    }
  }
  const file: BackupFile = { app: BRAND.backupApp, version: 1, exportedAt: Date.now(), docs, photos };
  const safeName = shopName.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase() || 'shop';
  await shareTextFile(`${safeName}-backup-${ymd(new Date())}.json`, JSON.stringify(file));
  await db.setMeta('lastBackupAt', Date.now());
}

/**
 * Read a backup file. Records in the file replace the same records on this
 * phone only if they are newer, so restoring an old file never loses new sales.
 * Returns how many orders were in the file.
 */
export async function restoreBackupFile(file: File): Promise<{ orders: number; items: number }> {
  let data: BackupFile;
  try {
    data = JSON.parse(await file.text());
  } catch {
    throw new Error('This is not a backup file.');
  }
  if (![BRAND.backupApp, 'sonu-salon-pos', 'hazrat-jee-pos'].includes(data?.app) || !data.docs) throw new Error('This is not a backup file from this app.');

  const db = await openStore();
  for (const col of COLLECTIONS) {
    const incoming = data.docs[col] ?? [];
    const keep: BaseDoc[] = [];
    for (const d of incoming) {
      const mine = await db.get(col, d.id);
      if (!mine || d.updatedAt > mine.updatedAt) keep.push(d);
    }
    // keepTime: keep the original change times so syncing still picks the newest copy.
    if (keep.length) await db.put(col, keep, { keepTime: true });
  }
  for (const [id, b64] of Object.entries(data.photos ?? {})) await restorePhoto(id, b64);
  return { orders: data.docs.orders?.length ?? 0, items: data.docs.items?.length ?? 0 };
}
