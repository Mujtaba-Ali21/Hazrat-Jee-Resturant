/**
 * ─────────────────────────────────────────────────────────────────────────────
 *  DEVELOPER SETTINGS  (code only – there is no screen in the app to edit these)
 * ─────────────────────────────────────────────────────────────────────────────
 *
 * Your credit line that prints at the bottom of the slips. The shop owner can't
 * change it from the app; only you can, by editing this file and rebuilding.
 *
 * If you rename the company later, just change the text below.
 */

export const DEVELOPER_CREDIT = {
  /**
   * The lines that print, centred, in the printer's small font.
   * Keep each line under 42 characters so it fits on 58 mm paper
   * (small font = about 42 characters per line on 58 mm, 64 on 80 mm).
   *
   * Use plain keyboard characters only. Most cheap printers can't print
   * special symbols like "·" (they come out as "?"), which is why "|" is used.
   */
  lines: [
    'Software by Vyranium | vyranium.com',
    'Mujtaba | 0315-3380250',
  ],

  /**
   * How many empty lines to leave between the order and the credit,
   * so it doesn't look like part of the order.
   */
  gapLines: 2,

  /**
   * Where the credit is printed:
   *  'auto'          – the smart default:
   *                      • "Customer bill" switched OFF → on every slip
   *                      • "Customer bill" switched ON  → only on the customer's bill
   *  'every-slip'    – always on every slip
   *  'customer-only' – only on the slip the customer keeps
   *                    (the bill, or the slip with the total when the bill is off)
   *  'off'           – never print it
   */
  placement: 'auto' as 'auto' | 'every-slip' | 'customer-only' | 'off',
};

/**
 * Shown on the About card in Settings (read only for the owner).
 */
export const DEVELOPER_ABOUT = {
  name: 'Mujtaba',
  company: 'Vyranium',
  phone: '+92 315 3380250',
  email: 'contact@vyranium.com',
  website: 'https://vyranium.com',
};

/**
 * Owner PIN reset: there is no fixed reset code any more (anyone with the source
 * could read it). Vyranium makes a one-time signed code instead:
 *   node vyr.mjs pinreset --id CB-01      (works for 48 hours, for that shop only)
 */
