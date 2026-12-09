/**
 * This device: its id, its name, and which block of token numbers it uses
 * (see core/numbers.ts for the why).
 *
 * Every device that uses the online backup writes one small record to the
 * "devices" list (shops/<code>/devices/<device id>), so the others can see
 * which number blocks are taken and the owner can see them in Settings → Backup.
 */
import { Capacitor } from '@capacitor/core';
import { newId } from '../core/ids';
import { BLOCK, DEFAULT_BLOCK, freeBase, type NumberBlock } from '../core/numbers';
import type { DeviceDoc } from '../core/types';
import { openStore } from './store';

/** A random id made the first time the app runs on this device. Never changes. */
export async function getDeviceId(): Promise<string> {
  const db = await openStore();
  let id = await db.getMeta<string>('deviceId');
  if (!id) {
    id = newId();
    await db.setMeta('deviceId', id);
  }
  return id;
}

/** "Website", "Android phone" or "iPhone" – until the owner renames it. */
function defaultName(): string {
  const p = Capacitor.getPlatform();
  return p === 'android' ? 'Android phone' : p === 'ios' ? 'iPhone' : 'Website';
}

export async function getNumberBlock(): Promise<NumberBlock> {
  return (await (await openStore()).getMeta<NumberBlock>('numberBlock')) ?? DEFAULT_BLOCK;
}

/** Change where this device's token numbers start (0 → 1, 500 → 501 …). */
export async function setNumberBase(base: number): Promise<void> {
  const clean = Math.max(0, Math.round(base / BLOCK) * BLOCK);
  const db = await openStore();
  const now = await getNumberBlock();
  if (now.base === clean) return;
  await db.setMeta<NumberBlock>('numberBlock', { base: clean, since: Date.now() });
  await registerDevice({ force: true });
}

/** All devices of this shop (from the online backup), this one first. */
export async function listDevices(): Promise<{ me: string; devices: DeviceDoc[] }> {
  const db = await openStore();
  const me = await getDeviceId();
  const all = (await db.all<DeviceDoc>('devices')).filter((d) => !d.deleted);
  all.sort((a, b) => (a.id === me ? -1 : b.id === me ? 1 : a.numberBase - b.numberBase));
  return { me, devices: all };
}

/**
 * Write (or refresh) this device's record. Only writes when something changed,
 * or once a day for "last seen" – so it costs almost nothing.
 */
export async function registerDevice(opts: { force?: boolean; name?: string } = {}): Promise<void> {
  const db = await openStore();
  const id = await getDeviceId();
  const block = await getNumberBlock();
  const old = await db.get<DeviceDoc>('devices', id);
  const name = opts.name?.trim() || old?.name || defaultName();
  const now = Date.now();
  const stale = !old || now - (old.lastSeen ?? 0) > 20 * 3600_000;
  if (!opts.force && !stale && old && old.name === name && old.numberBase === block.base) return;
  const doc: DeviceDoc = { id, updatedAt: now, name, numberBase: block.base, lastSeen: now };
  await db.put('devices', [doc]);
}

/**
 * Just linked to a shop with its code: take the next free block (501, 1001 …)
 * unless this device already has a block nobody else uses.
 */
export async function claimFreeBlock(): Promise<number> {
  const { me, devices } = await listDevices();
  const taken = devices.filter((d) => d.id !== me).map((d) => d.numberBase);
  const block = await getNumberBlock();
  const keep = block.base > 0 && !taken.includes(block.base);
  const base = keep ? block.base : freeBase(taken);
  if (base !== block.base) await (await openStore()).setMeta<NumberBlock>('numberBlock', { base, since: Date.now() });
  await registerDevice({ force: true });
  return base;
}

/**
 * For Vyranium's dashboard: this device's app version, licence and today's totals,
 * written into its device record (synced). At most every 15 minutes, or when the
 * licence changes, so it costs almost nothing.
 */
export async function heartbeat(info: Pick<DeviceDoc, 'appVersion' | 'lic' | 'today'>): Promise<void> {
  const db = await openStore();
  const id = await getDeviceId();
  const old = await db.get<DeviceDoc>('devices', id);
  if (!old) return; // registerDevice() makes the record when sync is switched on
  const now = Date.now();
  const licChanged = JSON.stringify(old.lic ?? null) !== JSON.stringify(info.lic ?? null);
  if (!licChanged && now - (old.lastSeen ?? 0) < 15 * 60_000) return;
  const doc: DeviceDoc = { ...old, ...info, lastSeen: now, updatedAt: now };
  await db.put('devices', [doc]);
}
