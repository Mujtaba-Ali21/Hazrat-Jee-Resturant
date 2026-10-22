/**
 * One command for everything while you work on the app:
 *
 *   npm run dev
 *
 *  • Starts the website with live reload (http://localhost:5173), like before.
 *  • Finds every Android phone or emulator that adb can see (USB, WiFi debugging
 *    or emulator), installs the app there and opens it in "live reload" mode:
 *    the app loads the code straight from this computer, so every save shows
 *    up on the phone at once, just like in the browser.
 *  • Keeps watching: start an emulator or plug in a phone later and the app
 *    opens there too.
 *  • No phone and no emulator? Then it's just the website, nothing else changes.
 *
 * Press Ctrl+C to stop. The app on the phone then needs `npm run build` +
 * `npx cap sync android` before it works without this computer again
 * (this script also undoes its change to the Android project when it stops).
 *
 * Only the website part:  npm run dev:web
 * Changed native code (a new Capacitor plugin, files in android/ or
 * plugins/pos-printer/)? Stop and start `npm run dev` again – it rebuilds the app.
 */
import { execFile, spawn } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { createServer } from 'vite';

const run = promisify(execFile);
const root = fileURLToPath(new URL('..', import.meta.url));
const isWin = process.platform === 'win32';
const androidDir = join(root, 'android');
const assetsConfig = join(androidDir, 'app/src/main/assets/capacitor.config.json');
const apk = join(androidDir, 'app/build/outputs/apk/debug/app-debug.apk');
const POLL_MS = 3000;

const say = (msg) => console.log(`\x1b[33m[android]\x1b[0m ${msg}`);

/* ── 1. The website ── */
const server = await createServer({ root });
await server.listen();
server.printUrls();
server.bindCLIShortcuts({ print: true });
const port = Number(new URL(server.resolvedUrls.local[0]).port);

/* ── 2. Android ── */
const adb = findAdb();
if (!adb) {
  say('adb not found (install Android Studio) – website only.');
} else {
  watchDevices();
}

function findAdb() {
  const exe = isWin ? 'adb.exe' : 'adb';
  const sdk =
    process.env.ANDROID_HOME ??
    process.env.ANDROID_SDK_ROOT ??
    (isWin ? join(process.env.LOCALAPPDATA ?? '', 'Android/Sdk') : process.platform === 'darwin' ? join(homedir(), 'Library/Android/sdk') : join(homedir(), 'Android/Sdk'));
  const fromSdk = join(sdk, 'platform-tools', exe);
  return existsSync(fromSdk) ? fromSdk : 'adb'; // fall back to adb on the PATH
}

async function listDevices() {
  try {
    const { stdout } = await run(adb, ['devices']);
    return stdout
      .split('\n')
      .slice(1)
      .map((l) => l.trim().split(/\s+/))
      .filter(([serial, state]) => serial && state)
      .map(([serial, state]) => ({ serial, state }));
  } catch {
    return null; // adb missing or broken
  }
}

/** Device serials the app is open on right now, and ones we already warned about. */
const live = new Set();
const warned = new Set();
let appReady = null; // Promise<boolean>: the APK is built with live reload switched on
let queue = Promise.resolve();

async function watchDevices() {
  const first = await listDevices();
  if (first === null) return say('adb not found (install Android Studio) – website only.');
  if (!first.some((d) => d.state === 'device')) say('No phone or emulator yet – start one any time and the app opens there.');
  const check = async () => {
    const devices = (await listDevices()) ?? [];
    const seen = new Set(devices.map((d) => d.serial));
    for (const s of [...live]) if (!seen.has(s)) live.delete(s); // unplugged / emulator closed
    for (const { serial, state } of devices) {
      if (state === 'unauthorized' && !warned.has(serial)) {
        warned.add(serial);
        say(`${serial}: tap "Allow USB debugging" on the phone.`);
      }
      if (state === 'device' && !live.has(serial)) {
        live.add(serial);
        queue = queue.then(() => openOn(serial)); // one at a time
      }
    }
  };
  await check();
  setInterval(check, POLL_MS).unref();
}

async function openOn(serial) {
  if (!(await (appReady ??= buildApp()))) return;
  try {
    // The phone's "localhost:<port>" now reaches this computer (works over USB, WiFi debugging and emulators).
    await run(adb, ['-s', serial, 'reverse', `tcp:${port}`, `tcp:${port}`]);
    say(`${serial}: installing…`);
    await run(adb, ['-s', serial, 'install', '-r', apk], { maxBuffer: 1 << 20 });
    const { appId } = JSON.parse(readFileSync(assetsConfig, 'utf8'));
    await run(adb, ['-s', serial, 'shell', 'am', 'start', '-S', '-n', `${appId}/.MainActivity`]);
    say(`${serial}: app open with live reload ✓`);
  } catch (e) {
    live.delete(serial); // try again on the next check
    say(`${serial}: could not open the app – ${firstLine(e)}`);
  }
}

/** Copy the latest plugins into the Android project, switch on live reload and build the APK once. */
async function buildApp() {
  try {
    if (!existsSync(join(root, 'dist', 'index.html'))) {
      say('First time: making the web files…');
      await node('node_modules/vite/bin/vite.js', ['build', '--logLevel', 'warn']);
    }
    await node('node_modules/@capacitor/cli/bin/capacitor', ['sync', 'android']);
    const config = JSON.parse(readFileSync(assetsConfig, 'utf8'));
    config.server = { ...config.server, url: `http://localhost:${port}`, cleartext: true };
    writeFileSync(assetsConfig, JSON.stringify(config, null, '\t'));
    say('Building the app (the first time takes a minute or two)…');
    await gradle(['assembleDebug', '--console=plain', '-q']);
    return true;
  } catch (e) {
    say(`Build failed – website only.\n${e.output ?? firstLine(e)}`);
    return false;
  }
}

/** Put the Android project back the way `cap sync` left it, so a normal build doesn't load from this computer. */
function undoLiveReload() {
  try {
    const config = JSON.parse(readFileSync(assetsConfig, 'utf8'));
    if (config.server?.url?.startsWith('http://localhost:')) {
      delete config.server;
      writeFileSync(assetsConfig, JSON.stringify(config, null, '\t'));
    }
  } catch {
    /* nothing to undo */
  }
}
process.on('exit', undoLiveReload);
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, () => process.exit(0));

/** Run a tool from node_modules with this same Node (no shell, so it works the same on every system). */
function node(script, args, env = {}) {
  return spawnQuiet(process.execPath, [join(root, script), ...args], { cwd: root, env: { ...process.env, ...env } });
}

function gradle(args) {
  // Capacitor 8 needs Java 21. Android Studio ships one, so use it when it's there.
  const jbr = [
    'C:/Program Files/Android/Android Studio/jbr',
    '/Applications/Android Studio.app/Contents/jbr/Contents/Home',
    '/opt/android-studio/jbr',
  ].find((p) => existsSync(p));
  const env = { ...process.env, ...(jbr ? { JAVA_HOME: jbr } : {}) };
  delete env.NoDefaultCurrentDirectoryInExePath;
  // Windows can only start .bat files through cmd.exe.
  const [cmd, pre] = isWin ? [process.env.ComSpec ?? 'cmd.exe', ['/d', '/c', 'gradlew.bat']] : [join(androidDir, 'gradlew'), []];
  return spawnQuiet(cmd, [...pre, ...args], { cwd: androidDir, env });
}

/** Run a command without filling the screen; show its output only if it fails. */
function spawnQuiet(cmd, args, opts) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, opts);
    let output = '';
    child.stdout.on('data', (d) => (output += d));
    child.stderr.on('data', (d) => (output += d));
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) return resolve();
      const err = new Error(`${cmd} ${args.join(' ')} failed`);
      err.output = output.split('\n').slice(-25).join('\n');
      reject(err);
    });
  });
}

function firstLine(e) {
  return String(e?.stderr || e?.message || e).trim().split('\n')[0];
}
