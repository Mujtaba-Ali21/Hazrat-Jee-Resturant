/**
 * The shapes of all the data the app stores.
 *
 * Every record that is saved has:
 *   id         – a unique random id made on the phone
 *   updatedAt  – when it was last changed (milliseconds since 1970).
 *                Used by sync: the newest copy wins.
 *   deleted    – soft delete: the record is hidden but kept so the delete
 *                can be copied to the online backup too.
 *
 * Money is always stored as whole rupees (integers), never decimals.
 */

export type ID = string;

export interface BaseDoc {
  id: ID;
  updatedAt: number;
  deleted?: boolean;
}

/** The record types ("collections") the database holds. */
export type Collection =
  | 'settings'
  | 'categories'
  | 'counters'
  | 'optionGroups'
  | 'items'
  | 'orders'
  | 'devices';

/* ───────────────────────────── Menu ───────────────────────────── */

/** A food group shown as a chip on the order screen: Fries, Rolls, Drinks… */
export interface Category extends BaseDoc {
  nameEn: string;
  nameUr: string;
  sort: number;
}

/**
 * A counter is a stall / station that makes food (Fries stall, Burger stall…).
 * Each counter has its OWN token numbers: the fries stall calls 1, 2, 3… and the
 * burger stall has its own 1, 2, 3…. The stall's name is printed under the number
 * so the customer knows which stall the slip belongs to.
 */
export interface Counter extends BaseDoc {
  name: string;
  /** Old token letter (e.g. "F"). No longer printed – tokens are plain numbers. Kept for old data. */
  code: string;
  sort: number;
}

/** One price option of an item. Fries have sizes "Rs 50", "Rs 100"…; pizza has Small/Medium/Large. */
export interface Size {
  id: ID;
  /** Leave empty when the price itself is the size (fries: the button just says "Rs 100"). */
  nameEn: string;
  nameUr: string;
  price: number;
}

/** One choice inside an option group: "Mayo", "Extra cheese (+80)"… */
export interface OptionChoice {
  id: ID;
  nameEn: string;
  nameUr: string;
  /** Extra price added to the item (0 for free sauces). */
  price: number;
}

/**
 * A set of choices that can be attached to items:
 *   kind 'one'  – pick exactly one (Masala / No masala, Spice: less / normal / extra)
 *   kind 'many' – pick any number (Sauces, Extras)
 */
export interface OptionGroup extends BaseDoc {
  nameEn: string;
  nameUr: string;
  kind: 'one' | 'many';
  choices: OptionChoice[];
  sort: number;
}

export interface Item extends BaseDoc {
  nameEn: string;
  nameUr: string;
  categoryId: ID;
  /** Which stall makes it (decides the token letter and number). */
  counterId: ID;
  sizes: Size[];
  /** Option groups this item offers (in the "press and hold" sheet). */
  optionGroupIds: ID[];
  /** Choices that are ticked by default, e.g. masala + ketchup for fries. */
  defaultChoiceIds: ID[];
  /**
   * Fridge item (cold drink, ice cream): handed over at the counter.
   * By default it gets no slip of its own; it's listed on the slip with the total.
   */
  fridge: boolean;
  /** false = "sold out today": shown greyed out and can't be tapped. */
  available: boolean;
  /** A photo saved on this phone (see data/photos.ts). Never synced online. */
  photoId?: ID;
  /** Built-in drawing used when there is no photo (sample menu items). */
  art?: string;
  sort: number;
}

/* ───────────────────────────── Shop settings ───────────────────────────── */

/** Saved owner PIN (never the PIN itself, only a salted hash). */
export interface PinRecord {
  salt: string;
  hash: string;
  rounds: number;
}

export type PayMethod = 'cash' | 'jazzcash' | 'easypaisa' | 'card';

/** Settings that belong to the shop (copied to the online backup). */
export interface ShopSettings extends BaseDoc {
  id: 'shop';
  nameEn: string;
  nameUr: string;
  themeId: string;
  /**
   * The hour the "business day" starts. Default 4 (4 AM): a sale at 1 AM
   * still belongs to the evening before, and tokens restart at 4 AM.
   */
  dayStartHour: number;
  /** Print an extra "customer copy" with the full bill that the customer keeps. */
  billSlip: boolean;
  /** Give fridge items their own slip (off: they're listed on the slip with the total). */
  fridgeSlips: boolean;
  /**
   * How an order is split into slips for the kitchen / stalls:
   *   'order'   – one kitchen slip with everything; the token is the order number (Hazrat Jee)
   *   'stall'   – one slip per stall (counter), each with that stall's own token
   *   'product' – one slip per product, each with its stall's token
   */
  slipMode: SlipMode;
  /** Number of tables for "Eat here" (0 = don't ask for a table). */
  tables: number;
  /** Printed at the top of the customer bill (address, phone…). One line per line. */
  billHeader: string;
  /** Printed at the bottom of the customer bill ("Shukriya! Phir zaroor aaiye."). */
  billFooter: string;
  /** Show Urdu names under English ones on screen. */
  showUrdu: boolean;
  /** Payment methods offered at checkout. */
  payMethods: PayMethod[];
  pin: PinRecord | null;
}

/* ───────────────────────────── Orders ───────────────────────────── */

export type OrderType = 'parcel' | 'eat';

export type SlipMode = 'order' | 'stall' | 'product';

export interface ChosenOption {
  groupId: ID;
  choiceId: ID;
  nameEn: string;
  nameUr: string;
  price: number;
}

/**
 * One row of an order. Names and prices are COPIED in at the time of sale,
 * so changing the menu later never changes old orders or sales figures.
 */
export interface OrderLine {
  /** Same item + size + options = same key, so tapping again just adds 1. */
  key: string;
  itemId: ID;
  nameEn: string;
  nameUr: string;
  sizeId: ID;
  sizeEn: string; // "" when the price is the size (fries)
  sizeUr: string;
  /** How many sizes the item had – decides how the line is written on slips. */
  sizeCount: number;
  basePrice: number;
  options: ChosenOption[];
  /** Base price + extras, for one piece. */
  unitPrice: number;
  qty: number;
  counterId: ID;
  fridge: boolean;
}

/** A slip that was printed for one product, with the token it got. */
export interface IssuedToken {
  /**
   * Which slip this token belongs to: the product id ('product' mode),
   * "stall:<counter id>" ('stall' mode) or "order" ('order' mode).
   */
  itemId: ID;
  counterId: ID;
  code: string; // old token letter, no longer printed
  number: number; // e.g. 31
  /** What the slip is for, shown next to the number: "Fries", "BBQ stall", "Kitchen". */
  name?: string;
}

export interface Order extends BaseDoc {
  /** Business day this order belongs to, "YYYY-MM-DD". */
  day: string;
  createdAt: number;
  /** Order number of the day (1, 2, 3…), printed on every slip so slips of one order match. */
  number: number;
  lines: OrderLine[];
  total: number;
  type: OrderType;
  /** Table number for "Eat here" orders (when the shop uses tables). */
  table?: number;
  pay: PayMethod;
  /** Cash the customer handed over (cash only). */
  given?: number;
  change?: number;
  /** One token per product slip. Empty when the order had only fridge items. */
  tokens: IssuedToken[];
  status: 'done' | 'cancelled';
  cancelledAt?: number;
  deviceId: string;
}

/**
 * One device using this shop (the website, a phone…), so every device can see
 * which block of token numbers the others use (see core/numbers.ts).
 */
export interface DeviceDoc extends BaseDoc {
  /** "Website", "Android phone" – the owner can rename it. */
  name: string;
  /** Token numbers on this device start after this: 0 → 1, 2, 3…; 500 → 501, 502… */
  numberBase: number;
  lastSeen: number;
}

/* ───────────────────────────── This phone only ───────────────────────────── */

/**
 * How this phone reaches its printer:
 *   none     – not set up yet
 *   preview  – no printer: slips are shown on screen (for trying the app)
 *   ble      – Bluetooth (the "BLE" kind; Android, iPhone and Chrome)
 *   classic  – Bluetooth "classic" / paired printers (Android only)
 *   usb      – USB cable through an OTG adapter (Android only)
 *   tcp      – WiFi / network printer, port 9100 (Android and iPhone)
 *   system   – the phone's own print screen (AirPrint, Android print services, the browser)
 */
export type PrinterKind = 'none' | 'preview' | 'ble' | 'classic' | 'usb' | 'tcp' | 'system';

/** How the printer separates slips. */
export type CutMode = 'unknown' | 'cutter' | 'tear';

/** Printer settings are stored on this phone only (each phone has its own printer). */
export interface PrinterConfig {
  kind: PrinterKind;
  /** Bluetooth device id (BLE) or MAC address (classic). */
  deviceId?: string;
  deviceName?: string;
  host?: string;
  port?: number;
  paper: 58 | 80;
  cut: CutMode;
  /** Seconds to wait between slips on tear-off printers, so each can be torn off. */
  tearPauseSec: number;
  /** Extra blank lines fed after each slip so the last line clears the tear bar / cutter. */
  feedLines: number;
  /** Bluetooth LE speed: 'normal' or 'slow' (slow fixes garbled prints on some cheap printers). */
  bleSpeed: 'normal' | 'slow';
  /**
   * 'text'  – send text commands (fast, works on almost every receipt printer)
   * 'image' – draw the slip as a picture and print that (for printers that
   *           print strange characters or nothing at all with text)
   */
  mode: 'text' | 'image';
}
