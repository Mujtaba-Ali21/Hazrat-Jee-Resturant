/**
 * Hazrat Jee Restaurant's starting settings and sample menu, loaded on first
 * start ("Start with the Hazrat Jee menu"). Prices are examples – the owner
 * changes them in the Menu tab.
 *
 * Fixed ids (like "hj-zinger") are used on purpose: if two devices both start
 * from the sample menu and are later linked, the same items match up instead
 * of appearing twice.
 */
import type { Category, Counter, Item, OptionGroup, ShopSettings } from './types';

export const T = 1; // "very old" timestamp, so any real edit (anywhere) wins over the sample data

/** Shown on the first-start screen. */
export const SAMPLE_TITLE = 'Start with the Hazrat Jee menu';
export const SAMPLE_HINT = 'Pizzas, burgers, rolls, BBQ, naan and drinks with sample prices. Change anything later.';

export function seedShop(): ShopSettings {
  return {
    id: 'shop',
    updatedAt: T,
    nameEn: 'Hazrat Jee Restaurant',
    nameUr: 'حضرت جی',
    themeId: 'green',
    dayStartHour: 4,
    billSlip: true, // the customer keeps a bill
    fridgeSlips: false, // drinks are listed on the bill, not sent to the kitchen
    slipMode: 'order', // one kitchen slip per order; the token is the order number
    tables: 12,
    billHeader: '',
    billFooter: 'Shukriya! Phir zaroor aaiye.',
    showUrdu: true,
    payMethods: ['cash', 'jazzcash', 'easypaisa', 'card'],
    pin: null,
  };
}

export function seedCounters(): Counter[] {
  return [
    { id: 'hj-kitchen', updatedAt: T, name: 'Kitchen', code: '', sort: 1 },
    { id: 'hj-bbq', updatedAt: T, name: 'BBQ & Tandoor', code: '', sort: 2 },
    { id: 'hj-fridge', updatedAt: T, name: 'Fridge', code: '', sort: 3 },
  ];
}

export function seedCategories(): Category[] {
  return [
    { id: 'hj-cat-pizza', updatedAt: T, nameEn: 'Pizza', nameUr: 'پیزا', sort: 1 },
    { id: 'hj-cat-burger', updatedAt: T, nameEn: 'Burgers', nameUr: 'برگر', sort: 2 },
    { id: 'hj-cat-rolls', updatedAt: T, nameEn: 'Rolls', nameUr: 'رول', sort: 3 },
    { id: 'hj-cat-bbq', updatedAt: T, nameEn: 'BBQ', nameUr: 'باربی کیو', sort: 4 },
    { id: 'hj-cat-naan', updatedAt: T, nameEn: 'Naan', nameUr: 'نان', sort: 5 },
    { id: 'hj-cat-drinks', updatedAt: T, nameEn: 'Drinks', nameUr: 'ڈرنکس', sort: 6 },
  ];
}

export function seedOptionGroups(): OptionGroup[] {
  return [
    {
      id: 'hj-opt-spice', updatedAt: T, nameEn: 'Spice', nameUr: 'مرچ', kind: 'one', sort: 1,
      choices: [
        { id: 'hj-ch-normal', nameEn: 'Normal', nameUr: 'نارمل', price: 0 },
        { id: 'hj-ch-less', nameEn: 'Less spicy', nameUr: 'کم مرچ', price: 0 },
        { id: 'hj-ch-extra', nameEn: 'Extra spicy', nameUr: 'تیز مرچ', price: 0 },
      ],
    },
    {
      id: 'hj-opt-extras', updatedAt: T, nameEn: 'Extras', nameUr: 'ایکسٹرا', kind: 'many', sort: 2,
      choices: [
        { id: 'hj-ch-cheese', nameEn: 'Extra cheese', nameUr: 'ایکسٹرا چیز', price: 100 },
        { id: 'hj-ch-jalapeno', nameEn: 'Jalapeno', nameUr: 'ہالاپینو', price: 60 },
      ],
    },
    {
      id: 'hj-opt-leave', updatedAt: T, nameEn: 'Leave out', nameUr: 'کے بغیر', kind: 'many', sort: 3,
      choices: [
        { id: 'hj-ch-nomayo', nameEn: 'No mayo', nameUr: 'مایو کے بغیر', price: 0 },
        { id: 'hj-ch-nosalad', nameEn: 'No salad', nameUr: 'سلاد کے بغیر', price: 0 },
        { id: 'hj-ch-noonion', nameEn: 'No onion', nameUr: 'پیاز کے بغیر', price: 0 },
      ],
    },
  ];
}

export function seedItems(): Item[] {
  const pizza = (id: string, en: string, ur: string, art: string, s: number, m: number, l: number, sort: number) =>
    item(id, en, ur, 'hj-cat-pizza', 'hj-kitchen', [['Small', 'اسمال', s], ['Medium', 'میڈیم', m], ['Large', 'لارج', l]],
      { optionGroupIds: ['hj-opt-extras'], art, sort });
  return [
    pizza('hj-pizza-tikka', 'Tikka Pizza', 'ٹکہ پیزا', 'pizzaTikka', 650, 1150, 1650, 1),
    pizza('hj-pizza-fajita', 'Fajita Pizza', 'فجیتا پیزا', 'pizzaFajita', 700, 1250, 1750, 2),
    pizza('hj-pizza-malai', 'Malai Boti Pizza', 'ملائی بوٹی پیزا', 'pizzaMalai', 750, 1300, 1850, 3),
    pizza('hj-pizza-special', 'Hazrat Jee Special', 'حضرت جی اسپیشل', 'pizzaSpecial', 850, 1450, 1990, 4),
    item('hj-zinger', 'Zinger Burger', 'زنگر برگر', 'hj-cat-burger', 'hj-kitchen', [['', '', 550]],
      { optionGroupIds: ['hj-opt-spice', 'hj-opt-extras', 'hj-opt-leave'], defaultChoiceIds: ['hj-ch-normal'], art: 'zingerBurger', sort: 5 }),
    item('hj-shami', 'Shami Burger', 'شامی برگر', 'hj-cat-burger', 'hj-kitchen', [['', '', 280]],
      { optionGroupIds: ['hj-opt-leave'], art: 'shamiBurger', sort: 6 }),
    item('hj-paratha-roll', 'Chicken Paratha Roll', 'چکن پراٹھا رول', 'hj-cat-rolls', 'hj-kitchen', [['', '', 350]],
      { optionGroupIds: ['hj-opt-spice', 'hj-opt-leave'], defaultChoiceIds: ['hj-ch-normal'], art: 'parathaRoll', sort: 7 }),
    item('hj-seekh-roll', 'Seekh Kabab Roll', 'سیخ کباب رول', 'hj-cat-rolls', 'hj-bbq', [['', '', 380]],
      { optionGroupIds: ['hj-opt-spice', 'hj-opt-leave'], defaultChoiceIds: ['hj-ch-normal'], art: 'seekhRoll', sort: 8 }),
    item('hj-malai-roll', 'Malai Boti Roll', 'ملائی بوٹی رول', 'hj-cat-rolls', 'hj-bbq', [['', '', 420]],
      { optionGroupIds: ['hj-opt-leave'], art: 'malaiRoll', sort: 9 }),
    item('hj-zinger-roll', 'Zinger Roll', 'زنگر رول', 'hj-cat-rolls', 'hj-kitchen', [['', '', 450]],
      { optionGroupIds: ['hj-opt-spice', 'hj-opt-leave'], defaultChoiceIds: ['hj-ch-normal'], art: 'zingerRollHJ', sort: 10 }),
    item('hj-seekh', 'Seekh Kabab', 'سیخ کباب', 'hj-cat-bbq', 'hj-bbq', [['4 pieces', '4 عدد', 650], ['8 pieces', '8 عدد', 1250]],
      { optionGroupIds: ['hj-opt-spice'], defaultChoiceIds: ['hj-ch-normal'], art: 'seekh', sort: 11 }),
    item('hj-tikka', 'Chicken Tikka', 'چکن تکہ', 'hj-cat-bbq', 'hj-bbq', [['Leg', 'لیگ', 450], ['Chest', 'چیسٹ', 500]],
      { optionGroupIds: ['hj-opt-spice'], defaultChoiceIds: ['hj-ch-normal'], art: 'tikka', sort: 12 }),
    item('hj-malai-boti', 'Malai Boti', 'ملائی بوٹی', 'hj-cat-bbq', 'hj-bbq', [['Half', 'ہاف', 450], ['Full', 'فل', 850]],
      { art: 'malaiBoti', sort: 13 }),
    item('hj-naan', 'Naan', 'نان', 'hj-cat-naan', 'hj-bbq', [['Plain', 'سادہ', 40], ['Roghni', 'روغنی', 70], ['Garlic', 'گارلک', 100]],
      { art: 'naan', sort: 14 }),
    item('hj-drink', 'Cold Drink', 'کولڈ ڈرنک', 'hj-cat-drinks', 'hj-fridge', [['Regular', 'ریگولر', 120], ['500 ml', '500 ملی لیٹر', 160], ['1.5 litre', 'ڈیڑھ لیٹر', 300]],
      { fridge: true, art: 'coldDrinkHJ', sort: 15 }),
  ];
}

/** Helper to keep the item list short below. */
export function item(
  id: string, nameEn: string, nameUr: string, categoryId: string, counterId: string,
  sizes: [string, string, number][], extra: Partial<Item> = {},
): Item {
  return {
    id, updatedAt: T, nameEn, nameUr, categoryId, counterId,
    sizes: sizes.map(([en, ur, price], i) => ({ id: `${id}-s${i + 1}`, nameEn: en, nameUr: ur, price })),
    optionGroupIds: [], defaultChoiceIds: [], fridge: false, available: true, sort: 0,
    ...extra,
  };
}

/** A blank start: one counter and one group so the owner can add items right away. */
export function blankMenu(): { counters: Counter[]; categories: Category[] } {
  return {
    counters: [{ id: 'ctr-main', updatedAt: T, name: 'Kitchen', code: 'A', sort: 1 }],
    categories: [{ id: 'cat-main', updatedAt: T, nameEn: 'Food', nameUr: 'کھانا', sort: 1 }],
  };
}
