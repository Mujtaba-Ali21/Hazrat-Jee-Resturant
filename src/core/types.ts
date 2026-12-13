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
  | 'devices'
  | 'stock'
  | 'moves'
  | 'expenses'
  | 'logs'
  | 'control'
  | 'parties'
  | 'ledger';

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
  /** What one of this size uses from stock (inventory). Empty = not tracked. */
  recipe?: RecipeLine[];
}

/** One choice inside an option group: "Mayo", "Extra cheese (+80)"… */
export interface OptionChoice {
  id: ID;
  nameEn: string;
  nameUr: string;
  /** Extra price added to the item (0 for free sauces). */
  price: number;
  /** What this extra uses from stock (extra cheese → 40 g cheese). */
  recipe?: RecipeLine[];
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
  /**
   * A deal / combo made of other menu items ("Zinger + drink"). Its stock use and
   * cost come from these parts' recipes, so deals show their real profit.
   */
  parts?: DealPart[];
  /**
   * What's inside, in the menu card's words ("Tikka Ran, 8 Chapati, 1 Liter Cold").
   * Shown under the name and printed on the kitchen slip so the cook knows what to make.
   */
  desc?: string;
  /**
   * Day menu (ShopSettings.shifts): 'day' = only in the day (biryani), 'both' = day and evening
   * (cold drinks, raita), empty / 'night' = the evening's full menu only.
   */
  shift?: Shift | 'both';
  sort: number;
}

/** The day menu (biryani, pulao, halwa puri…) and the evening menu (the full menu). */
export type Shift = 'day' | 'night';

export interface ShiftSettings {
  /** Use two menus at all. Off = everything always shows. */
  on: boolean;
  /** Switch by the clock: the day menu from `dayFrom` to `dayTo` (hours, 24h). */
  auto: boolean;
  dayFrom: number;
  dayTo: number;
  /** Only the owner (PIN) can switch by hand. */
  lock: boolean;
  /** What the day menu is called on the switch ("Day", "Biryani"…). */
  dayName?: string;
  dayNameUr?: string;
}

export interface DealPart {
  itemId: ID;
  /** Which size of that item ('' = its first size). */
  sizeId: ID;
  qty: number;
}

/* ───────────────────────────── Shop settings ───────────────────────────── */

/** Saved owner PIN (never the PIN itself, only a salted hash). */
export interface PinRecord {
  salt: string;
  hash: string;
  rounds: number;
}

/** 'online' = any phone / bank transfer. 'jazzcash' and 'easypaisa' are old names kept for old orders: they show as Online. */
/** Money in by way of paying (Sales, Insights). */
export type PayTotals = Record<'cash' | 'online' | 'card' | 'udhar', number>;

export type PayMethod = 'cash' | 'online' | 'jazzcash' | 'easypaisa' | 'card' | 'udhar';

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
   *   'order'   – one turn slip with everything; the token is the customer's queue number (the salon)
   *   'stall'   – one slip per stall (counter), each with that stall's own token
   *   'product' – one slip per product, each with its stall's token
   */
  slipMode: SlipMode;
  /** Number of tables for "Eat here" (0 = don't ask for a table). Not used by the salon. */
  tables: number;
  /** The salon's staff (stylists / barbers). The order screen asks who did the work; sales show each one's total. */
  staff: string[];
  /** Printed at the top of the customer bill (address, phone…). One line per line. */
  billHeader: string;
  /** Printed at the bottom of the customer bill ("Shukriya! Phir zaroor aaiye."). */
  billFooter: string;
  /** Show Urdu names under English ones on screen. */
  showUrdu: boolean;
  /** Payment methods offered at checkout. */
  payMethods: PayMethod[];
  pin: PinRecord | null;
  /** Usual delivery charge (0 = free delivery). */
  deliveryFee?: number;
  /** Language of the screens for new devices: English, Urdu, or both (each device can change it). */
  lang?: Lang;
  /** Expense types offered (rent, salaries…). */
  expenseCats?: string[];
  /** Day menu / evening menu (see Item.shift). */
  shifts?: ShiftSettings;
  /** Shifts were switched off once for everyone (Dec 2026: one menu for now). */
  shiftsReset1?: boolean;
  /** "Start fresh" was done at this time (ms): every device clears its own token counters once. */
  resetAt?: number;
  /**
   * Logo printed at the top of bills: a black-and-white PNG as a data URL, 'brand' = the
   * logo that comes with the app, '' = no logo. Each printer can still switch it off.
   */
  slipLogo?: string;
  /** Allow udhar (pay later) at checkout. */
  udhar?: boolean;
}

export type Lang = 'en' | 'ur' | 'both';
/** Screen turning on one device: follow the device, or keep it upright / sideways. */
export type Orient = 'auto' | 'portrait' | 'landscape';

/* ───────────────────────────── Orders ───────────────────────────── */

/** 'parcel' = Takeaway, 'eat' = Dine-in (with a table), 'delivery' = home delivery. */
export type OrderType = 'parcel' | 'eat' | 'delivery';

export type SlipMode = 'order' | 'stall' | 'product';

export interface ChosenOption {
  groupId: ID;
  choiceId: ID;
  nameEn: string;
  nameUr: string;
  price: number;
  /** The usual free answer of a pick-one question ("normal" spice): not printed. Extras the item comes with (masala, ketchup) still print. */
  def?: boolean;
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
  /** Stock used by ONE piece, copied in at the time of sale (inventory). */
  use?: Record<ID, number>;
  /** Cost of ONE piece in rupees (from the stock prices at the time of sale). */
  cost?: number;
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
  /** Who did the work (one of ShopSettings.staff), for the bill and the staff totals. */
  staff?: string;
  pay: PayMethod;
  /** Cash the customer handed over (cash only). */
  given?: number;
  change?: number;
  /** Items before discount and delivery charge. total = sub − discount + deliveryFee. */
  sub?: number;
  discount?: number;
  discountNote?: string;
  deliveryFee?: number;
  /** Delivery / regular customer. */
  customer?: { name: string; phone: string; address?: string };
  /** Udhar: the customer's khata (Party id). The order is a sale, but the money comes later. */
  partyId?: ID;
  /** Udhar with part paid now: how much was paid at the counter (the rest goes on the khata). */
  paidNow?: number;
  /** Its numbers came from the shop's shared online counter (several devices). */
  sharedNo?: boolean;
  /** How the part paid now came in (cash when missing). */
  paidNowPay?: Exclude<PayMethod, 'udhar'>;
  /** Cost of everything sold (rupees, from stock prices at the time of sale). */
  cost?: number;
  /** Who took the order (cashier name on this device). */
  cashier?: string;
  /** One token per product slip. Empty when the order had only fridge items. */
  tokens: IssuedToken[];
  status: 'done' | 'cancelled';
  cancelledAt?: number;
  /** Changed after it was printed (items returned or added): how many times, and the last time. */
  changes?: number;
  changedAt?: number;
  /** What the last change did to the total (minus = given back to the customer). */
  lastDiff?: number;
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
  /** For Vyranium's dashboard: app version, licence and today's totals (sent with sync). */
  appVersion?: string;
  lic?: { id?: string; until?: string; kind: string; i?: number };
  today?: { day: string; sales: number; orders: number };
}

/* ───────────────────────────── Stock (inventory) ───────────────────────────── */

/**
 * Units: stock is counted and bought in its unit (kg, litre, piece, dozen).
 * Recipes use the same unit with decimals; screens show kg as g and L as ml.
 */
export type StockUnit = 'kg' | 'L' | 'pcs' | 'dozen' | 'pack';

/** One line of a recipe: how much of a stock item one piece uses. */
export interface RecipeLine {
  stockId: ID;
  qty: number;
}

export interface StockItem extends BaseDoc {
  nameEn: string;
  nameUr: string;
  unit: StockUnit;
  /** Group on the stock screen: Meat, Bakery, Dairy, Vegetables, Oil & spices, Drinks, Packaging, Gas & fuel, Other. */
  group: string;
  /** Warn when stock falls to this level. */
  par: number;
  /** Price per unit before the first purchase is entered. */
  costHint: number;
  /**
   * Made in the shop from other stock (chai pot, chana pot, paratha dough, sauces):
   * one batch makes `yield` units and uses `recipe`.
   */
  batch?: { yield: number; recipe: RecipeLine[] };
  /** How often it should be counted (on the Count screen). */
  count: 'daily' | 'weekly' | 'monthly';
  sort: number;
}

/**
 * Everything that changes stock, except sales (sales use the recipe copied
 * into each order line). Moves are never edited – a mistake gets a new move.
 *   buy   – bought from a supplier: qty in, cost = rupees paid for all of it
 *   waste – thrown away / spoiled / staff meal: qty out
 *   count – counted on the shelf: qty = what was really there (the difference is shown as loss/gain)
 *   make  – a batch was cooked: this item +qty, its recipe's items −(their share)
 *   used  – taken out for something else (manual): qty out
 */
export interface StockMove extends BaseDoc {
  at: number;
  day: string;
  stockId: ID;
  type: 'buy' | 'waste' | 'count' | 'make' | 'used';
  /** buy/make: amount in; waste/used: amount out (positive); count: amount counted. For a batch's ingredients: negative. */
  qty: number;
  /** buy: total rupees paid. */
  cost?: number;
  supplier?: string;
  /** count: what the app expected (to show the difference later). */
  expected?: number;
  /** Why (waste: spoiled, dropped, staff meal…). */
  note?: string;
  /** Moves made together (one batch, one purchase bill) share this id. */
  group?: ID;
  by?: string;
}

/** Money spent that isn't stock: rent, salaries, electricity, gas bill, repairs… */
export interface Expense extends BaseDoc {
  at: number;
  day: string;
  cat: string;
  amount: number;
  note?: string;
  pay: PayMethod;
  by?: string;
}

/** The activity log: everything that happened, with time, device and person. */
export interface LogEvent extends BaseDoc {
  at: number;
  day: string;
  kind: 'order' | 'cancel' | 'undo' | 'stock' | 'expense' | 'price' | 'menu' | 'settings' | 'licence' | 'login' | 'print' | 'sync' | 'day';
  text: string;
  detail?: string;
  amount?: number;
  by?: string;
  device: string;
}

/* ───────────────────────────── Udhar (khata) ───────────────────────────── */

/**
 * Someone with a khata: a customer who takes udhar, or a supplier who gives
 * stock on udhar. The balance is worked out from the ledger, never stored.
 */
export interface Party extends BaseDoc {
  kind: 'customer' | 'supplier';
  name: string;
  phone?: string;
  note?: string;
  /** Stop new udhar above this (0 = no limit). Customers only. */
  limit?: number;
}

/**
 * One line in a khata.
 *   udhar – customer: took food without paying; supplier: gave stock, not paid yet
 *   paid  – customer paid back; we paid the supplier
 * amount is always positive. Balance = udhar − paid.
 */
export interface LedgerEntry extends BaseDoc {
  at: number;
  day: string;
  partyId: ID;
  type: 'udhar' | 'paid';
  amount: number;
  /** How the money moved (paid entries). */
  pay?: Exclude<PayMethod, 'udhar'>;
  orderId?: ID;
  orderNo?: number;
  /** Purchase (stock moves group) that was bought on udhar. */
  moveGroup?: ID;
  note?: string;
  by?: string;
  /** A correction, not money: the order was cancelled or changed (never counted as money received). */
  adj?: boolean;
}

/** Vyranium control: the shop's newest licence code, shared with every linked device. */
export interface ControlDoc extends BaseDoc {
  /** 'licence' = the newest licence code; 'update' = the newest app update notice. */
  id: 'licence' | 'update';
  code: string;
  i: number;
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
  /** Extra blank lines after each slip (printers with a cutter already feed up to the cutter by themselves). */
  feedLines: number;
  /** Old: blank lines before each slip (now topMm). */
  topLines?: number;
  /** Space above the first line of each slip, mm. Default 0. */
  topMm?: number;
  /** Printers with a cutter: space under the last line before the cut, mm – text mode. Default 8. */
  bottomMm?: number;
  /** The same for picture mode. Default 30 (the Speed-X needs much more after a picture). */
  bottomMmPic?: number;
  /** Settings version: 2 = after the ESC/POS rewrite (old "after" lines were reset once for cutter printers). */
  v?: number;
  /** Bluetooth LE speed: 'normal' or 'slow' (slow fixes garbled prints on some cheap printers). */
  bleSpeed: 'normal' | 'slow';
  /**
   * 'text'  – send text commands (fast, works on almost every receipt printer)
   * 'image' – draw the slip as a picture and print that (for printers that
   *           print strange characters or nothing at all with text)
   */
  mode: 'text' | 'image';
  /** Print the shop's logo at the top of bills (some cheap printers can't print pictures). Default on. */
  logo?: boolean;
  /** Compact slips: less blank space, smaller extras (saves paper). Default on. */
  compact?: boolean;
}
