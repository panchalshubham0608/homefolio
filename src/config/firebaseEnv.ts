/**
 * Environment-driven Firebase web configuration loader.
 *
 * Security notes:
 * - Zero hardcoded literal credentials or fallback strings are defined in code.
 * - All values are injected at build/runtime via Vite `VITE_FIREBASE_*` variables
 *   stored in a gitignored `.env.local` file (see `.env.example`).
 * - Do not log the returned config object or API key.
 * - Remember that Firebase web config identifies the project; access control MUST
 *   be enforced server-side with Cloud Firestore Security Rules and Firebase App Check.
 */

export interface FirebaseWebConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
}

const REQUIRED_KEYS = [
  'VITE_FIREBASE_API_KEY',
  'VITE_FIREBASE_AUTH_DOMAIN',
  'VITE_FIREBASE_PROJECT_ID',
  'VITE_FIREBASE_STORAGE_BUCKET',
  'VITE_FIREBASE_MESSAGING_SENDER_ID',
  'VITE_FIREBASE_APP_ID',
] as const;

export function getMissingFirebaseEnvKeys(): string[] {
  return REQUIRED_KEYS.filter((key) => {
    const val = import.meta.env[key];
    return typeof val !== 'string' || val.trim().length === 0;
  });
}

export function isFirebaseEnvConfigured(): boolean {
  return getMissingFirebaseEnvKeys().length === 0;
}

/**
 * Returns non-secret status metadata safe to render in the Settings > Integrations screen.
 */
export function getFirebaseEnvSummary(): {
  configured: boolean;
  projectId: string | null;
  authDomain: string | null;
  missingKeys: string[];
  driveClientConfigured: boolean;
} {
  const missingKeys = getMissingFirebaseEnvKeys();
  const projectId = import.meta.env.VITE_FIREBASE_PROJECT_ID?.trim() || null;
  const authDomain = import.meta.env.VITE_FIREBASE_AUTH_DOMAIN?.trim() || null;
  const driveClientConfigured = Boolean(
    import.meta.env.VITE_GOOGLE_DRIVE_CLIENT_ID?.trim()
  );

  return {
    configured: missingKeys.length === 0,
    projectId,
    authDomain,
    missingKeys,
    driveClientConfigured,
  };
}

/**
 * Ready to pass directly into `initializeApp(getFirebaseConfig())` once the
 * `firebase` SDK package is wired in. Fails closed if any variable is missing.
 */
export function getFirebaseConfig(): FirebaseWebConfig {
  const missing = getMissingFirebaseEnvKeys();
  if (missing.length > 0) {
    throw new Error(
      `Missing required Firebase environment variables: ${missing.join(', ')}`
    );
  }

  return {
    apiKey: import.meta.env.VITE_FIREBASE_API_KEY!.trim(),
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN!.trim(),
    projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID!.trim(),
    storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET!.trim(),
    messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID!.trim(),
    appId: import.meta.env.VITE_FIREBASE_APP_ID!.trim(),
  };
}
