/**
 * Capacitor settings: how the React app is wrapped into the Android and iPhone apps.
 *
 * appId   – the unique package name. Can't be changed after publishing to a store.
 * appName – the name shown under the app icon.
 * webDir  – where `npm run build` puts the website; Capacitor copies it into the apps.
 */
import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.vyranium.hazratjee',
  appName: 'Hazrat Jee',
  webDir: 'dist',
  android: {
    // Lets the app talk to WiFi printers on the local network (plain TCP, no https).
    allowMixedContent: true,
  },
  plugins: {
    // Android: let the web page draw behind the status bar and give us the
    // safe-area sizes as CSS variables (--safe-area-inset-top etc.).
    SystemBars: {
      insetsHandling: 'css',
      initialViewportFitValueHint: 'cover',
    },
    SplashScreen: {
      launchShowDuration: 0,
    },
    BluetoothLe: {
      displayStrings: {
        scanning: 'Looking for printers...',
        cancel: 'Cancel',
        availableDevices: 'Printers nearby',
        noDeviceFound: 'No printer found',
      },
    },
    // App updates over the internet (see src/data/updates.ts). Vyranium decides when –
    // the plugin only installs bundles our own code has checked. No Capgo cloud, no stats.
    CapacitorUpdater: {
      autoUpdate: false,
      updateUrl: '',
      statsUrl: '',
      channelUrl: '',
      appReadyTimeout: 15000,
      resetWhenUpdate: true,
      autoDeleteFailed: true,
      autoDeletePrevious: true,
    },
    CapacitorSQLite: {
      iosDatabaseLocation: 'Library/CapacitorDatabase',
      iosIsEncryption: false,
      androidIsEncryption: false,
    },
  },
};

export default config;
