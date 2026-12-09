/**
 * A small fries-stall menu used ONLY by the tests (core.test.ts): three stalls,
 * option groups with defaults and paid extras, and fridge items – enough to
 * check every slip mode (per order, per stall, per product).
 * Not part of the app.
 */
import { T, item } from './menuKit';
import type { Category, Counter, Item, OptionGroup } from './types';

export function testCounters(): Counter[] {
  return [
    { id: 'ctr-fries', updatedAt: T, name: 'Fries', code: '', sort: 1 },
    { id: 'ctr-burger', updatedAt: T, name: 'Burger & Rolls', code: '', sort: 2 },
    { id: 'ctr-fridge', updatedAt: T, name: 'Fridge', code: '', sort: 3 },
  ];
}

export function testCategories(): Category[] {
  return [
    { id: 'cat-fries', updatedAt: T, nameEn: 'Fries', nameUr: 'فرائز', sort: 1 },
    { id: 'cat-rolls', updatedAt: T, nameEn: 'Rolls', nameUr: 'رول', sort: 2 },
    { id: 'cat-burger', updatedAt: T, nameEn: 'Burger', nameUr: 'برگر', sort: 3 },
    { id: 'cat-drinks', updatedAt: T, nameEn: 'Drinks', nameUr: 'ڈرنکس', sort: 4 },
    { id: 'cat-ice', updatedAt: T, nameEn: 'Ice cream', nameUr: 'آئس کریم', sort: 5 },
  ];
}

export function testOptionGroups(): OptionGroup[] {
  return [
    {
      id: 'opt-masala', updatedAt: T, nameEn: 'Masala', nameUr: 'مصالحہ', kind: 'one', sort: 1,
      choices: [
        { id: 'ch-masala', nameEn: 'Masala', nameUr: 'مصالحہ', price: 0 },
        { id: 'ch-nomasala', nameEn: 'No masala', nameUr: 'بغیر مصالحہ', price: 0 },
      ],
    },
    {
      id: 'opt-sauces', updatedAt: T, nameEn: 'Sauces', nameUr: 'چٹنی', kind: 'many', sort: 2,
      choices: [
        { id: 'ch-ketchup', nameEn: 'Ketchup', nameUr: 'کیچپ', price: 0 },
        { id: 'ch-mayo', nameEn: 'Mayo', nameUr: 'مایو', price: 0 },
        { id: 'ch-aloo', nameEn: 'Aloo Bukhara', nameUr: 'آلو بخارا', price: 0 },
        { id: 'ch-green', nameEn: 'Green chutney', nameUr: 'ہری چٹنی', price: 0 },
      ],
    },
    {
      id: 'opt-spice', updatedAt: T, nameEn: 'Spice', nameUr: 'مرچ', kind: 'one', sort: 3,
      choices: [
        { id: 'ch-normal', nameEn: 'Normal', nameUr: 'نارمل', price: 0 },
        { id: 'ch-less', nameEn: 'Less spicy', nameUr: 'کم مرچ', price: 0 },
        { id: 'ch-extra', nameEn: 'Extra spicy', nameUr: 'تیز مرچ', price: 0 },
      ],
    },
    {
      id: 'opt-extras', updatedAt: T, nameEn: 'Extras', nameUr: 'ایکسٹرا', kind: 'many', sort: 4,
      choices: [
        { id: 'ch-cheese', nameEn: 'Extra cheese', nameUr: 'ایکسٹرا چیز', price: 60 },
        { id: 'ch-jalapeno', nameEn: 'Jalapeno', nameUr: 'ہالاپینو', price: 40 },
      ],
    },
  ];
}

export function testItems(): Item[] {
  return [
    // Fries: no size names – the price is the size, so the buttons read "Rs 50", "Rs 100"…
    item('item-fries', 'Fries', 'فرائز', 'cat-fries', 'ctr-fries',
      [['', '', 50], ['', '', 100], ['', '', 150], ['', '', 200]],
      { optionGroupIds: ['opt-masala', 'opt-sauces'], defaultChoiceIds: ['ch-masala', 'ch-ketchup'], art: 'fries', sort: 1 }),
    item('item-pizzafries', 'Pizza Fries', 'پیزا فرائز', 'cat-fries', 'ctr-fries',
      [['Regular', 'ریگولر', 350], ['Large', 'لارج', 550]],
      { optionGroupIds: ['opt-extras'], art: 'pizzaFries', sort: 2 }),
    item('item-spiral', 'Spiral Potato', 'اسپائرل آلو', 'cat-fries', 'ctr-fries', [['', '', 150]],
      { optionGroupIds: ['opt-masala', 'opt-sauces'], defaultChoiceIds: ['ch-masala'], art: 'spiral', sort: 3 }),
    item('item-kababroll', 'Kabab Roll', 'کباب رول', 'cat-rolls', 'ctr-burger', [['', '', 250]],
      { optionGroupIds: ['opt-spice', 'opt-sauces'], defaultChoiceIds: ['ch-normal', 'ch-green'], art: 'kababRoll', sort: 4 }),
    item('item-zingerroll', 'Zinger Roll', 'زنگر رول', 'cat-rolls', 'ctr-burger', [['', '', 380]],
      { optionGroupIds: ['opt-spice', 'opt-sauces', 'opt-extras'], defaultChoiceIds: ['ch-normal', 'ch-mayo'], art: 'zingerRoll', sort: 5 }),
    item('item-zingerburger', 'Zinger Burger', 'زنگر برگر', 'cat-burger', 'ctr-burger', [['', '', 450]],
      { optionGroupIds: ['opt-spice', 'opt-extras'], defaultChoiceIds: ['ch-normal'], art: 'zingerBurger', sort: 6 }),
    item('item-colddrink', 'Cold Drink', 'کولڈ ڈرنک', 'cat-drinks', 'ctr-fridge',
      [['Regular', 'ریگولر', 120], ['500 ml', '500 ملی لیٹر', 150], ['1.5 litre', 'ڈیڑھ لیٹر', 280]],
      { fridge: true, art: 'coldDrink', sort: 7 }),
    item('item-icecup', 'Ice Cream Cup', 'آئس کریم کپ', 'cat-ice', 'ctr-fridge', [['', '', 120]], { fridge: true, art: 'iceCup', sort: 8 }),
    item('item-icecone', 'Cone', 'کون آئس کریم', 'cat-ice', 'ctr-fridge', [['', '', 180]], { fridge: true, art: 'iceCone', sort: 9 }),
  ];
}
