/**
 * Makes every app icon and splash picture from the drawings in assets/.
 * You only need this if you change the icon.
 *
 *   npm install --no-save sharp
 *   node scripts/make-icons.mjs
 *
 * Inputs:   assets/icon.svg             (full icon, square, 1024×1024)
 *           assets/icon-foreground.svg  (Android "adaptive" icon: drawing only, transparent)
 *           assets/splash.svg           (start-up picture)
 * Outputs:  Android mipmaps + splash, iPhone AppIcon + splash, website icons (public/).
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import sharp from 'sharp';

const root = new URL('..', import.meta.url).pathname;
const read = (f) => readFileSync(root + f);
// Hazrat Jee green behind the icon, light green behind the splash picture.
const shop = { assets: 'assets/', android: 'android/', ios: 'ios/', web: 'public/icon', bg: '#0F5B45', splashBg: '#f0f4f1' };
const icon = read(shop.assets + 'icon.svg');
const fg = read(shop.assets + 'icon-foreground.svg');
const splash = read(shop.assets + 'splash.svg');

async function png(svg, size, out, opts = {}) {
  mkdirSync(dirname(root + out), { recursive: true });
  let img = sharp(svg, { density: 300 }).resize(size, size);
  if (opts.round) {
    const mask = Buffer.from(`<svg width="${size}" height="${size}"><circle cx="${size / 2}" cy="${size / 2}" r="${size / 2}"/></svg>`);
    img = sharp(await img.png().toBuffer()).composite([{ input: mask, blend: 'dest-in' }]);
  } else if (opts.rounded) {
    const r = size * 0.18;
    const mask = Buffer.from(`<svg width="${size}" height="${size}"><rect width="${size}" height="${size}" rx="${r}"/></svg>`);
    img = sharp(await img.png().toBuffer()).composite([{ input: mask, blend: 'dest-in' }]);
  }
  if (opts.flatten) img = img.flatten({ background: opts.flatten });
  await img.png().toFile(root + out);
  console.log('wrote', out);
}

// Android launcher icons (legacy square + round + adaptive foreground)
const dens = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
for (const [d, k] of Object.entries(dens)) {
  const base = `${shop.android}app/src/main/res/mipmap-${d}/`;
  await png(icon, 48 * k, base + 'ic_launcher.png', { rounded: true });
  await png(icon, 48 * k, base + 'ic_launcher_round.png', { round: true });
  await png(fg, 108 * k, base + 'ic_launcher_foreground.png');
}
writeFileSync(
  root + shop.android + 'app/src/main/res/values/ic_launcher_background.xml',
  `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">${shop.bg}</color>\n</resources>\n`,
);

// Android splash (older Android versions show this picture while starting)
const splashSizes = {
  'drawable/splash.png': [480, 320],
  'drawable-port-mdpi/splash.png': [320, 480], 'drawable-port-hdpi/splash.png': [480, 800], 'drawable-port-xhdpi/splash.png': [720, 1280],
  'drawable-port-xxhdpi/splash.png': [960, 1600], 'drawable-port-xxxhdpi/splash.png': [1280, 1920],
  'drawable-land-mdpi/splash.png': [480, 320], 'drawable-land-hdpi/splash.png': [800, 480], 'drawable-land-xhdpi/splash.png': [1280, 720],
  'drawable-land-xxhdpi/splash.png': [1600, 960], 'drawable-land-xxxhdpi/splash.png': [1920, 1280],
};
for (const [f, [w, h]] of Object.entries(splashSizes)) {
  const s = Math.min(w, h) * 0.5;
  const art = await sharp(splash, { density: 300 }).resize(Math.round(s), Math.round(s)).png().toBuffer();
  await sharp({ create: { width: w, height: h, channels: 4, background: shop.splashBg } })
    .composite([{ input: art, gravity: 'center' }])
    .png()
    .toFile(root + shop.android + 'app/src/main/res/' + f);
}
console.log('wrote android splash');

// iPhone: one 1024 icon (no transparency allowed) + splash
await png(icon, 1024, shop.ios + 'App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png', { flatten: shop.bg });
const iosArt = await sharp(splash, { density: 300 }).resize(900, 900).png().toBuffer();
for (const f of ['splash-2732x2732.png', 'splash-2732x2732-1.png', 'splash-2732x2732-2.png']) {
  await sharp({ create: { width: 2732, height: 2732, channels: 4, background: shop.splashBg } })
    .composite([{ input: iosArt, gravity: 'center' }])
    .png()
    .toFile(root + shop.ios + 'App/App/Assets.xcassets/Splash.imageset/' + f);
}
console.log('wrote ios splash');

// Website
await png(icon, 192, `${shop.web}-192.png`, { rounded: true });
await png(icon, 512, `${shop.web}-512.png`);
await png(icon, 180, `${shop.web}-touch.png`, { flatten: shop.bg });
