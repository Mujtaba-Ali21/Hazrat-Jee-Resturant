# Vyranium control plan – licences, renewals and remote control

How Vyranium (Mujtaba, +92 315 3380250, vyranium.com) gives every shop its app,
gets paid every month, and stays in control of all the shops: online **and** offline.
This replaces the old "MJT" plan. Crispy Bite is the first app on it; Zoom, Iqbal Nihari,
Sonu, Potato King and Hazrat Jee move to the same system when they get their next update.

---

## 1. The idea in one minute

- Every app holds Vyranium's **public key**. Only your **private key** (on your Mac) can make codes, and the app checks every code against the public key. Nobody can make or change a code, even with the source code.
- **One kind of code does everything.** A `VYR1.…` code can carry:
  - **the licence:** shop name, licence id, valid until, plan;
  - **features:** stock on or off, detailed insights, expenses, delivery, online sync, the most devices allowed;
  - **bill rules:** your credit lines and where they print, an extra line (an offer), a forced header or footer, parts to hide;
  - **locked settings:** things the shop can't change, such as its name or the bill footer;
  - **a message** on the shop's screen, in English and Urdu, until a date;
  - **a start time:** the change waits on the devices and switches on by itself at that moment, even with no internet;
  - **a switch-off** (revoke), or a **one-time owner PIN reset** that works for 48 hours.
- **A code reaches the shop by whichever happens first:**
  1. the owner **pastes** it (Settings → Licence), or pastes a whole WhatsApp message;
  2. the owner **taps a link**: `https://<app>/#vyr=CODE`;
  3. the shop's **sync** brings it. If one device got the code, every linked device gets it too, and `--push` puts it there straight from your Mac;
  4. the **online feed** (optional, a static file per shop).
- **The newest code always wins.** An older code is refused, so a switched-off shop can't go back to an old one, and a changed setting can't be undone by re-entering last month's code.
- **It's safe offline:**
  - The app remembers the latest time it has ever seen, from the clock, sync's server time and the feed's server time. Setting the phone's date back locks the app.
  - Scheduled changes use the same trusted time.

## 2. Your files (Mac only)

| What | Where | Rule |
|---|---|---|
| Private key | `~/Work/Apps/.vyranium-licence/private.pem` | Never in a repo, WhatsApp, e-mail or Drive. Keep two offline backups: a USB stick and your password manager. |
| Public key | `~/Work/Apps/.vyranium-licence/public.json` | Safe to share. It is pasted into every app's `src/config/licence.ts`. |
| Code maker | `~/Work/Apps/vyranium-admin/vyr.mjs` | Its own private repo. |
| Shop list | `~/Work/Apps/vyranium-admin/shops.json` | Every shop, its last code and history. Git ignores it. |

If the key leaks or is lost:
1. Run `node vyr.mjs keygen --force`.
2. Put the new public key in every app and release an update.
3. Send every shop a new code.

## 3. Everyday commands

```bash
cd ~/Work/Apps/vyranium-admin
node vyr.mjs add      --id CB-01 --name "Crispy Bite" --product vyr-food --phone 03183199305 --url https://crispy-bite.web.app
node vyr.mjs issue    --id CB-01 --months 1                       # first licence
node vyr.mjs renew    --id CB-01 --months 1 --push                # next month (continues from the old end date)
node vyr.mjs control  --id CB-01 --features inv=0 --push          # switch stock off, same expiry
node vyr.mjs control  --id CB-01 --ad "Free fries every Friday" --at "2027-01-01 09:00" --push
node vyr.mjs control  --id CB-01 --credit "Software by Vyranium | vyranium.com;Mujtaba | 0315-3380250" --credit-place customer
node vyr.mjs control  --id CB-01 --lock billFooter,nameEn         # shop can't change these
node vyr.mjs message  --id CB-01 --msg "Please pay by the 5th" --msg-ur "براہ کرم 5 تاریخ تک ادائیگی کریں" --msg-kind warn --msg-till 2027-01-05 --push
node vyr.mjs revoke   --id CB-01 --push                           # switch off
node vyr.mjs pinreset --id CB-01                                  # owner forgot the PIN
node vyr.mjs list                                                 # every shop, plan, days left, who is due
```

Each command prints the code and a ready **WhatsApp message**, with a tap-to-apply link when the shop has an app link.
- `renew` and `control` keep every control from the last code: you only type what changes.
- `--push` also puts the code in the shop's online sync. Fill `sync.shopCode`, `sync.apiKey` and `sync.projectId` for that shop in `shops.json` first.

### Feature switches (`--features`)

| Key | Meaning |
|---|---|
| `inv=0/1` | Stock tab, recipes and stock counts |
| `ins=1/2` | Insights: 1 = simple only, 2 = with "More detail" (profit statement, item profit, day table, cashiers, timeline) |
| `exp=0/1` | Expenses and net profit |
| `del=0/1` | Delivery orders |
| `sync=0/1` | Online sync / backup |
| `dev=N` | Most devices allowed (0 = no limit) – shown to the shop. Every device reports itself, so you can see it on the dashboard. |

### Bill rules
- `--credit "line;line"` (empty = none) and `--credit-place auto|every|customer|off`.
- `--ad "text"`, `--header "l1;l2"`, `--footer "l1;l2"`.
- `--hide time,cashier,orderNo,pay,header,footer`.

## 4. What happens in the shop

| Situation | What the shop sees | What you do |
|---|---|---|
| New install, no code | Demo: 7 days, 15 orders a day, "DEMO" on every slip | Nothing |
| Paid | Everything works and slips print the licensed name | `issue` / `renew` |
| 5 days before the end | "Licence ends in N days" | Renew early. The new period starts after the old end. |
| Ended | Red "pay now" bar, still working for the grace days (3; `--grace` changes it) | Remind |
| Grace over | Locked. Data is safe and a backup can still be saved. | Send the code when paid; it unlocks at once |
| Dispute or bounced payment | "Switched off by Vyranium" | `revoke --push` (arrives at the next sync, or when they enter it) |
| Phone date set back | "Your date and time are wrong", locked | Nothing |
| Old code re-entered | "This is an old code" | Nothing |
| Code shared with another shop | Their bills print the licensed name (Crispy Bite), and the code is refused if they already have their own licence | Nothing |
| Owner forgot PIN | – | `pinreset`, valid 48 h for that shop only (the fixed reset code is gone) |
| A change you scheduled | Settings → Licence shows "starts on …" | Nothing: it switches on by itself |

## 5. The dashboard (next step) – already prepared

Every device writes a small record into its shop's sync at most every 15 minutes:
- app version;
- licence id, plan, until, state;
- today's sales and orders;
- last seen.

The dashboard just lists `shops/<code>/devices` for every shop in `shops.json`. It shows:
- who is online;
- who is due;
- today's sales;
- each shop's version and number of devices.

The dashboard's buttons are the same commands as above: renew, switch off, message, change features or bill rules. It signs with your key on your Mac, so the dashboard runs locally (`vyranium-admin`), never on a public website.

**One Firebase project for all shops** (`vyranium-pos`):
- each shop's data lives under its own shop code;
- the dashboard needs one place to read;
- the free plan is enough for a few shops; past that, the pay-as-you-go plan costs very little.

## 6. Prices (your call)

A starting point: a monthly rent per shop, plus a small fee per extra device. Take yearly payments with 1–2 months free. "Lifetime" (`--plan lifetime`) only for a high one-time price.
