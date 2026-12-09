/**
 * ─────────────────────────────────────────────────────────────────────────────
 *  THIS SHOP'S BRAND – the only shop-specific code besides src/brand/seed.ts,
 *  src/brand/demo-code.ts and the pictures in this folder.
 * ─────────────────────────────────────────────────────────────────────────────
 *
 * Every Vyranium food POS (Crispy Bite, Hazrat Jee…) shares the rest of the code.
 * To make the app for another shop: copy the repo, change this folder, the theme
 * in styles.css (if wanted), the app id in capacitor.config.ts and the native ids.
 */
import logoUrl from './logo.webp';
import slipLogoUrl from './slip-logo.png';

export const BRAND = {
  /** Short key, used in file names and the update feed. */
  key: 'hazratjee',
  nameEn: 'Hazrat Jee',
  nameUr: 'حضرت جی',
  /** Native app id (must match capacitor.config.ts). Update bundles are made for this id only. */
  appId: 'com.vyranium.hazratjee',
  /** Name of the database on the device (never change after shops start using the app). */
  db: 'hazratjeepos',
  /** Licence codes for this app have ids starting with this (HJ-01, HJ-DEMO…). */
  licencePrefix: 'HJ-',
  /** The colour logo shown at the top of the order screen. */
  logoUrl,
  /** Shown only while the shop's name still looks like this brand (a renamed copy gets a plain icon). */
  logoMatch: /hazrat\s*jee/i,
  /** Black-and-white logo printed at the top of bills (the owner can change it in Settings → Bill). */
  slipLogoUrl,
  /** Theme used by the sample shop. */
  themeId: 'hazratjee',
  /** The demo build opens straight into this sample shop. */
  demoShop: { nameEn: 'Hazrat Jee Foods', nameUr: 'حضرت جی', code: 'HJ-DEMO' },
  /** Backup files say which app made them. */
  backupApp: 'vyranium-food-pos',
};
