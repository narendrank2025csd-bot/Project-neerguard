import { getApps, initializeApp, applicationDefault, type App } from 'firebase-admin/app';
import { getAuth, type Auth } from 'firebase-admin/auth';
import type { AppEnv } from '../config/env.ts';

let adminApp: App | null = null;

/**
 * Lazy Firebase Admin initialization.
 * Never throws during server startup when FIREBASE_PROJECT_ID is unset,
 * allowing Stage 1–3 endpoints and offline tests to run without cloud setup.
 */
export function getFirebaseAdminAuth(env: AppEnv): Auth | null {
  if (!env.FIREBASE_PROJECT_ID) {
    return null;
  }

  if (!adminApp) {
    const existing = getApps();
    if (existing.length > 0) {
      adminApp = existing[0];
    } else {
      const hasAppCreds = Boolean(process.env.GOOGLE_APPLICATION_CREDENTIALS);
      adminApp = initializeApp({
        projectId: env.FIREBASE_PROJECT_ID,
        ...(hasAppCreds ? { credential: applicationDefault() } : {}),
      });
    }
  }

  return getAuth(adminApp);
}
