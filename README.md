# Hazrat Jee POS

Order, kitchen-slip and bill app for **Hazrat Jee Restaurant** (حضرت جی). One React code base runs as:

| | How | Where |
|---|---|---|
| **Website** (main till) | the app in a browser, installable (PWA) | <https://hazrat-jee-resturant.web.app> (Firebase Hosting, free) |
| **Android app** (backup till, e.g. when the power goes) | Capacitor (React inside a native app) | `HazratJee.apk` on the repo's Releases page |
| **iPhone app** | same code, `ios/` project | `HazratJee-unsigned.ipa` on Releases (install with Sideloadly) |

Everything is saved **on the device first** and works with no internet. The free Firebase online backup links the
website and the phone: both see the same menu, and the sales of both add up.

**How it prints (starting settings – all changeable in Settings → Slips):** one **kitchen slip per order** (the token
is the order number), a **customer bill** with header/footer text, **12 tables** for "Eat here" orders, fridge items
only on the bill. Per-stall or per-product kitchen slips can be switched on too.

### Two devices, no clashing tokens

The website and a phone can both take orders at the same time – even with **no internet**:

- The website counts **1, 2, 3…**, a linked phone **501, 502…** (a third device 1001…). So the same token never comes out twice.
- When the internet is back, each device's orders are copied to the other. Sales, the Tokens list and reports show
  everything; every order keeps its number. Nothing to fix by hand.
- A device linked with the shop code picks the next free start by itself. The owner sees and changes it in
  **Settings → Backup → Token numbers on this device** (it warns if two devices use the same start).
- Every day each device starts again at its first number. Code: `src/core/numbers.ts`.

---

## 1. What you need (Windows)

1. **Node.js 22 or newer** – <https://nodejs.org> (the "LTS" button). Check: `node -v`
2. **Android Studio** (Otter 2025.2.1 or newer) – <https://developer.android.com/studio>.
   Open it once and let it download the Android SDK.
3. An Android phone and its USB cable.

> All commands below are typed in a terminal (PowerShell or the terminal in VS Code) **inside this folder**.

## 2. First time

```bash
npm install
```

This downloads everything the app uses (into `node_modules`). Takes a few minutes the first time.

## 3. Try it in the browser (fastest way to see changes)

```bash
npm run dev
```

Open the link it prints (<http://localhost:5173>). Press **F12 → phone icon** to see it at phone size.
Changes to the code show up immediately. Bluetooth printing in the browser works in Chrome/Edge only.

The same command also puts the app on **every Android phone or emulator that's connected** (USB, WiFi debugging or
an emulator – start one any time, it's picked up within a few seconds) in *live reload* mode: save a file and the
phone updates too. No phone connected → it's just the website. Only the website: `npm run dev:web`.
Changed native code (a new Capacitor plugin, `android/`, `plugins/pos-printer/`)? Stop with Ctrl+C and start again.

> Testing on your phone's browser over WiFi: `npm run dev` also prints a `Network:` address – open that on the phone.

## 4. Run it on your Android phone

**Once, on the phone:** Settings → About phone → tap *Build number* 7 times → back → *Developer options* → turn on **USB debugging**. Plug the phone in and allow the computer.

```bash
npm run android
```

This builds the app, copies it into the Android project and opens **Android Studio**. Wait for the bottom bar to finish ("Gradle sync"), choose your phone at the top and press the green **▶ Run**. The app installs and opens.

After changing the code, run `npm run android` again (or `npm run build` then `npx cap sync android`) and press ▶ again.

### Make an APK to give to the shop owner

In Android Studio: **Build → Generate App Bundles or APKs → Generate APKs**. The file appears in
`android/app/build/outputs/apk/debug/app-debug.apk` – send it on WhatsApp, the owner taps it to install
(he must allow "install unknown apps" once).

For the Play Store you'd make a *signed release* (Build → Generate Signed App Bundle) – not needed for one shop.

**No Android Studio handy?** Every push to `main` builds the APK on GitHub's computers (`.github/workflows/build.yml`).
It lands on the repo's **Releases** page as `HazratJee.apk` – open that page on the phone and tap the file.

## 5. iPhone (later, when you have a Mac)

The iPhone project is already here (`ios/`) and the code supports it. Apple only lets apps be built on a Mac:

1. On the Mac: install Xcode 26+ and Node 22, copy this folder, run `npm install`.
2. `npm run ios` – opens Xcode.
3. Xcode → click **App** (left) → *Signing & Capabilities* → *Team*: add your Apple ID (free).
4. Plug in the iPhone, choose it at the top, press ▶.
   - With a **free** Apple ID the app works for 7 days, then you press ▶ again.
   - For the App Store / permanent install: Apple Developer Program (US$99/year).

Until then, the GitHub workflow builds the iPhone app on a Mac in the cloud on every push, so you know it compiles.

On iPhone, printers can be **Bluetooth LE**, **WiFi** or **AirPrint**. (Apple doesn't allow "Bluetooth classic" or USB receipt printers for normal apps.)

### iPhone without a Mac (for testing)

The GitHub workflow builds an **unsigned** iPhone app (`HazratJee-unsigned.ipa`) on GitHub's Mac. To put it on your iPhone from Windows:

1. Install **iTunes** (from apple.com, not the Microsoft Store) and **Sideloadly** (<https://sideloadly.io>).
2. Plug the iPhone in, tap *Trust* on the phone.
3. Open Sideloadly → drag in the `.ipa` → type your Apple ID → **Start**. Sideloadly signs it with your free Apple ID.
4. On the iPhone: Settings → General → **VPN & Device Management** → your Apple ID → **Trust**.
   iOS 16+: also Settings → Privacy & Security → **Developer Mode** → on (the phone restarts).
5. Open the app. With a free Apple ID it runs for **7 days**, then repeat step 3.

## 6. The website

**Automatic:** every push to `main` publishes the website to <https://hazrat-jee-resturant.web.app>, once this is set up (one time):

1. Firebase console → ⚙ **Project settings → Service accounts → Generate new private key** (downloads a `.json` file).
2. GitHub → this repo → **Settings → Secrets and variables → Actions → New repository secret**:
   name `FIREBASE_SERVICE_ACCOUNT`, value = the whole contents of that `.json` file. (Never put that file in the repo or in a chat.)
3. Actions tab → *Build apps* → **Run workflow**. The *website* job publishes it.

**By hand from your PC:** `npm run build`, then `npx firebase-tools login` (once) and `npx firebase-tools deploy --only hosting`.

**Printing from the counter PC:** install the receipt printer's Windows driver, make it the default printer,
and choose *Phone's print screen* in Settings → Printer. To print without the print box popping up every time,
start Chrome with `--kiosk-printing` (right-click the Chrome shortcut → Properties → add it at the end of *Target*,
after a space). Bluetooth printers also work in Chrome/Edge (*Bluetooth* in Settings → Printer).

The website keeps its data in the browser (and online, with the backup on). Photos stay in that browser – they are never uploaded.

---

## 7. Printer testing (do this with the Bluetooth printer)

In the app: **⚙ Settings → Printer** (or tap the printer button on the Order screen).

| Your printer | Choose |
|---|---|
| Small Bluetooth printer you can **pair in Android's Bluetooth settings** (most 58 mm printers: "MTP-II", "PT-210", "Xprinter", "GOOJPRT"…) | **Bluetooth – paired**. Pair it first in Android Settings → Bluetooth (PIN is usually `0000` or `1234`), then come back and pick it from the list. |
| Bluetooth printer that does **not** appear in Android's pairing list, or any Bluetooth printer on **iPhone** | **Bluetooth** → *Find printer* |
| USB printer + OTG adapter (Android) | **USB cable** |
| WiFi/LAN printer | **WiFi / network** – type the IP address from its self-test page (hold the feed button while switching it on), port `9100` |
| AirPrint / any printer with a print-service app | **Phone's print screen** |
| No printer yet | **No printer – show on screen** |

Then:

1. Choose **58 mm** or **80 mm** paper.
2. Tap **Print test slip**. The app asks *"Did the paper cut by itself?"* – answer, and it remembers:
   - **Cuts itself** → slips come out one after another.
   - **Tear off** → the app pauses between slips (default 2 s + printing time) so the cashier can tear each one off. A *"Print next now"* button skips the wait.
3. If something is wrong:
   - **Nothing comes out** → printer on? paper shiny side out? Try the other Bluetooth option. Switch the printer off and on.
   - **Strange letters / half slips** → *Bluetooth speed: Slow*, or *Print as: Picture*.
   - **Last line stays inside the printer** → more *Blank lines after each slip*.
   - **The small developer line wraps onto two lines** → that printer has no small font; it still works. You can shorten the lines in `src/config/developer.ts`.
4. Unknown BLE printer that doesn't print at all? Install **nRF Connect** (free) on the phone, connect to the printer and look for a service with a *WRITE* characteristic. Add that pair of IDs to the `KNOWN` list in `src/printing/ble.ts`.

## 8. How the slips work

Settings → Slips → **Slips for the kitchen**:

- **One per order** (default): one kitchen slip with everything; its big **TOKEN** number is the order number. It shows
  *PARCEL*, *TABLE 6* or *EAT HERE* in big letters, and the time.
- **Per stall**: one slip for each stall (Menu → Stalls, e.g. Kitchen and BBQ & Tandoor), each with the order's token.
- **Per product**: one slip per product, each stall counting its own tokens (the old fries-stall style).

- **Customer bill ON** (default): one extra *Customer copy* with the shop name, the **header text** (address, phone),
  the token, table, items, total, cash given and change, the **footer text** ("Shukriya! Phir zaroor aaiye.") and the
  developer credit. Header/footer: Settings → Slips → *Text on the bill*.
- **Tables** (Settings → Tables, default 12): the order screen shows table buttons for "Eat here" orders. 0 = no tables.
- **Fridge items OFF** (default): cold drinks are only listed on the bill, not sent to the kitchen.
- Numbers restart every day at the "new day" time (default 4 AM, so after-midnight sales count for the evening).
- **Undo** (10 s after printing; after that press and hold): if nothing came out, the order and its number are taken
  back; if slips came out, the order is marked cancelled so numbers never repeat.
- Settings → Slips → **See how the slips look** shows a sample with the current switches.

## 9. Online backup with Firebase (free) – already set up

The Firebase project is **hazrat-jee-resturant**; its web settings are in `.env` (they are not secret – the data is
protected by the rules and the shop code). Things to do once in the Firebase console
(<https://console.firebase.google.com> → hazrat-jee-resturant), staying on the free **Spark** plan:

1. **Build → Authentication → Get started → Sign-in method → Anonymous → Enable.**
   (Anonymous = no accounts, no emails. Each device gets an invisible ID.)
2. **Build → Firestore Database → Create database** → location `asia-south1 (Mumbai)` → *production mode*.
3. Firestore → **Rules** tab → paste the contents of `firebase/firestore.rules` → **Publish**.

Then in the app: **Settings → Backup → Online backup ON** on the main device (the website). It shows a **shop code**
like `PK7Q-M3XD-9TWA-HF2C`. On the phone choose **Link to my shop** and type that code (needs internet once).

How it works: everything saves on the device first and gets a "not uploaded yet" mark. When there's internet the app
downloads newer changes, then uploads the marked records (newest change wins). Free limits (50,000 reads and 20,000
writes per day) are far more than a restaurant uses (≈ 1 write per order).

Without the online backup the app works fully; **Settings → Backup → Save backup file** makes one file with menu,
photos and all sales (keep it on Google Drive / WhatsApp).

> If you restrict the API key in Google Cloud, allow these sites: `https://localhost`, `capacitor://localhost`,
> `http://localhost` and `https://hazrat-jee-resturant.web.app`.

## 10. Things only you (the developer) can change

| What | Where |
|---|---|
| **Your credit on the slips** (name, company, phone, email, where it prints) | `src/config/developer.ts` → `DEVELOPER_CREDIT` |
| About card in Settings | `src/config/developer.ts` → `DEVELOPER_ABOUT` |
| **PIN reset code** (owner taps *Forgot PIN?* and calls you) | `src/config/developer.ts` → `PIN_RESET_CODE` – **change it before giving the app out** |
| App name and package ID (`com.mjttech.hazratjee`; change once, before any store) | `capacitor.config.ts`, then `npx cap sync` |
| App icon / splash | edit `assets/*.svg`, then `npm install --no-save sharp && node scripts/make-icons.mjs` |
| Starting settings and sample menu | `src/core/seed.ts` |

The owner can change in the app: menu, prices, photos (camera or gallery), stalls, choices, sold-out, shop name, colours, the slip switches, tables, bill text, payment methods, day start, printer, token start per device, and his PIN.

## 11. Code map

```
src/
  config/developer.ts   your credit + PIN reset code (code-only settings)
  core/                 the rules, no screens – tested by `npm test`
    types.ts            shapes of all data
    cart.ts             the order being taken
    slips.ts            which slips print, their tokens, and every printed line
    reports.ts          sales numbers
    numbers.ts          token numbers on several devices (website 1…, phone 501…)
    pin.ts  time.ts  money.ts  ids.ts  seed.ts
  data/                 the database on the phone
    store.ts            one interface…
    sqliteStore.ts      …SQLite on Android/iPhone
    webStore.ts         …IndexedDB on the website
    repo.ts             everyday jobs: menu, placing orders, token numbers, undo
    photos.ts           camera / gallery / storing photos on the phone
    backup.ts           backup file save / restore
    devices.ts          this device: id, name, its block of token numbers
  sync/                 the Firebase online backup (firebase.ts, sync.ts)
  printing/
    encode.ts           slip → ESC/POS printer bytes (text mode)
    raster.ts           slip → picture (picture mode)
    slipHtml.ts         slip → web page (phone/browser print screen)
    ble.ts              Bluetooth LE printers
    nativePlugin.ts     the app's own native plugin (classic BT, USB, WiFi, print screen)
    printer.ts          prints an order: slip by slip, cut or tear-off pause
  state/app.ts          the app's memory and actions (zustand)
  ui/                   screens (React) and styles.css
plugins/pos-printer/    native code of the printer plugin
  android/…/PosPrinterPlugin.java, ClassicPrinter.java, UsbPrinter.java
  ios/Sources/…/PosPrinterPlugin.swift
android/  ios/          the native app projects (made by Capacitor)
firebase/firestore.rules
```

## 12. Commands

| Command | Does |
|---|---|
| `npm run dev` | app in the browser **and** on every connected Android phone/emulator, live reload |
| `npm run dev:web` | app in the browser only |
| `npm test` | checks the slip, token, money and printer-byte rules |
| `npm run typecheck` | checks the code for mistakes |
| `npm run build` | finished website in `dist/` |
| `npm run deploy` | build + publish the website (after `npx firebase-tools login`) |
| `npm run android` | build + open Android Studio |
| `npm run ios` | build + open Xcode (Mac) |
| `npx cap sync` | copy the latest build into both apps |

## 13. If something goes wrong

- **`npm install` fails** → check `node -v` is 22+. Delete `node_modules` and try again.
- **Android Studio: "SDK location not found"** → open the `android` folder once in Android Studio; it creates `local.properties`.
- **Gradle asks for Java** → Android Studio's own Java is fine: File → Settings → Build Tools → Gradle → Gradle JDK → *jbr-21*.
- **App shows an old version** → run `npm run build` and `npx cap sync android` again before pressing ▶.
- **App shows "Webpage not available" / localhost** → it was last opened by `npm run dev`. Start `npm run dev` again, or run `npm run build` and `npx cap sync android` and press ▶ for a normal install.
- **Bluetooth list is empty** → turn on Bluetooth *and* allow "Nearby devices" for the app (Android 12+). On Android 11 and older, Location must be on for Bluetooth scanning (Android's rule).
- **Lost the owner PIN** → *Forgot PIN?* → your reset code.
