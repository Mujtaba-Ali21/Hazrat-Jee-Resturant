/**
 * The starting point. Loads the fonts and styles, and draws the app into <div id="root">.
 */
import '@fontsource-variable/figtree';
import '@fontsource-variable/noto-nastaliq-urdu';
import '@fontsource-variable/jetbrains-mono';
import '@fontsource/young-serif'; // big numbers and the shop name
import './ui/styles.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { isNative } from './platform/device';
import { App } from './ui/App';
import { startViewport } from './ui/viewport';

startViewport();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// Website only: install the "offline helper" (service worker) so the site opens
// without internet and can be added to the home screen. The phone apps don't need it.
if (!import.meta.env.VITE_DEMO && !isNative && import.meta.env.PROD && 'serviceWorker' in navigator) {
  import('virtual:pwa-register').then(({ registerSW }) => registerSW({ immediate: true })).catch(() => {});
}
