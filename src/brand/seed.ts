/**
 * Hazrat Jee's starting menu – from the printed menu cards (Family Deals, Platters,
 * Regular Deals, the shop's board: Fast Food, Karahi & Fry, BBQ, Daal, Pizza,
 * Special Platters) – plus a stock list with sample recipes.
 * Loaded on first start ("Start with the Hazrat Jee menu").
 *
 *  • Menu prices are the cards' prices. Where the cards don't give a price
 *    (cold drinks, egg burger, maghaz, daal gurda, the day menu) the item is
 *    there but switched off with price 0 – set the price in Menu and switch it on.
 *  • Deals and platters list what's inside ("desc"): it shows on the screen and
 *    prints on the kitchen slip. Their stock use comes from the parts' recipes
 *    ("half plate" is counted as 2 seekh, "plate" as 4 – only for the cost).
 *  • Stock prices and recipe amounts are SAMPLES: the first real purchase
 *    replaces a stock price; recipes can be changed in Menu → item.
 *  • Day menu (biryani, pulao, nashta): shift 'day'; cold drinks, raita and salad are on
 *    both menus (shift 'both'). Everything else is the evening's full menu. Settings → Day menu.
 *
 * Fixed ids (like "hj-zinger") on purpose: two devices that both start from the
 * sample menu and are linked later match up instead of showing everything twice.
 */
import { T, item, r, type SizeDef } from '../core/menuKit';
import type { Category, Counter, DealPart, Item, OptionGroup, RecipeLine, ShopSettings, StockItem } from '../core/types';

export { T, item, blankMenu } from '../core/menuKit';

export const SAMPLE_TITLE = 'Start with the Hazrat Jee menu';
export const SAMPLE_HINT = 'Deals, platters, BBQ, karahi, daal, burgers, pizza and rolls from the menu cards, plus a stock list with sample recipes. Change anything later.';

export function seedShop(): ShopSettings {
  return {
    id: 'shop',
    updatedAt: T,
    nameEn: 'Hazrat Jee Foods',
    nameUr: 'حضرت جی',
    themeId: 'hazratjee',
    dayStartHour: 5,
    billSlip: true, // the customer keeps a bill
    fridgeSlips: false, // drinks are on the bill, not sent to the kitchen
    slipMode: 'order', // one kitchen slip per order; the token is the order number
    tables: 15,
    staff: [],
    billHeader: '',
    billFooter: 'Taste that makes you come again!\nShukriya! Phir zaroor aaiye.',
    showUrdu: true,
    payMethods: ['cash', 'jazzcash', 'easypaisa', 'card'],
    pin: null,
    deliveryFee: 0,
    lang: 'both',
    shifts: { on: false, auto: true, dayFrom: 8, dayTo: 16, lock: false, dayName: 'Day shift', dayNameUr: 'دن کی شفٹ' },
    slipLogo: 'brand',
    udhar: true,
  };
}

export function seedCounters(): Counter[] {
  return [
    { id: 'hj-k-kitchen', updatedAt: T, name: 'Kitchen', code: '', sort: 1 },
    { id: 'hj-k-bbq', updatedAt: T, name: 'BBQ & Rolls', code: '', sort: 2 },
    { id: 'hj-k-fast', updatedAt: T, name: 'Fast Food & Pizza', code: '', sort: 3 },
    { id: 'hj-k-day', updatedAt: T, name: 'Biryani & Nashta', code: '', sort: 4 },
  ];
}

export function seedCategories(): Category[] {
  const c = (id: string, en: string, ur: string, sort: number): Category => ({ id, updatedAt: T, nameEn: en, nameUr: ur, sort });
  return [
    c('hj-c-deals', 'Deals', 'ڈیلز', 1),
    c('hj-c-family', 'Family Deals', 'فیملی ڈیلز', 2),
    c('hj-c-platter', 'Platters', 'پلیٹر', 3),
    c('hj-c-bbq', 'BBQ', 'باربی کیو', 4),
    c('hj-c-roll', 'Rolls', 'رول', 5),
    c('hj-c-karahi', 'Karahi & Fry', 'کڑاہی، فرائی', 6),
    c('hj-c-daal', 'Daal', 'دالیں', 7),
    c('hj-c-fast', 'Fast Food', 'فاسٹ فوڈ', 8),
    c('hj-c-pizza', 'Pizza', 'پیزا', 9),
    c('hj-c-more', 'Pasta & More', 'پاستا اور مزید', 10),
    c('hj-c-roti', 'Roti & Extras', 'روٹی اور ایکسٹرا', 11),
    c('hj-c-drinks', 'Cold Drinks', 'کولڈ ڈرنک', 12),
    c('hj-c-rice', 'Biryani & Pulao', 'بریانی اور پلاؤ', 13),
    c('hj-c-nashta', 'Nashta', 'ناشتہ', 14),
  ];
}

export function seedOptionGroups(): OptionGroup[] {
  return [
    {
      id: 'hj-o-spice', updatedAt: T, nameEn: 'Spice', nameUr: 'مرچ', kind: 'one', sort: 1,
      choices: [
        { id: 'hj-ch-normal', nameEn: 'Normal', nameUr: 'نارمل', price: 0 },
        { id: 'hj-ch-less', nameEn: 'Less spicy', nameUr: 'کم مرچ', price: 0 },
        { id: 'hj-ch-extra', nameEn: 'Extra spicy', nameUr: 'تیز مرچ', price: 0 },
      ],
    },
    {
      id: 'hj-o-leave', updatedAt: T, nameEn: 'Leave out', nameUr: 'کے بغیر', kind: 'many', sort: 2,
      choices: [
        { id: 'hj-ch-nomayo', nameEn: 'No mayo', nameUr: 'مایو کے بغیر', price: 0 },
        { id: 'hj-ch-nosalad', nameEn: 'No salad', nameUr: 'سلاد کے بغیر', price: 0 },
        { id: 'hj-ch-noonion', nameEn: 'No onion', nameUr: 'پیاز کے بغیر', price: 0 },
      ],
    },
  ];
}

/* ───────────────────────────── Stock list (sample prices per unit) ───────────────────────────── */

export function seedStock(): StockItem[] {
  let sort = 0;
  const s = (id: string, en: string, ur: string, unit: StockItem['unit'], group: string, costHint: number, par: number, count: StockItem['count'] = 'weekly', batch?: StockItem['batch']): StockItem =>
    ({ id, updatedAt: T, nameEn: en, nameUr: ur, unit, group, costHint, par, count, sort: ++sort, ...(batch ? { batch } : {}) });
  return [
    s('st-chicken', 'Chicken (with bone)', 'چکن', 'kg', 'Meat', 650, 10, 'daily'),
    s('st-boneless', 'Chicken boneless', 'بون لیس چکن', 'kg', 'Meat', 950, 5, 'daily'),
    s('st-beef', 'Beef boneless', 'بیف بون لیس', 'kg', 'Meat', 1400, 3, 'daily'),
    s('st-qeema-c', 'Chicken qeema', 'چکن قیمہ', 'kg', 'Meat', 800, 3, 'daily'),
    s('st-qeema-b', 'Beef qeema', 'بیف قیمہ', 'kg', 'Meat', 1300, 3, 'daily'),
    s('st-kaleji', 'Kaleji', 'کلیجی', 'kg', 'Meat', 600, 1, 'daily'),
    s('st-bun', 'Burger bun', 'برگر بن', 'pcs', 'Bakery', 25, 30),
    s('st-bread', 'Bread slice', 'ڈبل روٹی سلائس', 'pcs', 'Bakery', 8, 30),
    s('st-rollpar', 'Roll paratha', 'رول پراٹھا', 'pcs', 'Bakery', 22, 40),
    s('st-base-s', 'Pizza base small', 'پیزا بیس چھوٹا', 'pcs', 'Bakery', 60, 10),
    s('st-base-m', 'Pizza base medium', 'پیزا بیس درمیانہ', 'pcs', 'Bakery', 110, 10),
    s('st-base-l', 'Pizza base large', 'پیزا بیس بڑا', 'pcs', 'Bakery', 160, 6),
    s('st-cheese', 'Mozzarella cheese', 'موزریلا چیز', 'kg', 'Dairy', 1800, 3, 'daily'),
    s('st-yogurt', 'Yogurt (dahi)', 'دہی', 'kg', 'Dairy', 260, 5, 'daily'),
    s('st-milk', 'Milk', 'دودھ', 'L', 'Dairy', 220, 5, 'daily'),
    s('st-egg', 'Eggs', 'انڈے', 'pcs', 'Dairy', 30, 30),
    s('st-fries', 'Frozen fries', 'فروزن فرائز', 'kg', 'Frozen', 450, 5),
    s('st-rice', 'Rice', 'چاول', 'kg', 'Dry goods', 380, 10),
    s('st-atta', 'Atta', 'آٹا', 'kg', 'Dry goods', 130, 20),
    s('st-mash', 'Daal mash', 'دال ماش', 'kg', 'Dry goods', 450, 2),
    s('st-chanad', 'Daal chana', 'دال چنا', 'kg', 'Dry goods', 300, 2),
    s('st-moong', 'Daal moong', 'دال مونگ', 'kg', 'Dry goods', 350, 2),
    s('st-chana-dry', 'White chana (dry)', 'سفید چنے', 'kg', 'Dry goods', 400, 2),
    s('st-pasta', 'Pasta', 'پاستا', 'kg', 'Dry goods', 500, 2),
    s('st-suji', 'Suji', 'سوجی', 'kg', 'Dry goods', 160, 2),
    s('st-sugar', 'Sugar', 'چینی', 'kg', 'Dry goods', 160, 5),
    s('st-tea', 'Tea leaves', 'پتی', 'kg', 'Dry goods', 1600, 1),
    s('st-oil', 'Cooking oil', 'تیل', 'L', 'Oil & spices', 550, 15),
    s('st-ghee', 'Ghee', 'گھی', 'kg', 'Oil & spices', 600, 5),
    s('st-masala', 'Masala (spice mix)', 'مصالحہ', 'kg', 'Oil & spices', 1200, 2),
    s('st-coat', 'Coating flour', 'کوٹنگ آٹا', 'kg', 'Oil & spices', 300, 3),
    s('st-mayo', 'Mayo', 'مایونیز', 'kg', 'Sauces', 600, 3),
    s('st-sauce', 'Sauces (pizza / BBQ / dip)', 'ساس', 'kg', 'Sauces', 400, 3),
    s('st-veg', 'Salad & vegetables', 'سلاد اور سبزی', 'kg', 'Vegetables', 150, 5, 'daily'),
    s('st-tomato', 'Tomato', 'ٹماٹر', 'kg', 'Vegetables', 200, 5, 'daily'),
    s('st-onion', 'Onion', 'پیاز', 'kg', 'Vegetables', 120, 5),
    s('st-d300', 'Cold drink 300ml', 'کولڈ ڈرنک 300', 'pcs', 'Drinks', 70, 48),
    s('st-d1l', 'Cold drink 1 litre', 'کولڈ ڈرنک 1 لیٹر', 'pcs', 'Drinks', 140, 12),
    s('st-d15', 'Cold drink 1.5 litre', 'کولڈ ڈرنک 1.5 لیٹر', 'pcs', 'Drinks', 190, 12),
    s('st-djumbo', 'Cold drink jumbo', 'کولڈ ڈرنک جمبو', 'pcs', 'Drinks', 260, 6),
    s('st-water', 'Water 500ml', 'پانی', 'pcs', 'Drinks', 40, 24),
    s('st-box', 'Burger / sandwich box', 'باکس', 'pcs', 'Packaging', 12, 50),
    s('st-pbox-s', 'Pizza box small', 'پیزا باکس چھوٹا', 'pcs', 'Packaging', 25, 20),
    s('st-pbox-m', 'Pizza box medium', 'پیزا باکس درمیانہ', 'pcs', 'Packaging', 35, 20),
    s('st-pbox-l', 'Pizza box large', 'پیزا باکس بڑا', 'pcs', 'Packaging', 45, 15),
    s('st-foil', 'Foil container', 'فوائل ڈبہ', 'pcs', 'Packaging', 20, 50),
    s('st-bag', 'Paper bag / wrap', 'تھیلا / ریپر', 'pcs', 'Packaging', 5, 100),
    // Cooked here in big pots (Stock → Cooked). One pot = this many plates.
    s('st-biryani', 'Biryani (plates ready)', 'تیار بریانی (پلیٹ)', 'pcs', 'Made here', 0, 0, 'daily', { yield: 30, recipe: [r('st-rice', 4), r('st-chicken', 4), r('st-oil', 0.8), r('st-masala', 0.25), r('st-yogurt', 0.8), r('st-onion', 1.5), r('st-tomato', 1)] }),
    s('st-pulao', 'Pulao (plates ready)', 'تیار پلاؤ (پلیٹ)', 'pcs', 'Made here', 0, 0, 'daily', { yield: 30, recipe: [r('st-rice', 4), r('st-chicken', 3.5), r('st-oil', 0.7), r('st-masala', 0.15), r('st-onion', 1.5), r('st-chana-dry', 0.5)] }),
    s('st-chai', 'Chai (cups ready)', 'تیار چائے (کپ)', 'pcs', 'Made here', 0, 0, 'daily', { yield: 20, recipe: [r('st-milk', 2.5), r('st-tea', 0.1), r('st-sugar', 0.4)] }),
    s('st-chana', 'Chana (plates ready)', 'تیار چنے (پلیٹ)', 'pcs', 'Made here', 0, 0, 'daily', { yield: 25, recipe: [r('st-chana-dry', 2), r('st-oil', 0.3), r('st-tomato', 0.5), r('st-masala', 0.05)] }),
    s('st-halwa', 'Halwa (plates ready)', 'تیار حلوہ (پلیٹ)', 'pcs', 'Made here', 0, 0, 'daily', { yield: 25, recipe: [r('st-suji', 1.5), r('st-sugar', 1.5), r('st-ghee', 0.6)] }),
  ];
}

/* ───────────────────────────── Menu ───────────────────────────── */

const P = (itemId: string, qty = 1, size = 1): DealPart => ({ itemId, sizeId: `${itemId}-s${size}`, qty });
const KIT = 'hj-k-kitchen';
const BBQ = 'hj-k-bbq';
const FAST = 'hj-k-fast';
const DAY = 'hj-k-day';
const roll = (meat: RecipeLine[]) => [r('st-rollpar', 1), r('st-sauce', 0.02), r('st-veg', 0.02), r('st-bag', 1), ...meat];
const burger = (meat: RecipeLine[]) => [r('st-bun', 1), r('st-mayo', 0.02), r('st-veg', 0.02), r('st-box', 1), ...meat];
const zinger = (kg: number) => [r('st-boneless', kg), r('st-coat', kg / 4), r('st-oil', 0.03)];
const pizza = (topping: RecipeLine[], s: number) => [r(['st-base-s', 'st-base-m', 'st-base-l'][s], 1), r('st-cheese', [0.08, 0.15, 0.25][s]), r('st-sauce', [0.03, 0.05, 0.08][s]), r('st-veg', [0.03, 0.06, 0.1][s]), r(['st-pbox-s', 'st-pbox-m', 'st-pbox-l'][s], 1), ...topping.map((t) => r(t.stockId, t.qty * [1, 2, 3.2][s]))];
const pizzaSizes = (prices: [number, number, number], topping: RecipeLine[]): SizeDef[] => [
  ['Small', 'چھوٹا', prices[0], pizza(topping, 0)],
  ['Medium', 'درمیانہ', prices[1], pizza(topping, 1)],
  ['Large', 'بڑا', prices[2], pizza(topping, 2)],
];
const karahi = (meat: RecipeLine[], kg: number, white = false): RecipeLine[] => [
  ...meat.map((m) => r(m.stockId, m.qty * kg)), r('st-oil', 0.16 * kg), r('st-masala', 0.04 * kg), r('st-foil', 1),
  ...(white ? [r('st-yogurt', 0.3 * kg)] : [r('st-tomato', 0.5 * kg)]),
];
const daal = (stockId: string): RecipeLine[] => [r(stockId, 0.08), r('st-oil', 0.03), r('st-onion', 0.02), r('st-masala', 0.005)];
const drink = (stockId: string): RecipeLine[] => [r(stockId, 1)];
const spicy = { optionGroupIds: ['hj-o-spice'], defaultChoiceIds: ['hj-ch-normal'] };
const fast = { optionGroupIds: ['hj-o-spice', 'hj-o-leave'], defaultChoiceIds: ['hj-ch-normal'] };

export function seedItems(): Item[] {
  let sort = 0;
  const it = (...a: Parameters<typeof item>) => item(a[0], a[1], a[2], a[3], a[4], a[5], { ...a[6], sort: ++sort });
  const deal = (id: string, n: number, price: number, desc: string, parts: DealPart[], art: string, counter = BBQ) =>
    it(id, `Deal ${n}`, `ڈیل ${n}`, 'hj-c-deals', counter, [['', '', price]], { desc, parts, art });
  const fam = (id: string, n: number, price: number, desc: string, parts: DealPart[], art: string) =>
    it(id, `Family Deal ${n}`, `فیملی ڈیل ${n}`, 'hj-c-family', BBQ, [['', '', price]], { desc, parts, art });
  const plat = (id: string, en: string, ur: string, price: number, desc: string, parts: DealPart[]) =>
    it(id, en, ur, 'hj-c-platter', BBQ, [['', '', price]], { desc, parts, art: 'platter' });

  return [
    /* ── Regular deals (menu card) ── */
    deal('hj-d1', 1, 550, '1 Tikka Seena, 3 Chapati, 1 Paratha, 1 Cold Drink 300ml, Raita Salad', [P('hj-tikka-seena'), P('hj-chapati', 3), P('hj-paratha'), P('hj-d300'), P('hj-raita')], 'tikka'),
    deal('hj-d2', 2, 450, 'Zinger Burger, Fries, Coleslaw, 1 Cold Drink 300ml', [P('hj-zinger'), P('hj-fries'), P('hj-d300')], 'zingerBurger', FAST),
    deal('hj-d3', 3, 350, 'Small Pizza, Dip Sauce, Cold Drink 300ml', [P('hj-p-fajita', 1, 1), P('hj-d300')], 'pizzaFajita', FAST),
    deal('hj-d4', 4, 1100, 'Medium Pizza, Club Sandwich, 2 Dip Sauce, 2 Cold Drink 300ml', [P('hj-p-fajita', 1, 2), P('hj-club'), P('hj-d300', 2)], 'pizzaTikka', FAST),
    deal('hj-d5', 5, 1000, 'Medium Pizza, 2 Chicken Malai Roll, 2 Cold Drink 300ml', [P('hj-p-fajita', 1, 2), P('hj-r-malai', 2), P('hj-d300', 2)], 'pizzaMalai', FAST),
    deal('hj-d6', 6, 800, 'Chicken Burger, Club Sandwich, 2 Cold Drink 300ml, 2 Dip Sauce', [P('hj-chburger'), P('hj-club'), P('hj-d300', 2)], 'shamiBurger', FAST),
    deal('hj-d7', 7, 550, '2 Egg Burger, 2 Shami Roll, 2 Cold Drink 300ml', [P('hj-egg', 2), P('hj-r-shami', 2), P('hj-d300', 2)], 'shamiBurger', FAST),
    deal('hj-d8', 8, 900, 'Tikka Ran, Half Chicken Qeema, 5 Chapati, 3 Paratha, 1 Liter Cold', [P('hj-tikka-ran'), P('hj-qeema-c'), P('hj-chapati', 5), P('hj-paratha', 3), P('hj-d1l')], 'tikka'),
    deal('hj-d9', 9, 1550, 'Half Chicken Karahi, Half Plate Malai Boti, 8 Chapati, 4 Paratha, 1 Liter Cold', [P('hj-karahi'), P('hj-malaiboti', 2), P('hj-chapati', 8), P('hj-paratha', 4), P('hj-d1l')], 'karahi', KIT),
    deal('hj-d10', 10, 1200, 'Tikka Ran, Half Plate Reshmi Kebab, Dal Mash White, 8 Chapati, 3 Paratha, 1 Liter Cold', [P('hj-tikka-ran'), P('hj-reshmi', 2), P('hj-mash'), P('hj-chapati', 8), P('hj-paratha', 3), P('hj-d1l')], 'seekh'),
    deal('hj-d11', 11, 1000, 'Tikka Ran, Chicken Boti, Beef Kebab, Raita Salad, 6 Chapati, 3 Paratha, 1 Liter Cold', [P('hj-tikka-ran'), P('hj-chboti'), P('hj-seekh'), P('hj-raita'), P('hj-chapati', 6), P('hj-paratha', 3), P('hj-d1l')], 'tikka'),
    deal('hj-d12', 12, 1700, 'Half White Karahi, Kebab Fry, 10 Chapati, 4 Paratha, 1 Liter Cold', [P('hj-whitekarahi'), P('hj-seekh', 2), P('hj-chapati', 10), P('hj-paratha', 4), P('hj-d1l')], 'karahi', KIT),
    deal('hj-d13', 13, 1200, 'Malai Boti Medium Pizza, Malai Boti Sandwich, 2 Dip Sauce BBQ, 2 Cold Drink 300ml', [P('hj-p-malaiboti', 1, 2), P('hj-club'), P('hj-d300', 2)], 'pizzaMalai', FAST),
    deal('hj-d14', 14, 1150, '2 Zinger Roll Regular, 1 Medium Pizza, 2 Dip Sauce, 2 Cold Drink 300ml', [P('hj-r-chicken', 2), P('hj-p-fajita', 1, 2), P('hj-d300', 2)], 'zingerRoll', FAST),
    deal('hj-d15', 15, 1550, 'Qtr Broast, BBQ Club Sandwich, 2 Chicken Roll, Small Pizza, 1 Liter Cold', [P('hj-broast'), P('hj-club'), P('hj-r-chicken', 2), P('hj-p-fajita', 1, 1), P('hj-d1l')], 'broast', FAST),
    deal('hj-d16', 16, 1300, '2 Small Pizza, 2 Zinger Burger Regular, 1 Liter Cold, 2 Dip Sauce', [P('hj-p-fajita', 2, 1), P('hj-zinger', 2), P('hj-d1l')], 'pizzaSpecial', FAST),
    deal('hj-d17', 17, 800, '3 Tikka Ran', [P('hj-tikka-ran', 3)], 'tikka'),

    /* ── Family deals ── */
    fam('hj-f1', 1, 2300, '1 Large Pizza Fajita, 2 Zinger Burger Large, 2 Club Sandwich, 4 Special BBQ Sauce, 1.5 Ltr Cold Drink', [P('hj-p-fajita', 1, 3), P('hj-zinger', 2, 2), P('hj-club', 2), P('hj-d15')], 'pizzaFajita'),
    fam('hj-f2', 2, 2450, 'Seena Tikka, Ran Tikka, Chicken Boti Half Plate, Malai Boti Half Plate, Reshmi Kebab Half Plate, Gola Kebab Half Plate, 12 Chapati, 6 Paratha, BBQ Sauce, 1.5 Liter', [P('hj-tikka-seena'), P('hj-tikka-ran'), P('hj-chboti', 2), P('hj-malaiboti', 2), P('hj-reshmi', 2), P('hj-seekh', 2), P('hj-chapati', 12), P('hj-paratha', 6), P('hj-d15')], 'malaiBoti'),
    fam('hj-f3', 3, 2000, 'Tikka Seena Malai, Tikka Ran Regular, Malai Boti Fry, Daal Chana Fry, 2 Chicken Kebab, 15 Chapati, 1.5 Liter Cold', [P('hj-malaitikka'), P('hj-tikka-ran'), P('hj-malaiboti', 2), P('hj-daalchana'), P('hj-reshmi', 2), P('hj-chapati', 15), P('hj-d15')], 'tikka'),
    fam('hj-f4', 4, 4000, '1 Kg Regular Karahi, 2 Tikka Seena, 1 Plate Reshmi Kebab, 1 Plate Gola Kebab, 1 Large Pizza Malai Boti, 20 Chapati, 5 Paratha, Jumbo Cold', [P('hj-karahi', 1, 2), P('hj-tikka-seena', 2), P('hj-reshmi', 4), P('hj-seekh', 4), P('hj-p-malaiboti', 1, 3), P('hj-chapati', 20), P('hj-paratha', 5), P('hj-djumbo')], 'karahi'),

    /* ── Platters (new card) ── */
    plat('hj-pl1', 'Single Person Platter', 'سنگل پلیٹر', 550, 'Ran Tikka, Rice, Raita Salad, Egg, 300ml Cold Drink', [P('hj-tikka-ran'), P('hj-raita'), P('hj-d300')]),
    plat('hj-pl2', '2 Person Platter', '2 افراد پلیٹر', 1200, 'Tikka Ran, Chicken Boti, Malai Boti, Seekh Kebab, Raita Salad, Egg & Rice, 1 Liter Cold, BBQ Veg', [P('hj-tikka-ran'), P('hj-chboti'), P('hj-malaiboti'), P('hj-seekh'), P('hj-raita'), P('hj-d1l')]),
    plat('hj-pl4', '4 Person Platter', '4 افراد پلیٹر', 2000, 'Tikka Seena, Tikka Ran, Chicken Boti, Malai Boti, Seekh Kebab, Raita Salad, BBQ Veg & Sauce, Egg & Rice, 1.5 Liter Cold', [P('hj-tikka-seena'), P('hj-tikka-ran'), P('hj-chboti', 2), P('hj-malaiboti', 2), P('hj-seekh', 2), P('hj-raita', 2), P('hj-d15')]),
    plat('hj-pl6', '6 Person Platter', '6 افراد پلیٹر', 3500, 'Full Chicken, Chicken Boti, Malai Boti, Seekh Kebab, Egg & Rice, Raita Salad, BBQ Veg & Sauce, Jumbo Cold', [P('hj-tikka-seena', 2), P('hj-tikka-ran', 2), P('hj-chboti', 3), P('hj-malaiboti', 3), P('hj-seekh', 3), P('hj-raita', 2), P('hj-djumbo')]),
    // Special platters (the board in the shop)
    plat('hj-sp1', 'Special Platter No. 1', 'اسپیشل پلیٹر 1', 1300, 'Rice 1/2 Kg, Tikka, Malai Boti, Chicken Boti, Kebab, Raita Salad, Liter Cold Drink', [P('hj-tikka-ran'), P('hj-malaiboti'), P('hj-chboti'), P('hj-seekh'), P('hj-raita'), P('hj-d1l')]),
    plat('hj-sp2', 'Special Platter No. 2', 'اسپیشل پلیٹر 2', 2000, 'Rice 1 Kg, 2 Tikka, Chicken Boti, Malai Boti, Kebab, Raita Salad, Jumbo Cold Drink', [P('hj-tikka-ran', 2), P('hj-chboti'), P('hj-malaiboti'), P('hj-seekh'), P('hj-raita'), P('hj-djumbo')]),
    plat('hj-sp3', 'Special Platter No. 3', 'اسپیشل پلیٹر 3', 3500, 'Rice 1½ Kg, Full Chicken, 2 Chicken Boti, 2 Malai Boti, 2 Kebab, Raita Salad, Jumbo Cold Drink', [P('hj-tikka-seena', 2), P('hj-tikka-ran', 2), P('hj-chboti', 2), P('hj-malaiboti', 2), P('hj-seekh', 2), P('hj-raita'), P('hj-djumbo')]),

    /* ── BBQ (board) ── */
    it('hj-malaitikka', 'Malai Tikka', 'ملائی تکہ', 'hj-c-bbq', BBQ, [['', '', 420, [r('st-chicken', 0.32), r('st-yogurt', 0.04), r('st-masala', 0.01)]]], { ...spicy, art: 'tikka' }),
    it('hj-tikka-seena', 'Seena Tikka', 'سینہ تکہ', 'hj-c-bbq', BBQ, [['', '', 400, [r('st-chicken', 0.32), r('st-yogurt', 0.02), r('st-masala', 0.015)]]], { ...spicy, art: 'tikka' }),
    it('hj-tikka-ran', 'Ran Tikka', 'ران تکہ', 'hj-c-bbq', BBQ, [['', '', 350, [r('st-chicken', 0.28), r('st-masala', 0.015)]]], { ...spicy, art: 'tikka' }),
    it('hj-malaiboti', 'Malai Boti', 'ملائی بوٹی', 'hj-c-bbq', BBQ, [['', '', 170, [r('st-boneless', 0.09), r('st-yogurt', 0.01)]]], { art: 'malaiBoti' }),
    it('hj-chboti', 'Chicken Boti', 'چکن بوٹی', 'hj-c-bbq', BBQ, [['', '', 150, [r('st-boneless', 0.09), r('st-masala', 0.005)]]], { ...spicy, art: 'malaiBoti' }),
    it('hj-beefboti', 'Beef Boti', 'بیف بوٹی', 'hj-c-bbq', BBQ, [['', '', 180, [r('st-beef', 0.09), r('st-masala', 0.005)]]], { ...spicy, art: 'malaiBoti' }),
    it('hj-seekh', 'Seekh Kabab', 'سیخ کباب', 'hj-c-bbq', BBQ, [['', '', 150, [r('st-qeema-b', 0.08), r('st-masala', 0.005)]]], { ...spicy, art: 'seekh' }),
    it('hj-reshmi', 'Reshmi Kabab', 'ریشمی کباب', 'hj-c-bbq', BBQ, [['', '', 200, [r('st-qeema-c', 0.09), r('st-mayo', 0.01)]]], { art: 'seekh' }),

    /* ── Rolls (board) ── */
    it('hj-r-chicken', 'Chicken Roll', 'چکن رول', 'hj-c-roll', BBQ, [['', '', 170, roll([r('st-boneless', 0.07)])]], { ...fast, art: 'parathaRoll' }),
    it('hj-r-malai', 'Malai Roll', 'ملائی رول', 'hj-c-roll', BBQ, [['', '', 220, roll([r('st-boneless', 0.08), r('st-mayo', 0.02)])]], { ...fast, art: 'malaiRoll' }),
    it('hj-r-beef', 'Beef Roll', 'بیف رول', 'hj-c-roll', BBQ, [['', '', 180, roll([r('st-beef', 0.07)])]], { ...fast, art: 'seekhRoll' }),
    it('hj-r-seekh', 'Seekh Kabab Roll', 'سیخ کباب رول', 'hj-c-roll', BBQ, [['', '', 150, roll([r('st-qeema-b', 0.06)])]], { ...fast, art: 'kababRoll' }),
    it('hj-r-shami', 'Shami Kabab Roll', 'شامی کباب رول', 'hj-c-roll', BBQ, [['', '', 80, roll([r('st-qeema-b', 0.03), r('st-chanad', 0.01)])]], { ...fast, art: 'kababRoll' }),

    /* ── Karahi & fry (board) ── */
    it('hj-karahi', 'Regular Karahi', 'ریگولر کڑاہی', 'hj-c-karahi', KIT, [['Half', 'ہاف', 900, karahi([r('st-chicken', 1)], 0.5)], ['1 Kg', 'کلو', 1800, karahi([r('st-chicken', 1)], 1)]], { ...spicy, art: 'karahi' }),
    it('hj-whitekarahi', 'White Karahi', 'وائٹ کڑاہی', 'hj-c-karahi', KIT, [['Half', 'ہاف', 1000, karahi([r('st-chicken', 1)], 0.5, true)], ['1 Kg', 'کلو', 2000, karahi([r('st-chicken', 1)], 1, true)]], { ...spicy, art: 'karahi' }),
    it('hj-qeema-c', 'Chicken Qeema Plate', 'چکن قیمہ پلیٹ', 'hj-c-karahi', KIT, [['', '', 350, [r('st-qeema-c', 0.2), r('st-oil', 0.04), r('st-tomato', 0.08), r('st-onion', 0.05), r('st-foil', 1)]]], { ...spicy, art: 'qeema' }),
    it('hj-qeema-b', 'Beef Qeema Plate', 'بیف قیمہ پلیٹ', 'hj-c-karahi', KIT, [['', '', 400, [r('st-qeema-b', 0.2), r('st-oil', 0.04), r('st-tomato', 0.08), r('st-onion', 0.05), r('st-foil', 1)]]], { ...spicy, art: 'qeema' }),
    it('hj-kaleji', 'Kaleji Plate', 'کلیجی پلیٹ', 'hj-c-karahi', KIT, [['', '', 300, [r('st-kaleji', 0.2), r('st-oil', 0.04), r('st-tomato', 0.05), r('st-foil', 1)]]], { ...spicy, art: 'qeema' }),
    it('hj-maghaz', 'Maghaz', 'مغز', 'hj-c-karahi', KIT, [['', '', 0]], { ...spicy, available: false, art: 'qeema' }),

    /* ── Daal (board) ── */
    it('hj-mash', 'Daal Mash', 'دال ماش', 'hj-c-daal', KIT, [['', '', 200, daal('st-mash')]], { art: 'daal' }),
    it('hj-daalchana', 'Daal Chana', 'دال چنا', 'hj-c-daal', KIT, [['', '', 200, daal('st-chanad')]], { art: 'daal' }),
    it('hj-moong', 'Daal Moong', 'دال مونگ', 'hj-c-daal', KIT, [['', '', 200, daal('st-moong')]], { art: 'daal' }),
    it('hj-gurda', 'Daal Gurda', 'دال گردہ', 'hj-c-daal', KIT, [['', '', 0]], { available: false, art: 'daal' }),

    /* ── Fast food (board + what Mujtaba recalled) ── */
    it('hj-zinger', 'Zinger Burger', 'زنگر برگر', 'hj-c-fast', FAST, [['Regular', 'ریگولر', 350, burger(zinger(0.12))], ['Large', 'لارج', 400, burger(zinger(0.16))]], { ...fast, art: 'zingerBurger' }),
    it('hj-chburger', 'Chicken Burger', 'چکن برگر', 'hj-c-fast', FAST, [['', '', 250, burger([r('st-qeema-c', 0.08), r('st-oil', 0.01)])]], { ...fast, art: 'shamiBurger' }),
    it('hj-beefburger', 'Beef Burger', 'بیف برگر', 'hj-c-fast', FAST, [['', '', 250, burger([r('st-qeema-b', 0.08), r('st-oil', 0.01)])]], { ...fast, art: 'shamiBurger' }),
    it('hj-egg', 'Egg Burger (Anda)', 'انڈا برگر', 'hj-c-fast', FAST, [['Half', 'ہاف', 0, burger([r('st-egg', 1), r('st-oil', 0.01)])], ['Full', 'فل', 0, burger([r('st-egg', 2), r('st-oil', 0.01)])]], { ...fast, available: false, art: 'shamiBurger' }),
    it('hj-broast', 'Broast (Quarter)', 'بروسٹ', 'hj-c-fast', FAST, [['', '', 450, [r('st-chicken', 0.35), r('st-coat', 0.04), r('st-oil', 0.06), r('st-fries', 0.1), r('st-bun', 1), r('st-bag', 1)]]], { ...spicy, art: 'broast' }),
    it('hj-club', 'Club Sandwich', 'کلب سینڈوچ', 'hj-c-fast', FAST, [['', '', 350, [r('st-bread', 3), r('st-boneless', 0.08), r('st-egg', 1), r('st-mayo', 0.03), r('st-veg', 0.03), r('st-fries', 0.08), r('st-box', 1)]]], { ...fast, art: 'sandwich' }),
    it('hj-zsandwich', 'Zinger Sandwich', 'زنگر سینڈوچ', 'hj-c-fast', FAST, [['', '', 400, [r('st-bread', 3), ...zinger(0.12), r('st-mayo', 0.03), r('st-veg', 0.03), r('st-box', 1)]]], { ...fast, art: 'sandwich' }),
    it('hj-fries', 'Fries', 'فرائز', 'hj-c-fast', FAST, [['Small', 'چھوٹا', 50, [r('st-fries', 0.1), r('st-oil', 0.02), r('st-bag', 1)]], ['Regular', 'ریگولر', 100, [r('st-fries', 0.2), r('st-oil', 0.03), r('st-bag', 1)]]], { art: 'fries' }),

    /* ── Pizza (board) ── */
    it('hj-p-fajita', 'Fajita Pizza', 'فجیتا پیزا', 'hj-c-pizza', FAST, pizzaSizes([250, 500, 700], [r('st-boneless', 0.05)]), { art: 'pizzaFajita' }),
    it('hj-p-tikka', 'Tikka Pizza', 'تکہ پیزا', 'hj-c-pizza', FAST, pizzaSizes([250, 500, 700], [r('st-boneless', 0.05)]), { art: 'pizzaTikka' }),
    it('hj-p-tandoori', 'Tandoori Pizza', 'تندوری پیزا', 'hj-c-pizza', FAST, pizzaSizes([250, 500, 700], [r('st-boneless', 0.05)]), { art: 'pizzaTikka' }),
    it('hj-p-supreme', 'Supreme Pizza', 'سپریم پیزا', 'hj-c-pizza', FAST, pizzaSizes([300, 550, 750], [r('st-boneless', 0.06), r('st-veg', 0.02)]), { art: 'pizzaSpecial' }),
    it('hj-p-malaiboti', 'Malai Boti Pizza', 'ملائی بوٹی پیزا', 'hj-c-pizza', FAST, pizzaSizes([300, 550, 750], [r('st-boneless', 0.06), r('st-mayo', 0.01)]), { art: 'pizzaMalai' }),
    it('hj-p-malaitikka', 'Malai Tikka Pizza', 'ملائی تکہ پیزا', 'hj-c-pizza', FAST, pizzaSizes([300, 550, 750], [r('st-boneless', 0.06), r('st-mayo', 0.01)]), { art: 'pizzaMalai' }),
    // Premium (M / L)
    it('hj-p-kebabcrust', 'Kebab Crust Pizza', 'کباب کرسٹ پیزا', 'hj-c-pizza', FAST, [['Medium', 'درمیانہ', 800, [...pizza([r('st-boneless', 0.05)], 1), r('st-qeema-b', 0.12)]], ['Large', 'بڑا', 1200, [...pizza([r('st-boneless', 0.05)], 2), r('st-qeema-b', 0.18)]]], { art: 'pizzaSpecial' }),
    it('hj-p-cheesecrust', 'Cheese Crust Pizza', 'چیز کرسٹ پیزا', 'hj-c-pizza', FAST, [['Medium', 'درمیانہ', 800, [...pizza([r('st-boneless', 0.05)], 1), r('st-cheese', 0.08)]], ['Large', 'بڑا', 1200, [...pizza([r('st-boneless', 0.05)], 2), r('st-cheese', 0.12)]]], { art: 'pizzaSpecial' }),
    it('hj-p-lava', 'Lava Pizza', 'لاوا پیزا', 'hj-c-pizza', FAST, [['Medium', 'درمیانہ', 800, [...pizza([r('st-boneless', 0.05)], 1), r('st-cheese', 0.08)]]], { art: 'pizzaSpecial' }),

    /* ── Pasta & more (board) ── */
    it('hj-pasta-red', 'Pasta Red Sauce', 'پاستا ریڈ ساس', 'hj-c-more', FAST, [['', '', 300, [r('st-pasta', 0.15), r('st-sauce', 0.05), r('st-boneless', 0.05), r('st-box', 1)]]], { art: 'pasta' }),
    it('hj-pasta-white', 'Pasta White Sauce', 'پاستا وائٹ ساس', 'hj-c-more', FAST, [['', '', 350, [r('st-pasta', 0.15), r('st-cheese', 0.04), r('st-mayo', 0.03), r('st-milk', 0.1), r('st-boneless', 0.05), r('st-box', 1)]]], { art: 'pasta' }),
    it('hj-pizzafries', 'Pizza Fries', 'پیزا فرائز', 'hj-c-more', FAST, [['', '', 300, [r('st-fries', 0.2), r('st-cheese', 0.06), r('st-boneless', 0.04), r('st-sauce', 0.03), r('st-box', 1)]]], { art: 'pizzaFries' }),
    it('hj-shawarma', 'Shawarma', 'شوارما', 'hj-c-more', FAST, [['', '', 120, roll([r('st-boneless', 0.05), r('st-mayo', 0.02)])]], { ...fast, art: 'zingerRoll' }),

    /* ── Roti & extras (board) ── */
    it('hj-chapati', 'Chapati', 'چپاتی', 'hj-c-roti', KIT, [['', '', 20, [r('st-atta', 0.06)]]], { art: 'naan' }),
    it('hj-paratha', 'Paratha', 'پراٹھا', 'hj-c-roti', KIT, [['', '', 40, [r('st-atta', 0.08), r('st-ghee', 0.02)]]], { art: 'naan' }),
    it('hj-raita', 'Raita', 'رائتہ', 'hj-c-roti', KIT, [['', '', 50, [r('st-yogurt', 0.15), r('st-veg', 0.02)]]], { shift: 'both', art: 'raita' }),
    it('hj-salad', 'Salad', 'سلاد', 'hj-c-roti', KIT, [['', '', 50, [r('st-veg', 0.15)]]], { shift: 'both', }),

    /* ── Cold drinks (sizes from the deals – no prices on the cards yet) ── */
    it('hj-d300', 'Cold Drink 300ml', 'کولڈ ڈرنک 300', 'hj-c-drinks', FAST, [['', '', 0, drink('st-d300')]], { shift: 'both', fridge: true, available: false, art: 'coldDrink' }),
    it('hj-d1l', 'Cold Drink 1 Liter', 'کولڈ ڈرنک 1 لیٹر', 'hj-c-drinks', FAST, [['', '', 0, drink('st-d1l')]], { shift: 'both', fridge: true, available: false, art: 'coldDrink' }),
    it('hj-d15', 'Cold Drink 1.5 Liter', 'کولڈ ڈرنک 1.5 لیٹر', 'hj-c-drinks', FAST, [['', '', 0, drink('st-d15')]], { shift: 'both', fridge: true, available: false, art: 'coldDrink' }),
    it('hj-djumbo', 'Cold Drink Jumbo', 'کولڈ ڈرنک جمبو', 'hj-c-drinks', FAST, [['', '', 0, drink('st-djumbo')]], { shift: 'both', fridge: true, available: false, art: 'coldDrink' }),
    it('hj-water', 'Water 500ml', 'پانی', 'hj-c-drinks', FAST, [['', '', 0, drink('st-water')]], { shift: 'both', fridge: true, available: false }),

    /* ── Day menu: biryani & pulao (set the prices, then switch on) ── */
    it('hj-biryani', 'Chicken Biryani', 'چکن بریانی', 'hj-c-rice', DAY, [['Half', 'ہاف', 0, [r('st-biryani', 0.6), r('st-foil', 1)]], ['Full', 'فل', 0, [r('st-biryani', 1), r('st-foil', 1)]]], { shift: 'day', available: false, art: 'biryani' }),
    it('hj-pulao', 'Chicken Pulao', 'چکن پلاؤ', 'hj-c-rice', DAY, [['Half', 'ہاف', 0, [r('st-pulao', 0.6), r('st-foil', 1)]], ['Full', 'فل', 0, [r('st-pulao', 1), r('st-foil', 1)]]], { shift: 'day', available: false, art: 'pulao' }),
    // Maybe later: nashta
    it('hj-halwapuri', 'Halwa Puri', 'حلوہ پوری', 'hj-c-nashta', DAY, [['', '', 0, [r('st-halwa', 1), r('st-atta', 0.12), r('st-oil', 0.05), r('st-chana', 0.5)]]], { shift: 'day', available: false, art: 'halwaPuri' }),
    it('hj-chana', 'Chana', 'چنے', 'hj-c-nashta', DAY, [['Plate', 'پلیٹ', 0, [r('st-chana', 1)]]], { shift: 'day', available: false, art: 'daal' }),
    it('hj-chai', 'Doodh Patti Chai', 'دودھ پتی چائے', 'hj-c-nashta', DAY, [['Cup', 'کپ', 0, [r('st-chai', 1)]]], { shift: 'day', available: false, art: 'chai' }),
  ];
}

/**
 * Sample prices for the items that have none on the cards – ONLY for the demo
 * build, so the day menu and drinks can be tried. Never used in a real shop.
 */
export const DEMO_PRICES: Record<string, number[]> = {
  'hj-d300': [100], 'hj-d1l': [200], 'hj-d15': [250], 'hj-djumbo': [330], 'hj-water': [60],
  'hj-egg': [120, 180],
  'hj-biryani': [200, 350], 'hj-pulao': [200, 350],
  'hj-halwapuri': [250], 'hj-chana': [150], 'hj-chai': [80],
};
