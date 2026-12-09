/**
 * ──────────────────────────────────────────────────────────────────────────
 *  LICENCE SETTINGS – changed ONLY here, in the code (by Vyranium).
 * ──────────────────────────────────────────────────────────────────────────
 *
 * The app is rented monthly. It works fully only with a code signed by
 * Vyranium's private key (on Mujtaba's Mac, ~/Work/Apps/.vyranium-licence,
 * never in this repo). The app holds the PUBLIC key below: it can check a code
 * but can't make one.
 *
 * Codes are made with the private tool in ~/Work/Apps/vyranium-admin:
 *   node vyr.mjs issue --id CB-01 --months 1
 * See docs/VYRANIUM-PLAN.md for everything Vyranium can control.
 */
export const LICENCE = {
  /** Only codes for this product work here ("vyr-food" = Vyranium's restaurant / fast-food POS). */
  product: 'vyr-food',

  /** Vyranium's public key (ECDSA P-256). */
  publicKey: {
    kty: 'EC',
    crv: 'P-256',
    x: 'CNCtU56uhhuwIqY1xDPDQMwHqS0m1uCFPVt5Sop_xzo',
    y: 'IucljfscEu8sviz2g-G_UqIFiPqcfi7OqxxjKQIYqww',
  } as JsonWebKey,

  /** Without any code the app is a demo for this many days… */
  demoDays: 7,
  /** …with at most this many orders a day, and "DEMO" on every slip. */
  demoOrdersPerDay: 15,

  /** After a paid licence ends it keeps working (with a red warning) for this many days, unless the code says otherwise. */
  graceDays: 3,

  /** With internet, look for a newer code this often (the shop's own sync also brings codes, every few minutes). */
  checkEveryHours: 6,

  /** Optional public feed: https://…/{id}.txt (set VITE_LICENCE_URL in .env). Empty = sync + typed codes only. */
  url: (import.meta.env.VITE_LICENCE_URL as string | undefined) ?? '',

  /** Shown on the lock screen and the About card. */
  contact: {
    name: 'Vyranium (Mujtaba)',
    phone: '+92 315 3380250',
    whatsapp: '923153380250',
    website: 'vyranium.com',
    email: 'contact@vyranium.com',
  },
};
