/**
 * Small helpers for writing a starting menu (used by src/brand/seed.ts and the tests).
 */
import type { Category, Counter, Item, RecipeLine } from './types';

export const T = 1; // "very old" timestamp, so any real edit (anywhere) wins over the sample data

/** One size: [name, Urdu name, price, recipe]. Leave the names empty when the price is the size. */
export type SizeDef = [string, string, number, RecipeLine[]?];

export function item(
  id: string, nameEn: string, nameUr: string, categoryId: string, counterId: string,
  sizes: SizeDef[], extra: Partial<Item> = {},
): Item {
  return {
    id, updatedAt: T, nameEn, nameUr, categoryId, counterId,
    sizes: sizes.map(([en, ur, price, recipe], i) => ({ id: `${id}-s${i + 1}`, nameEn: en, nameUr: ur, price, ...(recipe ? { recipe } : {}) })),
    optionGroupIds: [], defaultChoiceIds: [], fridge: false, available: true, sort: 0,
    ...extra,
  };
}

export const r = (stockId: string, qty: number): RecipeLine => ({ stockId, qty });

/** A blank start: one kitchen and one group so the owner can add items right away. */
export function blankMenu(): { counters: Counter[]; categories: Category[] } {
  return {
    counters: [{ id: 'ctr-main', updatedAt: T, name: 'Kitchen', code: 'A', sort: 1 }],
    categories: [{ id: 'cat-main', updatedAt: T, nameEn: 'Menu', nameUr: 'مینو', sort: 1 }],
  };
}
