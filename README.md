# Hazrat Jee POS

Orders, kitchen tokens, bills with the logo, **day menu**, **udhar (khata)**, **stock**, **profit** and **sales** for **Hazrat Jee Foods**.
One React codebase: the website (installs like an app on a laptop), Android (phones and the Fire HD 8 tablet) and iPhone. Works fully offline, syncs between devices when there is internet, prints on 58 / 80 mm thermal printers (Bluetooth, WiFi, USB or the print dialog), and **updates itself over WiFi** – no new APK for normal changes.

Software by **Vyranium** – Mujtaba · +92 315 3380250 · contact@vyranium.com · https://vyranium.com

App id: `vyr.pos.hazratjee` (Vyranium naming: vyr.<kind>.<name> – POS apps vyr.pos.*, later websites vyr.web.*). Before: `com.vyranium.hazratjee`, `com.mjttech.hazratjee` – each change is a new install; the shop data comes back by linking with the shop code.

## What's in it
- **Order:** takeaway / dine-in (tables) / delivery · sizes, spice, leave-outs · deals and platters show what's inside (and the kitchen slip prints it) · discounts · Cash / JazzCash / Easypaisa / Card / **Udhar** · search the menu.
- **Day menu:** a Day / Full menu switch. Biryani and pulao (and later halwa puri, chana, chai) only in the day; cold drinks, raita and salad on both. Follows the clock (8 AM – 4 PM by default), can be switched by hand, and the owner can lock the switch. *Settings → Day menu.*
- **Udhar (khata):** customers who take food on udhar (with a limit and a WhatsApp reminder), suppliers who give stock on udhar ("Stock came in → Pay later"), money received / paid, full history. *Sales → Udhar, Stock → Suppliers & udhar.*
- **Sales:** what was sold (compared with yesterday by this time), what you kept after food cost, cash that should be in the drawer, udhar given, rush hour, how customers paid, best sellers, **every order with its time**, plain tips. **More detail** adds the profit statement, day-by-day table, menu sections, cashiers, udhar totals, stock losses and expenses.
- **Stock:** in plain words – *Stock came in · Cooked a pot · Thrown away · Check & count*. Sales take stock out by themselves through recipes. *Stock → How it works* explains it to the shop in English and Urdu ([docs/STOCK-AND-PROFIT.md](docs/STOCK-AND-PROFIT.md)).
- **Bills:** the Hazrat Jee logo at the top (or the owner's own picture, or none), short and clean to save paper; kitchen slips without prices or logo. Each printer can switch the logo off. *Settings → Logo and bill look.*
- **Languages:** each device: English, Urdu or both. In Urdu the layout stays where it is and only the words change (bigger Nastaliq; numbers, phones and emails always read left to right).
- **Vyranium control:** signed licence / control codes (features, bill rules, locked settings, messages, scheduled changes, switch-off, PIN reset) – [docs/VYRANIUM-PLAN.md](docs/VYRANIUM-PLAN.md).
- **App updates over WiFi:** [docs/UPDATES.md](docs/UPDATES.md).

## Run it
```bash
npm install
npm run dev:web        # browser at http://localhost:5173
npm test               # money, slips, licence codes, stock, udhar, day menu
npm run build          # the website → dist/
npm run build:demo     # one-file demo with five weeks of sample data → dist-demo/index.html
npm run android        # build + open in Android Studio
npm run ios            # build + open in Xcode
npm run deploy         # website (+ app updates in .updates/) → Firebase Hosting
```

## Sync (Firebase project `hazrat-jee-resturant`)
The web config is in `.env`. Enable **Anonymous** sign-in and **Firestore**, deploy the rules once:
`npx -y firebase-tools deploy --only firestore:rules`. In the app: *Settings → Backup → Switch on* on the first device, then *Link with a shop code* on the others.

## Menu notes (from the cards and the board)
- Prices are the cards' prices. **No price yet → switched off** (set the price in Menu, then switch on): cold drinks 300 ml / 1 L / 1.5 L / Jumbo, water, Egg (Anda) Burger half/full, Maghaz, Daal Gurda, and the day menu (Chicken Biryani, Chicken Pulao, Halwa Puri, Chana, Chai).
- Rolls are the board's prices: Chicken 170, Malai 220, Beef 180, Seekh Kabab 150, Shami 80 (Mujtaba remembered chicken at 180 – check).
- Fries: Small Rs 50 and Regular Rs 100 (the board says 100; the 50 one is from memory).
- Zinger Burger Regular 350 / Large 400 (one item with two sizes). Broast 450 is set as a quarter.
- Platters appear twice: **Special Platter No. 1–3** (board: 1300 / 2000 / 3500) and **Single / 2 / 4 / 6 Person** (new card: 550 / 1200 / 2000 / 3500). Both are in – switch off the ones they don't sell.
- Deals use the cards' wording as "what's inside". For cost only: "half plate" = 2 seekh, "plate" = 4, small dip sauces are not counted.
- Stock prices and recipe amounts are samples until real purchases are entered and portions are weighed once.
