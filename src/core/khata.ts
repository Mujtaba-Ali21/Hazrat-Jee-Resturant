/**
 * Udhar (khata): who owes the shop, and whom the shop owes.
 *
 *   Customer takes food on udhar   → +udhar on the customer's khata
 *   Customer pays some back        → +paid  (balance goes down)
 *   Supplier gives stock on udhar  → +udhar on the supplier's khata (the shop owes)
 *   Shop pays the supplier         → +paid
 *
 * Balance = all udhar − all paid. Nothing is ever edited: a mistake gets a new line.
 */
import type { LedgerEntry, Party } from './types';

export interface KhataRow {
  party: Party;
  /** What is still owed (positive). For a customer: they owe the shop. For a supplier: the shop owes them. */
  balance: number;
  udhar: number;
  paid: number;
  lastAt: number;
  /** Oldest udhar not yet covered by payments (for "owed for 12 days"). */
  oldestOpenAt: number | null;
}

export function balances(parties: Party[], ledger: LedgerEntry[]): KhataRow[] {
  const by = new Map<string, LedgerEntry[]>();
  for (const e of ledger) if (!e.deleted) by.set(e.partyId, [...(by.get(e.partyId) ?? []), e]);
  return parties
    .filter((p) => !p.deleted)
    .map((party) => {
      const rows = (by.get(party.id) ?? []).sort((a, b) => a.at - b.at);
      const udhar = rows.filter((e) => e.type === 'udhar').reduce((s, e) => s + e.amount, 0);
      const paid = rows.filter((e) => e.type === 'paid').reduce((s, e) => s + e.amount, 0);
      // First-in, first-out: payments clear the oldest udhar first.
      let left = paid;
      let oldestOpenAt: number | null = null;
      for (const e of rows) {
        if (e.type !== 'udhar') continue;
        if (left >= e.amount) left -= e.amount;
        else {
          oldestOpenAt = e.at;
          break;
        }
      }
      return { party, balance: udhar - paid, udhar, paid, lastAt: rows.length ? rows[rows.length - 1].at : 0, oldestOpenAt };
    })
    .sort((a, b) => b.balance - a.balance || b.lastAt - a.lastAt);
}

/** Totals for a period (Sales screen): udhar given, udhar received back (and how much of it in cash). */
export function udharInPeriod(ledger: LedgerEntry[], parties: Party[], from: string, to: string): { given: number; received: number; receivedCash: number; supplierUdhar: number; supplierPaid: number } {
  const kind = new Map(parties.map((p) => [p.id, p.kind]));
  const out = { given: 0, received: 0, receivedCash: 0, supplierUdhar: 0, supplierPaid: 0 };
  for (const e of ledger) {
    if (e.deleted || e.day < from || e.day > to) continue;
    const sup = kind.get(e.partyId) === 'supplier';
    if (e.type === 'udhar') sup ? (out.supplierUdhar += e.amount) : (out.given += e.amount);
    else if (sup) out.supplierPaid += e.amount;
    else if (e.adj) out.given -= e.amount; // a cancelled / changed order: less was given on udhar
    else {
      out.received += e.amount;
      if ((e.pay ?? 'cash') === 'cash') out.receivedCash += e.amount;
    }
  }
  return out;
}

/** A polite WhatsApp reminder for a customer's udhar. */
export function reminderText(shopName: string, row: KhataRow): string {
  return `Assalam o Alaikum ${row.party.name},\n${shopName} mein aap ka udhar Rs ${row.balance.toLocaleString('en-US')} hai. Jab mauqa mile ada kar dijiye. Shukriya!`;
}

/** "03001234567" → "923001234567" for wa.me links. */
export function waNumber(phone?: string): string {
  const d = (phone ?? '').replace(/\D/g, '');
  if (d.startsWith('92')) return d;
  if (d.startsWith('0')) return '92' + d.slice(1);
  return d;
}
