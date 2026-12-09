# Control plan – renting the POS apps month by month

How MJT Technologies gives the salon (and every later shop) the app, gets paid every month, and stays in control.
The code for all of this is already in the app: `src/core/licence.ts`, `src/data/licence.ts`,
`src/config/licence.ts` and the code maker `scripts/licence.mjs`.

---

## 1. The idea in one minute

- The shop can **download the app for free**. Without a code it is a **demo**:
  - it works for **7 days**, takes at most **15 customers a day**, and
  - prints **"DEMO - NOT FOR BUSINESS"** on every slip and bill.

  It's good for showing the app off and useless for running the salon.
- When he pays, you send him a **licence code** on WhatsApp. He pastes it into the app under **Settings → Licence**, and everything unlocks **until a date** (normally one month).
- Every month he pays and you send a new code. If he doesn't pay:
  - after the date he gets **3 days of grace** with a red "please pay" bar;
  - then the app **locks**. His data stays safe, and he can still save a backup file.
- Only **you** can make codes. They are signed with your **private key**, which stays on your Mac.
  - The app contains only the **public key**, which can check a code but can't make one.
  - Nobody can write or change a code, even with the source code. Changing one letter breaks it.
- **Optional (recommended once you have 3+ shops):** put each shop's newest code online. The app then checks every 6 hours when it has internet, so renewals arrive by themselves, and you can **switch a shop off early** (for a dispute, a cancelled contract or a bounced payment).

---

## 2. Your private key (the most important file)

| | |
|---|---|
| What | `private.pem` – makes licence codes |
| Where | On your Mac: `~/Work/Apps/.mjt-licence/private.pem` (next to the project folders) or `~/.mjt-licence/private.pem` |
| Backup | **Two offline copies**: a USB stick at home + your password manager (as a secure note). Not Google Drive, not WhatsApp, not e-mail, not GitHub. |
| If it leaks | Anyone could make codes. Run `npm run licence -- keygen --force` → paste the new public key into `src/config/licence.ts` → build → give every shop the new app + a new code. |
| If you lose it | Same steps as a leak. Existing codes keep working until their date. |

`.gitignore` blocks `*.pem`, so it can't be committed by mistake. Never copy it into a project folder.

---

## 3. Your monthly routine (5 minutes per shop)

1. The shop pays (JazzCash / Easypaisa / bank / cash). Note it in your **customer sheet** (section 7).
2. On your Mac, in the project folder:
   ```
   npm run licence -- issue --id SONU-01 --name "Sonu Hair Salon" --months 1
   ```
   It prints the code **and a ready WhatsApp message**. Copy it and send it to the owner.
3. He opens **Settings → Licence**, pastes it and taps **Activate**. Done until next month.

**Tip:** make the code run to a fixed day each month, e.g. the 5th: `--until 2027-02-05`. Send it 2–3 days before the old one ends. The app warns him 5 days before the end ("Licence ends in 4 days – renew").

**Licence ids:** one per shop, never reused: `SONU-01`, `HJ-01`, `PK-01`… A second branch of the same owner gets its own id (`SONU-02`).

---

## 4. Every case, and what to do

| Situation | What happens in the app | What you do |
|---|---|---|
| **New shop wants to try** | Demo: 7 days, 15 customers/day, DEMO on slips | Install the APK / open the website. Nothing else. |
| **Wants a longer trial** | – | `issue --id SONU-01 --name "Sonu Hair Salon" --days 14 --plan demo` (still DEMO-stamped, no grace) |
| **Pays the first month** | Unlocks, DEMO stamp gone, slips print the licensed name | `issue … --months 1` and send the code |
| **Pays on time every month** | Keeps working | New code each month (or automatic, with the online feed) |
| **Pays late (1–3 days)** | Red bar "Licence ended – locks in N days. Please pay." | Remind him on WhatsApp. When he pays, send the code; it unlocks at once. |
| **Doesn't pay** | Locks 3 days after the date. Data safe, backup file still possible | Nothing. The lock happens by itself, even with no internet. |
| **Pays after the lock** | Unlocks as soon as he enters the new code | Send the code. Data is all still there. |
| **Cancels / you stop working with him** | Locks on its own at the end of the paid period | Nothing, or switch it off early with `revoke` (needs the online feed, or he must enter the revoke code). |
| **Dispute / bounced payment / misuse** | Switched off: "This app has been switched off" | `revoke --id SONU-01 --name "Sonu Hair Salon" --out <feed folder>` and publish the feed (section 5). It locks at the next online check (≤ 6 h). |
| **He sets the phone's date back to dodge the expiry** | Locks: "Your phone's date and time are wrong" | Nothing. The app remembers the latest time it has seen and checks the internet time when online. |
| **He re-enters an old code** | Refused: "This is an old code" | Nothing. A code can only be replaced by a newer one. |
| **He shares his code with another salon** | Works, but every slip prints **"SONU HAIR SALON"** (the name inside the code) | Usually stops it by itself. If needed, revoke and issue a new id. |
| **He copies the APK to a friend** | The friend gets the demo | Nothing. A new customer for you. |
| **He reinstalls to restart the demo** | The demo starts again, but it's still DEMO-stamped with 15/day | Nothing. It's useless for real business anyway. |
| **Phone lost / new phone** | – | Install the app, **Settings → Backup → Restore** his backup file (or link with the online backup), then enter the same code. Codes aren't tied to one phone. |
| **Second device in the same salon** | The same code works on both | Decide your price: e.g. +Rs 500/month per extra device. Track it in your sheet. |
| **Yearly payment** | – | `issue … --months 12 --plan yearly` (give 1–2 months free as a discount) |
| **Buys the app outright** | Never expires | `issue … --plan lifetime` (price it at about 18–24 months of rent) |
| **Price change** | – | Just charge the new amount for the next code. |
| **He forgets the owner PIN** | – | Give him the PIN reset code from `src/config/developer.ts` (change it before giving the app out). |
| **New app version** | – | Push to GitHub, and the APK lands on Releases. Send him the link. Data stays. (Later: Play Store, see section 8.) |

---

## 5. Optional: the online licence feed (renew and switch off remotely)

The app can fetch its newest code from any **https** address, set once in `.env`:

```
VITE_LICENCE_URL=https://mjt-licences.web.app/l/{id}.txt
```

`{id}` becomes the licence id (e.g. `SONU-01`). The codes are signed, so the files can be public: nobody can change them, and they only show a shop name and a date.

**One-time setup (free, ~15 minutes):**

1. Create a **new Firebase project** `mjt-licences` (free Spark plan). It's yours only and is separate from the shops' data projects.
2. On your Mac, make a folder `~/Work/Apps/mjt-licences` with this `firebase.json`:
   ```json
   {
     "hosting": {
       "public": "public",
       "headers": [{
         "source": "/l/**",
         "headers": [
           { "key": "Access-Control-Allow-Origin", "value": "*" },
           { "key": "Cache-Control", "value": "no-store" }
         ]
       }]
     }
   }
   ```
3. `npx firebase-tools login` (once), then `npx firebase-tools use --add` and pick `mjt-licences`.
4. Put `VITE_LICENCE_URL=https://mjt-licences.web.app/l/{id}.txt` in the salon app's `.env`, commit and push. Shops need this new build once.

**From then on**, renewing or switching off is one line plus a publish:

```
npm run licence -- issue  --id SONU-01 --name "Sonu Hair Salon" --months 1 --out ~/Work/Apps/mjt-licences/public/l
npm run licence -- revoke --id SONU-01 --name "Sonu Hair Salon"            --out ~/Work/Apps/mjt-licences/public/l
cd ~/Work/Apps/mjt-licences && npx firebase-tools deploy --only hosting
```

The app checks every 6 hours, whenever the internet comes back, and when the owner taps **Settings → Licence → Check for a new code**. **The very first code is still entered by hand**, because that's how the app learns its licence id.

**Without internet** the app keeps working until the date in its code. The feed only adds early switch-off and automatic renewals. It never locks a shop just for being offline.

---

## 6. What the owner sees

| Where | What |
|---|---|
| Order screen, top | Demo: `DEMO · 5 days left · 3/15 orders today [Activate]`. Last 5 days of a paid licence: `Licence ends in 2 days – renew`. Grace: red bar. |
| Settings → Licence | Status, licence id, plan, the paste box, a WhatsApp button to you (it pre-fills "I need a licence code for …"). |
| Lock screen | Why it's locked, the paste box, the WhatsApp button, and **"Save a backup file of my data"**. Nothing else works until a code is entered. |
| Slips | Demo: `** DEMO - NOT FOR BUSINESS **` at the top and bottom. Licensed: the licensed salon name. |

**Data is never held hostage.** That's fair to the customer, and it keeps you out of trouble if there's ever a dispute: the shop's sales and services belong to the shop.

---

## 7. Your admin sheet (Google Sheets / Excel)

One row per shop:

| Licence id | Shop | Owner | Phone | Plan | Devices | Price/month | Paid until | Last payment | Method | Notes |
|---|---|---|---|---|---|---|---|---|---|---|
| SONU-01 | Sonu Hair Salon | … | 03xx… | monthly | 1 | Rs … | 2027-01-05 | 2026-12-06 | JazzCash | demo 6–13 Dec |

Sort by **Paid until** every Monday and send reminders to anyone ending in the next 7 days.

---

## 8. Making it stronger later (when you have more shops)

1. **Online feed** (section 5): early switch-off plus automatic renewals.
2. **Play Store** (one-time US$25): an unlisted / closed-testing app means automatic updates and no "unknown sources". It also makes the APK harder to tamper with.
3. **Code shrinking (R8) in release builds**: makes it much harder to pull the licence check out of the APK. A skilled person *could* still crack any offline app; for salons and food stalls the real protection is the DEMO stamp, the licensed name on every slip, your support, and a written agreement.
4. **One device per code** (if code sharing ever becomes a problem): the app sends its device id with the online check, and the feed lists the allowed devices.
5. **Admin page**: a small private web page that runs the `issue` / `revoke` / publish steps for you and lists all shops with their dates.
6. **Payments**: put your JazzCash / Easypaisa / Raast QR on the WhatsApp reminder. Later, a payment link that creates the code automatically.

---

## 9. A simple written agreement (one page, both sign)

- Monthly fee, the due day, and that the app locks 3 days after an unpaid due date.
- What's included: the app, updates, phone/WhatsApp support hours, setup and training. Hardware is separate (or in the package price).
- **The shop's data belongs to the shop.** It can always save a backup file. You don't sell or share it.
- No refunds for part months. Either side can stop at the end of a paid month.
- The app may not be copied, resold or modified.

---

## 10. Pricing (a starting point – check what local POS sellers charge)

| Package | What | Suggested |
|---|---|---|
| Demo | 7 days, DEMO-stamped | Free |
| Monthly | App + updates + WhatsApp support, 1 device | Rs 2,000 – 3,500 / month |
| Extra device | Second phone / counter PC | + Rs 500 – 1,000 / month |
| Setup | Services and prices entered, printer set up, staff trained | Rs 3,000 – 8,000 once |
| Yearly | 12 months for the price of 10 | – |
| With hardware | Handheld POS with printer (e.g. Sunmi V2s) or phone + 58 mm printer, set up and ready | Hardware cost + 15–25 %, or spread over the monthly fee with a 12-month contract |

These are guesses to test, not market data. Ask 2–3 local POS sellers what they charge, and set your price a little under theirs with better support.
