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
    'Developed By Mujtaba | MJT Technologies',
    '0315-2369281 | mujtaba.dev21@gmail.com',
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
  company: 'MJT Technologies',
  phone: '0315-2369281',
  email: 'mujtaba.dev21@gmail.com',
};

/**
 * Owner PIN reset code.
 *
 * If the owner forgets his PIN, he taps "Forgot PIN?" on the PIN screen and
 * types this code to set a new PIN. Only give it out when he calls you.
 *
 * ⚠ Change it to your own secret before giving the app to anyone, and don't
 *   share this file. (Anyone who has the source code can read it.)
 */
export const PIN_RESET_CODE = 'MJT-4417-RESET';
