import { getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  getAuth,
  inMemoryPersistence,
  setPersistence,
  type Auth,
} from 'firebase/auth';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY as string | undefined,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID as string | undefined,
  appId: import.meta.env.VITE_FIREBASE_APP_ID as string | undefined,
};

export function isFirebaseClientConfigured(): boolean {
  return Boolean(
    firebaseConfig.apiKey &&
      firebaseConfig.authDomain &&
      firebaseConfig.projectId &&
      firebaseConfig.appId,
  );
}

let appInstance: FirebaseApp | null = null;
let authInstance: Auth | null = null;
let persistencePromise: Promise<void> | null = null;

/**
 * Lazy Firebase Client Auth initializer.
 * Explicitly configures `inMemoryPersistence` so ID tokens and refresh tokens
 * are never written to `localStorage` or `sessionStorage`.
 */
export async function getFirebaseClientAuth(): Promise<Auth | null> {
  if (!isFirebaseClientConfigured()) {
    return null;
  }

  if (!appInstance) {
    appInstance = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
  }
  if (!authInstance) {
    authInstance = getAuth(appInstance);
  }
  if (!persistencePromise) {
    persistencePromise = setPersistence(authInstance, inMemoryPersistence);
  }
  await persistencePromise;
  return authInstance;
}
