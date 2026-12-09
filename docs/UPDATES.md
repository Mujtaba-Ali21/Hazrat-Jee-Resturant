# App updates over WiFi (no new APK)

The app is a native shell (Bluetooth, USB, database) with the **web code** inside (every screen, slip and report).
Normal changes are web code, so they go out **over the internet**; a new APK is only needed when a native
plugin changes (rare – then the update says so on the device).

## How a shop gets it
- Every device looks for an update when it starts, every 30 minutes, when WiFi / internet comes back and when the app comes to the front.
- It downloads quietly. The new version starts **the next time the app is opened** (or *Restart now* on the bar / in *Settings → App updates*, only when no order is open).
- **Nothing is lost:** menu, orders, udhar, settings, printer and licence are in the device's database, not in the code.
- If a new version fails to start within 15 seconds, the device goes back to the last good one by itself.
- Only notices **signed with the Vyranium key** are accepted, and the download must match its SHA-256 – so nobody else can push code, not even someone who gets into the website.

## How Vyranium publishes one (on the Mac)
```bash
cd ~/Work/Apps/vyranium-admin
node vyr.mjs release --app ../GitHub/Hazrat-Jee-POS --note "Day menu fixes" --note-ur "دن کے مینو میں بہتری" --deploy
```
This bumps the version (2.0.0 → 2.0.1), builds, zips `dist/`, signs the notice and uploads both to
`https://hazrat-jee-resturant.web.app/updates/` (Firebase Hosting – run `npx firebase-tools login` once).

Options: `--version 2.1.0`, `--min 2.1.0` (needs at least that APK), `--shops HJ-01` (only some shops),
`--push HJ-01` (also through that shop's own sync), `--no-build`, `--base-url …` (another host).

`npm run deploy` (website) keeps the files in `.updates/`, so a website deploy never removes an update.

## Later: the Vyranium dashboard
The dashboard only has to do the same three things: upload the zip, sign the notice with the key, and write it to
the feed or to `shops/<code>/control/update`. Devices already report their app version to `devices` (heartbeat),
so the dashboard can show who is on which version.

## Note
Apple allows this for code that only changes the app's screens and logic (the shop's iPhones are sideloaded anyway).
On the website, updates already happen by themselves on every open.
