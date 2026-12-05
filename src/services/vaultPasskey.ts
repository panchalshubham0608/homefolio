/**
 * WebAuthn PRF Extension orchestration for Zero-Knowledge Synced Passkey Vault Unlock.
 *
 * How it works:
 * - Creates a synced passkey (`residentKey: 'required'`, `userVerification: 'required'`)
 *   in the user's platform passkey provider (iCloud Keychain, Google Password Manager,
 *   1Password, Bitwarden, Windows Hello, etc.) with the WebAuthn Level 3 `prf` extension.
 * - Uses the authenticator's 32-byte PRF output as input keying material (IKM) for
 *   HKDF-SHA256 to wrap/unwrap the Household DEK strictly in memory.
 * - Passkeys sync end-to-end across the user's devices via their OS passkey provider,
 *   while Firestore stores ONLY the AES-256-GCM wrapped DEK blob on `users/{uid}`.
 */

import type { PasskeyWrappedSlot } from '../types/finance';
import {
  base64ToBytes,
  base64UrlToBytes,
  bytesToBase64Url,
} from './vaultCrypto';

const VALID_TRANSPORTS = new Set<AuthenticatorTransport>([
  'ble',
  'hybrid',
  'internal',
  'nfc',
  'usb',
]);

function isIpHostname(hostname: string): boolean {
  // Reject IPv4 and bracketed/colon IPv6 addresses (disallowed as WebAuthn RP ID)
  return /^(\d{1,3}\.){3}\d{1,3}$/.test(hostname) || hostname.includes(':');
}

export function isWebAuthnPasskeySupported(): boolean {
  if (typeof window === 'undefined') return false;
  if (!window.isSecureContext) return false;
  if (typeof PublicKeyCredential === 'undefined') return false;
  if (!navigator.credentials?.create || !navigator.credentials?.get) return false;
  if (!window.location.hostname || isIpHostname(window.location.hostname)) return false;
  return true;
}

export function suggestPasskeyDeviceLabel(): string {
  if (typeof navigator === 'undefined') return 'Synced Passkey';
  const ua = navigator.userAgent || '';

  let device = 'Device';
  if (/iPhone/i.test(ua)) device = 'iPhone';
  else if (/iPad/i.test(ua)) device = 'iPad';
  else if (/Android/i.test(ua)) device = 'Android';
  else if (/Macintosh|Mac OS X/i.test(ua)) device = 'Mac';
  else if (/Windows/i.test(ua)) device = 'Windows';
  else if (/Linux/i.test(ua)) device = 'Linux';

  let browser = 'Passkey';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/Chrome\//i.test(ua) && !/Edg\//i.test(ua)) browser = 'Chrome';
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = 'Safari';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';

  return `${device} · ${browser}`;
}

function randomWebAuthnBytes(length: number): Uint8Array<ArrayBuffer> {
  const buf = new Uint8Array(new ArrayBuffer(length));
  crypto.getRandomValues(buf);
  return buf;
}

function copyBufferSourceToBytes(source: BufferSource): Uint8Array<ArrayBuffer> {
  const view =
    source instanceof ArrayBuffer
      ? new Uint8Array(source)
      : new Uint8Array(source.buffer, source.byteOffset, source.byteLength);
  const out = new Uint8Array(new ArrayBuffer(view.byteLength));
  out.set(view);
  return out;
}

function buildWebAuthnUserHandle(
  uid: string,
  householdId: string
): Uint8Array<ArrayBuffer> {
  // Synchronous <=64-byte WebAuthn user handle unique per (user, household),
  // keeping zero awaits before navigator.credentials.create() to preserve user activation.
  const encoded = new TextEncoder().encode(
    `${uid.slice(0, 28)}:${householdId.slice(0, 28)}`
  );
  const out = new Uint8Array(new ArrayBuffer(Math.min(64, encoded.byteLength)));
  out.set(encoded.subarray(0, out.byteLength));
  return out;
}

function toFriendlyPasskeyError(err: unknown, fallback: string): Error {
  if (err instanceof Error) {
    if (err.name === 'NotAllowedError' || err.name === 'AbortError') {
      return new Error('Passkey prompt was cancelled or timed out.');
    }
    if (err.name === 'InvalidStateError') {
      return new Error('A passkey for this household already exists on this authenticator.');
    }
    if (err.name === 'NotSupportedError') {
      return new Error(
        'This browser or device does not support WebAuthn PRF passkeys for encryption.'
      );
    }
    if (err.name === 'SecurityError') {
      return new Error(
        'Passkey unlock requires HTTPS on a valid domain name (or localhost).'
      );
    }
    return err;
  }
  return new Error(fallback);
}

function sanitizeTransports(transports?: string[]): AuthenticatorTransport[] | undefined {
  if (!transports || transports.length === 0) return undefined;
  const valid = transports.filter((t): t is AuthenticatorTransport =>
    VALID_TRANSPORTS.has(t as AuthenticatorTransport)
  );
  return valid.length > 0 ? valid : undefined;
}

export type PasskeyCreatePrfResult =
  | {
      status: 'ready';
      credentialId: string;
      prfSalt: Uint8Array<ArrayBuffer>;
      prfOutput: Uint8Array<ArrayBuffer>;
      transports?: string[];
    }
  | {
      status: 'needs_verification';
      credentialId: string;
      prfSalt: Uint8Array<ArrayBuffer>;
      transports?: string[];
    };

/**
 * Step 1 of passkey enrollment (must be called directly from a user tap):
 * Registers a synced WebAuthn passkey with the `prf` extension.
 * - Returns `status: 'ready'` when the browser evaluates PRF directly on `create()`.
 * - Returns `status: 'needs_verification'` when PRF is enabled but requires a
 *   fresh user tap calling `completePasskeyPrfVerification()` (e.g. Safari 18.0/18.1
 *   and Chrome <132).
 */
export async function beginPasskeyPrfEnrollment(params: {
  uid: string;
  email: string;
  displayName: string;
  householdId: string;
  householdName: string;
  existingCredentialIds?: string[];
}): Promise<PasskeyCreatePrfResult> {
  if (!isWebAuthnPasskeySupported()) {
    throw new Error(
      'Passkey quick unlock is unavailable in this browser or context. Use HTTPS on a modern browser.'
    );
  }

  const rpId = window.location.hostname;
  const challenge = randomWebAuthnBytes(32);
  const prfSalt = randomWebAuthnBytes(32);
  const userHandle = buildWebAuthnUserHandle(params.uid, params.householdId);

  const excludeCredentials: PublicKeyCredentialDescriptor[] = (
    params.existingCredentialIds ?? []
  )
    .filter(Boolean)
    .map((id) => ({
      type: 'public-key',
      id: base64UrlToBytes(id),
    }));

  try {
    // Per W3C WebAuthn Level 3 & MDN/Apple/Chromium guidance:
    // Pass empty `prf: {}` on create() to signal PRF capability without tripping
    // authenticators that reject `eval`-during-create. Actual PRF evaluation runs
    // on the fresh-gesture Step 2 `credentials.get()` call.
    const createExtensions: AuthenticationExtensionsClientInputs = {
      prf: {},
    };

    const created = (await navigator.credentials.create({
      publicKey: {
        rp: {
          name: 'Homefolio Vault',
          id: rpId,
        },
        user: {
          id: userHandle,
          name: `${params.email || params.uid} (${params.householdName})`,
          displayName: `${params.displayName || 'Member'} — ${params.householdName}`,
        },
        challenge,
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 }, // ES256
          { type: 'public-key', alg: -257 }, // RS256
        ],
        authenticatorSelection: {
          residentKey: 'required',
          requireResidentKey: true,
          userVerification: 'required',
        },
        attestation: 'none',
        timeout: 60_000,
        excludeCredentials,
        extensions: createExtensions,
      },
    })) as PublicKeyCredential | null;

    if (!created) {
      throw new Error('Passkey creation was cancelled.');
    }

    const credentialId = bytesToBase64Url(new Uint8Array(created.rawId));
    const response = created.response as AuthenticatorAttestationResponse;
    const rawTransports =
      typeof response.getTransports === 'function'
        ? response.getTransports()
        : undefined;
    const transports = sanitizeTransports(rawTransports);

    const extResults = created.getClientExtensionResults();
    const prfResult = extResults?.prf;

    if (prfResult?.results?.first) {
      return {
        status: 'ready',
        credentialId,
        prfSalt,
        prfOutput: copyBufferSourceToBytes(prfResult.results.first),
        transports,
      };
    }

    if (prfResult?.enabled) {
      return {
        status: 'needs_verification',
        credentialId,
        prfSalt,
        transports,
      };
    }

    if (prfResult && prfResult.enabled === false) {
      throw new Error(
        'The chosen passkey provider does not support WebAuthn PRF encryption keys yet (returned prf.enabled = false). On Mac/iPhone, choose iCloud Keychain (macOS 15+ / iOS 18+); on Android, use Chrome + Google Password Manager. Otherwise, save your Vault Passphrase in your password manager for 1-tap autofill.'
      );
    }

    throw new Error(
      'This browser did not return WebAuthn PRF support (check macOS 15+ / iOS 18+ Safari or Chrome 132+, and test in a regular browser tab if running as a standalone PWA). You can still save your Vault Passphrase in iCloud Keychain or Google Password Manager for 1-tap biometric autofill.'
    );
  } catch (err: unknown) {
    throw toFriendlyPasskeyError(err, 'Could not register a passkey on this device.');
  }
}

/**
 * Step 2 of passkey enrollment (only when `beginPasskeyPrfEnrollment` returned
 * `needs_verification`; must be called from a fresh user tap so Safari/mobile
 * preserves transient user activation).
 */
export async function completePasskeyPrfVerification(params: {
  credentialId: string;
  prfSalt: Uint8Array<ArrayBuffer>;
  transports?: string[];
}): Promise<Uint8Array<ArrayBuffer>> {
  if (!isWebAuthnPasskeySupported()) {
    throw new Error('Passkey verification is unavailable in this browser.');
  }

  const rpId = window.location.hostname;
  const transports = sanitizeTransports(params.transports);

  try {
    const getExtensions: AuthenticationExtensionsClientInputs = {
      prf: {
        eval: { first: params.prfSalt },
      },
    };

    const assertion = (await navigator.credentials.get({
      publicKey: {
        rpId,
        challenge: randomWebAuthnBytes(32),
        userVerification: 'required',
        timeout: 60_000,
        allowCredentials: [
          {
            type: 'public-key',
            id: base64UrlToBytes(params.credentialId),
            ...(transports ? { transports } : {}),
          },
        ],
        extensions: getExtensions,
      },
    })) as PublicKeyCredential | null;

    if (!assertion) {
      throw new Error('Passkey verification was cancelled.');
    }

    const assertExt = assertion.getClientExtensionResults();
    const evaluatedFirst = assertExt?.prf?.results?.first;
    if (!evaluatedFirst) {
      throw new Error(
        'Passkey was verified, but this authenticator did not return a PRF encryption key.'
      );
    }

    return copyBufferSourceToBytes(evaluatedFirst);
  } catch (err: unknown) {
    throw toFriendlyPasskeyError(err, 'Could not verify the new passkey.');
  }
}

/**
 * Prompts Face ID / Touch ID / device passkey via WebAuthn `get()` with the
 * `prf` extension and returns the matching slot + 32-byte PRF output.
 */
export async function authenticatePasskeyForPrf(
  slots: readonly PasskeyWrappedSlot[]
): Promise<{
  matchedSlot: PasskeyWrappedSlot;
  prfOutput: Uint8Array<ArrayBuffer>;
}> {
  if (!isWebAuthnPasskeySupported()) {
    throw new Error('Passkey unlock is unavailable in this browser or context.');
  }
  if (slots.length === 0) {
    throw new Error('No passkey is registered for this household.');
  }

  const rpId = window.location.hostname;
  const allowCredentials: PublicKeyCredentialDescriptor[] = slots.map((slot) => {
    const transports = sanitizeTransports(slot.transports);
    return {
      type: 'public-key',
      id: base64UrlToBytes(slot.credentialId),
      ...(transports ? { transports } : {}),
    };
  });

  const buildPrfInput = (): AuthenticationExtensionsPRFInputs => {
    if (slots.length === 1) {
      return {
        eval: { first: base64ToBytes(slots[0].prfSalt) },
      };
    }
    const evalByCredential: Record<string, AuthenticationExtensionsPRFValues> = {};
    for (const slot of slots) {
      evalByCredential[slot.credentialId] = {
        first: base64ToBytes(slot.prfSalt),
      };
    }
    return { evalByCredential };
  };

  try {
    const extensions: AuthenticationExtensionsClientInputs = {
      prf: buildPrfInput(),
    };

    const assertion = (await navigator.credentials.get({
      publicKey: {
        rpId,
        challenge: randomWebAuthnBytes(32),
        userVerification: 'required',
        timeout: 60_000,
        allowCredentials,
        extensions,
      },
    })) as PublicKeyCredential | null;

    if (!assertion) {
      throw new Error('Passkey unlock was cancelled.');
    }

    const usedId = bytesToBase64Url(new Uint8Array(assertion.rawId));
    const matchedSlot =
      slots.find((s) => s.credentialId === usedId) ??
      (slots.length === 1 ? slots[0] : undefined);

    if (!matchedSlot) {
      throw new Error('Selected passkey does not match any enrolled household vault slot.');
    }

    const extResults = assertion.getClientExtensionResults();
    const first = extResults?.prf?.results?.first;
    if (!first) {
      throw new Error(
        'This browser or authenticator did not return a PRF encryption key. Unlock with your Vault Passphrase instead.'
      );
    }

    return {
      matchedSlot,
      prfOutput: copyBufferSourceToBytes(first),
    };
  } catch (err: unknown) {
    throw toFriendlyPasskeyError(
      err,
      'Passkey unlock failed. Use your Vault Passphrase instead.'
    );
  }
}
