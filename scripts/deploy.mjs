/**
 * npm run deploy – build the website and publish it to Firebase Hosting, together
 * with the app updates in .updates/ (made by `node vyr.mjs release`), so a website
 * deploy never removes the update files the phones download.
 */
import { execSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

execSync('npm run build', { stdio: 'inherit' });
const out = '.updates';
if (existsSync(out)) {
  mkdirSync(join('dist', 'updates'), { recursive: true });
  const zips = readdirSync(out).filter((f) => f.endsWith('.zip')).sort((a, b) => statSync(join(out, b)).mtimeMs - statSync(join(out, a)).mtimeMs).slice(0, 2);
  for (const f of [...zips, 'latest.txt'].filter((f) => existsSync(join(out, f)))) copyFileSync(join(out, f), join('dist', 'updates', f));
}
execSync('npx -y firebase-tools deploy --only hosting', { stdio: 'inherit' });
