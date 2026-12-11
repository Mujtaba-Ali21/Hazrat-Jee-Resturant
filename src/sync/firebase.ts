/**
 * Connection to Firebase (the free online backup).
 *
 * The Firebase settings come from the file `.env` in the project folder
 * (copy `.env.example` to `.env` and paste your project's values – see README).
 * If `.env` is missing, the app simply works without the online backup.
 *
 * Only Firestore (the database) and anonymous sign-in are used. Both are free
 * on the Spark plan. Cloud Storage is NOT used (it needs a paid plan) –
 * photos stay on the phone.
 *
 * Firebase is loaded only when the online backup is switched on, so the app
 * starts just as fast without it.
 */
import type { Firestore } from 'firebase/firestore';
import { isNative } from '../platform/device';

const config = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY as string | undefined,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID as string | undefined,
  appId: import.meta.env.VITE_FIREBASE_APP_ID as string | undefined,
};

/** true when this build has Firebase settings. */
export const firebaseConfigured = Boolean(config.apiKey && config.projectId && config.appId);

export type FirestoreModule = typeof import('firebase/firestore');

let connecting: Promise<{ db: Firestore; fs: FirestoreModule }> | null = null;

/** Connect (once) and sign in anonymously. Anonymous = no account, no email, nothing to remember. */
export function connectFirebase(): Promise<{ db: Firestore; fs: FirestoreModule }> {
  if (!firebaseConfigured) return Promise.reject(new Error('Online backup is not set up in this build (no .env file).'));
  if (!connecting) {
    connecting = (async () => {
      const [{ initializeApp }, auth, fs] = await Promise.all([
        import('firebase/app'),
        import('firebase/auth'),
        import('firebase/firestore'),
      ]);
      const app = initializeApp(config as Required<typeof config>);
      // initializeAuth (instead of getAuth) avoids the pop-up/redirect helpers,
      // which don't work inside the phone apps and aren't needed for anonymous sign-in.
      const a = auth.initializeAuth(app, { persistence: [auth.indexedDBLocalPersistence, auth.browserLocalPersistence] });
      await a.authStateReady();
      if (!a.currentUser) await auth.signInAnonymously(a);
      const db = fs.initializeFirestore(app, {
        // The phone already keeps everything in its own database, so Firebase
        // doesn't need its own offline copy.
        localCache: fs.memoryLocalCache(),
        ignoreUndefinedProperties: true,
        // Website: plain request/answer instead of a streaming connection. Some networks and
        // browsers hold streamed answers back, and then every download "timed out" for ever
        // (seen when linking the website to a shop). The phone apps stream fine.
        ...(isNative ? {} : { experimentalForceLongPolling: true }),
      });
      return { db, fs };
    })().catch((e) => {
      connecting = null; // try again next time
      throw e;
    });
  }
  return connecting;
}
