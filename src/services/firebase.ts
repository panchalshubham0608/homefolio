import { getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  getAuth,
  type Auth,
} from 'firebase/auth';
import {
  initializeFirestore,
  memoryLocalCache,
  type Firestore,
} from 'firebase/firestore';
import { getFirebaseConfig, isFirebaseEnvConfigured } from '../config/firebaseEnv';

/**
 * Firebase singleton initialization (Auth + Cloud Firestore).
 *
 * Security notes:
 * - Config is loaded exclusively from `VITE_FIREBASE_*` env vars (no hardcoded fallbacks).
 * - Firestore explicitly uses `memoryLocalCache()` so sensitive household financial records
 *   are NOT cached in IndexedDB for offline access (PRD Section 7).
 * - Auth relies on the official Firebase Authentication SDK; we never manually persist
 *   session or ID tokens in localStorage or sessionStorage.
 * - TODO(security): Enable Firebase App Check (reCAPTCHA Enterprise) and configure
 *   HTTP referrer restrictions on the Firebase Web API key before production launch.
 * - TODO(security): If stricter token isolation against XSS is required later, consider
 *   minting HttpOnly/Secure/SameSite session cookies via a Backend-for-Frontend (BFF).
 */

let appInstance: FirebaseApp | null = null;
let authInstance: Auth | null = null;
let dbInstance: Firestore | null = null;
let providerInstance: GoogleAuthProvider | null = null;

export function getFirebaseServices(): {
  app: FirebaseApp;
  auth: Auth;
  db: Firestore;
  googleProvider: GoogleAuthProvider;
} {
  if (!isFirebaseEnvConfigured()) {
    throw new Error(
      'Firebase configuration is missing. Copy .env.example to .env.local and provide your VITE_FIREBASE_* values.'
    );
  }

  if (!appInstance) {
    appInstance = getApps().length > 0 ? getApps()[0] : initializeApp(getFirebaseConfig());
  }
  if (!authInstance) {
    authInstance = getAuth(appInstance);
  }
  if (!dbInstance) {
    dbInstance = initializeFirestore(appInstance, {
      localCache: memoryLocalCache(),
      ignoreUndefinedProperties: true,
    });
  }
  if (!providerInstance) {
    providerInstance = new GoogleAuthProvider();
    providerInstance.setCustomParameters({ prompt: 'select_account' });
  }

  return {
    app: appInstance,
    auth: authInstance,
    db: dbInstance,
    googleProvider: providerInstance,
  };
}

/**
 * Converts Firebase error codes into clean, generic user-facing messages without
 * exposing raw internal diagnostics, stack traces, or user objects.
 */
export function toUserFacingFirebaseError(error: unknown, fallback: string): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code ?? '')
      : '';

  switch (code) {
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'Sign-in was cancelled. Click "Sign in with Google" to try again.';
    case 'auth/popup-blocked':
      return 'Your browser blocked the Google sign-in popup. Please allow popups for this site and try again.';
    case 'auth/unauthorized-domain':
      return 'This domain is not authorized for Google Sign-In in your Firebase Console (Authentication → Settings → Authorized domains).';
    case 'auth/operation-not-allowed':
      return 'Google Sign-In is not enabled yet in Firebase Console (Authentication → Sign-in method → Google).';
    case 'auth/network-request-failed':
      return 'Network error while reaching Google. Check your internet connection and try again.';
    case 'permission-denied':
      return 'Permission denied by Firestore security rules. Make sure firestore.rules are deployed and you are an authorized household member.';
    case 'unavailable':
      return 'Unable to reach Cloud Firestore right now. Changes could not be saved.';
    case 'not-found':
      return 'Requested Firestore database or record was not found. Confirm Cloud Firestore is created in your Firebase project.';
    default:
      return fallback;
  }
}
