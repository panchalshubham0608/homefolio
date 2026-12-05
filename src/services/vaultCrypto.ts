/**
 * Zero-Knowledge Client-Side End-to-End Encryption Engine (Web Crypto API).
 *
 * Design:
 * - Each household has a random 256-bit AES-GCM Data Encryption Key (DEK).
 * - The raw DEK NEVER leaves memory unencrypted and is NEVER stored in
 *   localStorage, sessionStorage, IndexedDB, or plaintext Firestore.
 * - Firestore stores only two AEAD-wrapped copies of the DEK:
 *   1) `passphraseSlot`: wrapped by a KEK derived from the Household Vault Passphrase
 *      via PBKDF2-HMAC-SHA256 (600,000 iterations, random 128-bit salt).
 *   2) `recoverySlot`: wrapped by a KEK derived from a randomly generated 128-bit
 *      Recovery Key (Crockford-style Base32) for family emergency recovery.
 * - Every document write uses AES-256-GCM with a fresh random 96-bit IV and
 *   Additional Authenticated Data (AAD) bound to householdId + collection + docId
 *   to prevent ciphertext swapping or replay across documents/households.
 */

import type {
  EncryptedEnvelope,
  HouseholdVaultMeta,
  PasskeyWrappedSlot,
  WrappedKeySlot,
} from '../types/finance';

export const VAULT_PBKDF2_ITERATIONS = 600_000;
export const MIN_VAULT_PASSPHRASE_LENGTH = 10;

export interface PassphraseStrength {
  level: 'empty' | 'weak' | 'fair' | 'good' | 'strong';
  score: 0 | 1 | 2 | 3 | 4;
  label: string;
}

const RECOVERY_ALPHABET = 'ABCDEFGHJKMNPQRSTVWXYZ23456789'; // 30 unambiguous chars (no 0/O/1/I/L/U)
const STRONG_PASSPHRASE_SYMBOLS = '!@#$%*?+=_';
const STRONG_PASSPHRASE_ALPHABET =
  `ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789${STRONG_PASSPHRASE_SYMBOLS}`; // 66 unambiguous chars (no 0/O/1/l/I)
const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

function getCrypto(): Crypto {
  const c = globalThis.crypto;
  if (!c || !c.subtle) {
    throw new Error(
      'Web Crypto API is unavailable. End-to-end encryption requires a secure context (HTTPS or localhost).'
    );
  }
  return c;
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

export function base64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(b64);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function bytesToBase64Url(bytes: Uint8Array): string {
  return bytesToBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function base64UrlToBytes(b64url: string): Uint8Array<ArrayBuffer> {
  const base64 = b64url.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
  return base64ToBytes(padded);
}

function randomBytes(length: number): Uint8Array<ArrayBuffer> {
  const buffer = new ArrayBuffer(length);
  const bytes = new Uint8Array(buffer);
  getCrypto().getRandomValues(bytes);
  return bytes;
}

/**
 * Unbiased CSPRNG integer in [0, maxExclusive) using rejection sampling.
 */
function randomInt(maxExclusive: number): number {
  if (!Number.isInteger(maxExclusive) || maxExclusive <= 0 || maxExclusive > 0x1_0000_0000) {
    throw new RangeError('maxExclusive must be an integer between 1 and 2^32.');
  }
  const limit = Math.floor(0x1_0000_0000 / maxExclusive) * maxExclusive;
  const buf = new Uint32Array(1);
  while (true) {
    getCrypto().getRandomValues(buf);
    if (buf[0] < limit) {
      return buf[0] % maxExclusive;
    }
  }
}

function encodeUtf8(str: string): Uint8Array<ArrayBuffer> {
  const encoded = textEncoder.encode(str);
  const buffer = new ArrayBuffer(encoded.byteLength);
  const out = new Uint8Array(buffer);
  out.set(encoded);
  return out;
}

export function validateVaultPassphrase(passphrase: string): string | null {
  if (passphrase.length < MIN_VAULT_PASSPHRASE_LENGTH) {
    return `Vault passphrase must be at least ${MIN_VAULT_PASSPHRASE_LENGTH} characters.`;
  }
  if (passphrase.length > 256) {
    return 'Vault passphrase must be 256 characters or fewer.';
  }
  return null;
}

/**
 * Generates a cryptographically strong random Household Vault Passphrase
 * using unbiased CSPRNG: 20 unambiguous characters (uppercase, lowercase,
 * digits, and special symbols) grouped as `XXXX-XXXX-XXXX-XXXX-XXXX`
 * (~121 bits of entropy; excludes confusing 0/O/1/l/I).
 */
export function generateStrongPassphrase(): string {
  const alphabetLen = STRONG_PASSPHRASE_ALPHABET.length;
  const symbolRegex = /[!@#$%*?+=_]/;

  while (true) {
    const chars: string[] = [];
    for (let i = 0; i < 20; i += 1) {
      chars.push(STRONG_PASSPHRASE_ALPHABET[randomInt(alphabetLen)]);
    }
    const raw = chars.join('');
    if (
      /[A-Z]/.test(raw) &&
      /[a-z]/.test(raw) &&
      /[0-9]/.test(raw) &&
      symbolRegex.test(raw)
    ) {
      const groups = raw.match(/.{1,4}/g) ?? [raw];
      return groups.join('-');
    }
  }
}

/**
 * Evaluates Vault Passphrase strength conservatively for UI guidance.
 */
export function evaluatePassphraseStrength(passphrase: string): PassphraseStrength {
  const len = passphrase.length;
  if (len === 0) {
    return { level: 'empty', score: 0, label: '' };
  }
  if (len < MIN_VAULT_PASSPHRASE_LENGTH) {
    const remaining = MIN_VAULT_PASSPHRASE_LENGTH - len;
    return {
      level: 'weak',
      score: 1,
      label: `Need ${remaining} more ${remaining === 1 ? 'char' : 'chars'}`,
    };
  }

  const uniqueChars = new Set(passphrase).size;
  if (uniqueChars <= 4) {
    return { level: 'weak', score: 1, label: 'Too repetitive' };
  }

  let classes = 0;
  if (/[a-z]/.test(passphrase)) classes += 1;
  if (/[A-Z]/.test(passphrase)) classes += 1;
  if (/[0-9]/.test(passphrase)) classes += 1;
  if (/[^a-zA-Z0-9]/.test(passphrase)) classes += 1;

  if (
    uniqueChars >= 10 &&
    ((len >= 20 && classes >= 2) || (len >= 16 && classes >= 3))
  ) {
    return { level: 'strong', score: 4, label: 'Strong' };
  }

  if (len >= 14 || (len >= 12 && classes >= 3 && uniqueChars >= 8)) {
    return { level: 'good', score: 3, label: 'Good' };
  }

  return { level: 'fair', score: 2, label: 'Fair — add length or words' };
}

/**
 * Generates a high-entropy, human-readable Recovery Key (~128 bits entropy),
 * formatted as `HFVK-XXXX-XXXX-XXXX-XXXX-XXXX-XX`.
 */
export function generateRecoveryKey(): string {
  // Rejection-sampled CSPRNG indices for uniform distribution over 30-char alphabet
  const targetChars = 26; // 26 * log2(30) ≈ 127.6 bits of entropy
  const limit = Math.floor(256 / RECOVERY_ALPHABET.length) * RECOVERY_ALPHABET.length;
  const chars: string[] = [];

  while (chars.length < targetChars) {
    const buf = randomBytes(32);
    for (let i = 0; i < buf.length && chars.length < targetChars; i += 1) {
      if (buf[i] < limit) {
        chars.push(RECOVERY_ALPHABET[buf[i] % RECOVERY_ALPHABET.length]);
      }
    }
  }

  const raw = chars.join('');
  const groups = raw.match(/.{1,4}/g) ?? [raw];
  return `HFVK-${groups.join('-')}`;
}

/**
 * Normalizes user-entered recovery keys (case-insensitive, ignores spaces & hyphens).
 */
export function normalizeRecoveryKey(input: string): string {
  const stripped = input.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return stripped.startsWith('HFVK') ? stripped.slice(4) : stripped;
}

async function deriveKek(
  secret: string,
  salt: Uint8Array<ArrayBuffer>,
  iterations: number
): Promise<CryptoKey> {
  const subtle = getCrypto().subtle;
  const baseKey = await subtle.importKey(
    'raw',
    encodeUtf8(secret),
    'PBKDF2',
    false,
    ['deriveKey']
  );

  return subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt,
      iterations,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

function buildKeyWrapAad(
  householdId: string,
  slot: 'passphrase' | 'recovery'
): Uint8Array<ArrayBuffer> {
  return encodeUtf8(`homefolio:dek:v1:${householdId}:${slot}`);
}

function buildDocAad(
  householdId: string,
  collectionName: string,
  docId: string
): Uint8Array<ArrayBuffer> {
  return encodeUtf8(`homefolio:doc:v1:${householdId}:${collectionName}:${docId}`);
}

async function wrapRawDek(
  rawDek: Uint8Array<ArrayBuffer>,
  secret: string,
  householdId: string,
  slot: 'passphrase' | 'recovery',
  iterations = VAULT_PBKDF2_ITERATIONS
): Promise<WrappedKeySlot> {
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const kek = await deriveKek(secret, salt, iterations);
  const ciphertext = await getCrypto().subtle.encrypt(
    {
      name: 'AES-GCM',
      iv,
      additionalData: buildKeyWrapAad(householdId, slot),
    },
    kek,
    rawDek
  );

  return {
    salt: bytesToBase64(salt),
    iv: bytesToBase64(iv),
    wrappedDek: bytesToBase64(new Uint8Array(ciphertext)),
    kdf: 'PBKDF2-SHA256',
    iterations,
  };
}

async function unwrapRawDek(
  wrappedSlot: WrappedKeySlot,
  secret: string,
  householdId: string,
  slot: 'passphrase' | 'recovery'
): Promise<Uint8Array<ArrayBuffer>> {
  const salt = base64ToBytes(wrappedSlot.salt);
  const iv = base64ToBytes(wrappedSlot.iv);
  const wrappedBytes = base64ToBytes(wrappedSlot.wrappedDek);
  const kek = await deriveKek(secret, salt, wrappedSlot.iterations);

  const decrypted = await getCrypto().subtle.decrypt(
    {
      name: 'AES-GCM',
      iv,
      additionalData: buildKeyWrapAad(householdId, slot),
    },
    kek,
    wrappedBytes
  );
  const out = new Uint8Array(new ArrayBuffer(decrypted.byteLength));
  out.set(new Uint8Array(decrypted));
  return out;
}

async function importDekForMemory(
  rawDek: Uint8Array<ArrayBuffer>
): Promise<CryptoKey> {
  // Imported as non-extractable for runtime encrypt/decrypt operations.
  return getCrypto().subtle.importKey(
    'raw',
    rawDek,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

/**
 * Generates a brand-new 256-bit Household DEK and wraps it under both the
 * chosen Vault Passphrase and a freshly generated Recovery Key.
 */
export async function createHouseholdVault(params: {
  householdId: string;
  passphrase: string;
  enabledBy: string;
  enabledAt: string;
  iterations?: number;
}): Promise<{
  dek: CryptoKey;
  vaultMeta: HouseholdVaultMeta;
  recoveryKey: string;
}> {
  const err = validateVaultPassphrase(params.passphrase);
  if (err) throw new Error(err);

  const iterations = params.iterations ?? VAULT_PBKDF2_ITERATIONS;
  const rawDek = randomBytes(32); // 256-bit random DEK
  const recoveryKey = generateRecoveryKey();

  try {
    const [passphraseSlot, recoverySlot, dek] = await Promise.all([
      wrapRawDek(rawDek, params.passphrase, params.householdId, 'passphrase', iterations),
      wrapRawDek(
        rawDek,
        normalizeRecoveryKey(recoveryKey),
        params.householdId,
        'recovery',
        iterations
      ),
      importDekForMemory(rawDek),
    ]);

    return {
      dek,
      recoveryKey,
      vaultMeta: {
        version: 1,
        alg: 'AES-256-GCM',
        passphraseSlot,
        recoverySlot,
        enabledAt: params.enabledAt,
        enabledBy: params.enabledBy,
      },
    };
  } finally {
    // Zero raw key material in JS heap immediately after wrapping & importing
    rawDek.fill(0);
  }
}

/**
 * Unlocks a household vault using the Vault Passphrase and returns a
 * non-extractable in-memory AES-256-GCM CryptoKey.
 */
export async function unlockVaultWithPassphrase(
  vaultMeta: HouseholdVaultMeta,
  passphrase: string,
  householdId: string
): Promise<CryptoKey> {
  const rawDek = await unwrapRawDek(
    vaultMeta.passphraseSlot,
    passphrase,
    householdId,
    'passphrase'
  );
  try {
    return await importDekForMemory(rawDek);
  } finally {
    rawDek.fill(0);
  }
}

/**
 * Unlocks a household vault using the Recovery Key and returns a
 * non-extractable in-memory AES-256-GCM CryptoKey.
 */
export async function unlockVaultWithRecoveryKey(
  vaultMeta: HouseholdVaultMeta,
  recoveryKeyInput: string,
  householdId: string
): Promise<CryptoKey> {
  const normalized = normalizeRecoveryKey(recoveryKeyInput);
  if (normalized.length < 16) {
    throw new Error('Invalid recovery key format.');
  }
  const rawDek = await unwrapRawDek(
    vaultMeta.recoverySlot,
    normalized,
    householdId,
    'recovery'
  );
  try {
    return await importDekForMemory(rawDek);
  } finally {
    rawDek.fill(0);
  }
}

/**
 * Rotates the Vault Passphrase by re-wrapping the existing Household DEK
 * (verified via either current passphrase or recovery key). Existing records
 * do NOT need to be re-encrypted.
 */
export async function rotateVaultPassphrase(params: {
  vaultMeta: HouseholdVaultMeta;
  householdId: string;
  newPassphrase: string;
  rotatedAt: string;
  currentPassphrase?: string;
  recoveryKey?: string;
}): Promise<{
  dek: CryptoKey;
  updatedVaultMeta: HouseholdVaultMeta;
}> {
  const err = validateVaultPassphrase(params.newPassphrase);
  if (err) throw new Error(err);

  let rawDek: Uint8Array<ArrayBuffer>;
  if (params.currentPassphrase !== undefined) {
    rawDek = await unwrapRawDek(
      params.vaultMeta.passphraseSlot,
      params.currentPassphrase,
      params.householdId,
      'passphrase'
    );
  } else if (params.recoveryKey !== undefined) {
    rawDek = await unwrapRawDek(
      params.vaultMeta.recoverySlot,
      normalizeRecoveryKey(params.recoveryKey),
      params.householdId,
      'recovery'
    );
  } else {
    throw new Error('Current passphrase or recovery key is required.');
  }

  try {
    const [nextPassphraseSlot, dek] = await Promise.all([
      wrapRawDek(
        rawDek,
        params.newPassphrase,
        params.householdId,
        'passphrase',
        VAULT_PBKDF2_ITERATIONS
      ),
      importDekForMemory(rawDek),
    ]);

    return {
      dek,
      updatedVaultMeta: {
        ...params.vaultMeta,
        passphraseSlot: nextPassphraseSlot,
        rotatedAt: params.rotatedAt,
      },
    };
  } finally {
    rawDek.fill(0);
  }
}

function buildPasskeyKeyWrapAad(
  householdId: string,
  credentialId: string
): Uint8Array<ArrayBuffer> {
  return encodeUtf8(`homefolio:dek:v1:${householdId}:passkey:${credentialId}`);
}

async function derivePasskeyKek(
  prfOutput: Uint8Array<ArrayBuffer>,
  hkdfSalt: Uint8Array<ArrayBuffer>,
  householdId: string,
  credentialId: string
): Promise<CryptoKey> {
  const subtle = getCrypto().subtle;
  const baseKey = await subtle.importKey('raw', prfOutput, 'HKDF', false, ['deriveKey']);
  return subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: hkdfSalt,
      info: encodeUtf8(`homefolio:passkey-kek:v1:${householdId}:${credentialId}`),
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

/**
 * Verifies the Household Vault Passphrase and wraps the existing Household DEK
 * under a hardware/synced Passkey KEK derived from a WebAuthn PRF output via HKDF-SHA256.
 */
export async function createPasskeySlotFromPassphrase(params: {
  vaultMeta: HouseholdVaultMeta;
  passphrase: string;
  householdId: string;
  credentialId: string;
  prfSalt: Uint8Array<ArrayBuffer>;
  prfOutput: Uint8Array<ArrayBuffer>;
  label: string;
  transports?: string[];
  createdAt: string;
}): Promise<{ dek: CryptoKey; passkeySlot: PasskeyWrappedSlot }> {
  if (params.prfOutput.byteLength < 16) {
    throw new Error('Passkey PRF output is too short to derive an encryption key.');
  }
  const rawDek = await unwrapRawDek(
    params.vaultMeta.passphraseSlot,
    params.passphrase,
    params.householdId,
    'passphrase'
  );
  try {
    const hkdfSalt = randomBytes(16);
    const iv = randomBytes(12);
    const kek = await derivePasskeyKek(
      params.prfOutput,
      hkdfSalt,
      params.householdId,
      params.credentialId
    );
    const [ciphertext, dek] = await Promise.all([
      getCrypto().subtle.encrypt(
        {
          name: 'AES-GCM',
          iv,
          additionalData: buildPasskeyKeyWrapAad(params.householdId, params.credentialId),
        },
        kek,
        rawDek
      ),
      importDekForMemory(rawDek),
    ]);

    const passkeySlot: PasskeyWrappedSlot = {
      credentialId: params.credentialId,
      prfSalt: bytesToBase64(params.prfSalt),
      hkdfSalt: bytesToBase64(hkdfSalt),
      iv: bytesToBase64(iv),
      wrappedDek: bytesToBase64(new Uint8Array(ciphertext)),
      kdf: 'HKDF-SHA256',
      label: params.label.trim() || 'Synced Passkey',
      ...(params.transports && params.transports.length > 0
        ? { transports: params.transports }
        : {}),
      createdAt: params.createdAt,
    };

    return { dek, passkeySlot };
  } finally {
    rawDek.fill(0);
  }
}

/**
 * Verifies the Household Vault Passphrase once, invokes the WebAuthn PRF
 * enrollment callback, wraps the Household DEK under the returned PRF secret
 * via HKDF-SHA256, and zeroes all raw key buffers in `finally`.
 */
export async function enrollPasskeyWithPassphrase(params: {
  vaultMeta: HouseholdVaultMeta;
  passphrase: string;
  householdId: string;
  label: string;
  createdAt: string;
  runWebAuthnEnroll: () => Promise<{
    credentialId: string;
    prfSalt: Uint8Array<ArrayBuffer>;
    prfOutput: Uint8Array<ArrayBuffer>;
    transports?: string[];
  }>;
}): Promise<{ dek: CryptoKey; passkeySlot: PasskeyWrappedSlot }> {
  const rawDek = await unwrapRawDek(
    params.vaultMeta.passphraseSlot,
    params.passphrase,
    params.householdId,
    'passphrase'
  );
  let prfOutput: Uint8Array<ArrayBuffer> | null = null;
  try {
    const enrolled = await params.runWebAuthnEnroll();
    prfOutput = enrolled.prfOutput;
    if (enrolled.prfOutput.byteLength < 16) {
      throw new Error('Passkey PRF output is too short to derive an encryption key.');
    }

    const hkdfSalt = randomBytes(16);
    const iv = randomBytes(12);
    const kek = await derivePasskeyKek(
      enrolled.prfOutput,
      hkdfSalt,
      params.householdId,
      enrolled.credentialId
    );
    const [ciphertext, dek] = await Promise.all([
      getCrypto().subtle.encrypt(
        {
          name: 'AES-GCM',
          iv,
          additionalData: buildPasskeyKeyWrapAad(
            params.householdId,
            enrolled.credentialId
          ),
        },
        kek,
        rawDek
      ),
      importDekForMemory(rawDek),
    ]);

    const passkeySlot: PasskeyWrappedSlot = {
      credentialId: enrolled.credentialId,
      prfSalt: bytesToBase64(enrolled.prfSalt),
      hkdfSalt: bytesToBase64(hkdfSalt),
      iv: bytesToBase64(iv),
      wrappedDek: bytesToBase64(new Uint8Array(ciphertext)),
      kdf: 'HKDF-SHA256',
      label: params.label.trim() || 'Synced Passkey',
      ...(enrolled.transports && enrolled.transports.length > 0
        ? { transports: enrolled.transports }
        : {}),
      createdAt: params.createdAt,
    };

    return { dek, passkeySlot };
  } finally {
    rawDek.fill(0);
    prfOutput?.fill(0);
  }
}

/**
 * Unwraps a Household DEK using a WebAuthn PRF output and returns a non-extractable
 * in-memory AES-256-GCM CryptoKey (<2ms, zero PBKDF2 wait).
 */
export async function unlockVaultWithPasskeyPrf(params: {
  slot: PasskeyWrappedSlot;
  prfOutput: Uint8Array<ArrayBuffer>;
  householdId: string;
}): Promise<CryptoKey> {
  if (params.prfOutput.byteLength < 16) {
    throw new Error('Passkey did not return a valid PRF secret.');
  }
  const hkdfSalt = base64ToBytes(params.slot.hkdfSalt);
  const iv = base64ToBytes(params.slot.iv);
  const wrappedBytes = base64ToBytes(params.slot.wrappedDek);
  const kek = await derivePasskeyKek(
    params.prfOutput,
    hkdfSalt,
    params.householdId,
    params.slot.credentialId
  );
  const decrypted = await getCrypto().subtle.decrypt(
    {
      name: 'AES-GCM',
      iv,
      additionalData: buildPasskeyKeyWrapAad(params.householdId, params.slot.credentialId),
    },
    kek,
    wrappedBytes
  );
  const rawDek = new Uint8Array(new ArrayBuffer(decrypted.byteLength));
  rawDek.set(new Uint8Array(decrypted));
  try {
    return await importDekForMemory(rawDek);
  } finally {
    rawDek.fill(0);
  }
}

export interface PasskeyEnrollmentSession {
  wrapWithPrf: (params: {
    credentialId: string;
    prfSalt: Uint8Array<ArrayBuffer>;
    prfOutput: Uint8Array<ArrayBuffer>;
    label: string;
    transports?: string[];
    createdAt: string;
  }) => Promise<PasskeyWrappedSlot>;
  dispose: () => void;
}

/**
 * Verifies the Household Vault Passphrase once and returns:
 * - `dek`: non-extractable in-memory AES-256-GCM CryptoKey
 * - `session`: an opaque, disposable enrollment session holding the raw DEK
 *   strictly inside a closure so subsequent WebAuthn `create()` / `get()` taps
 *   run with zero PBKDF2 delay (preserving browser transient user activation).
 *
 * Caller MUST call `session.dispose()` on cancel, skip, unmount, or lock.
 */
export async function createPasskeyEnrollmentSession(params: {
  vaultMeta: HouseholdVaultMeta;
  passphrase: string;
  householdId: string;
}): Promise<{ dek: CryptoKey; session: PasskeyEnrollmentSession }> {
  const rawDek = await unwrapRawDek(
    params.vaultMeta.passphraseSlot,
    params.passphrase,
    params.householdId,
    'passphrase'
  );
  let disposed = false;

  const dispose = () => {
    if (!disposed) {
      rawDek.fill(0);
      disposed = true;
    }
  };

  try {
    const dek = await importDekForMemory(rawDek);
    const session: PasskeyEnrollmentSession = {
      async wrapWithPrf(wrapParams) {
        try {
          if (disposed) {
            throw new Error('Passkey enrollment session expired. Please verify your passphrase again.');
          }
          if (wrapParams.prfOutput.byteLength < 16) {
            throw new Error('Passkey PRF output is too short to derive an encryption key.');
          }
          const hkdfSalt = randomBytes(16);
          const iv = randomBytes(12);
          const kek = await derivePasskeyKek(
            wrapParams.prfOutput,
            hkdfSalt,
            params.householdId,
            wrapParams.credentialId
          );
          const ciphertext = await getCrypto().subtle.encrypt(
            {
              name: 'AES-GCM',
              iv,
              additionalData: buildPasskeyKeyWrapAad(
                params.householdId,
                wrapParams.credentialId
              ),
            },
            kek,
            rawDek
          );

          const slot: PasskeyWrappedSlot = {
            credentialId: wrapParams.credentialId,
            prfSalt: bytesToBase64(wrapParams.prfSalt),
            hkdfSalt: bytesToBase64(hkdfSalt),
            iv: bytesToBase64(iv),
            wrappedDek: bytesToBase64(new Uint8Array(ciphertext)),
            kdf: 'HKDF-SHA256',
            label: wrapParams.label.trim() || 'Synced Passkey',
            ...(wrapParams.transports && wrapParams.transports.length > 0
              ? { transports: wrapParams.transports }
              : {}),
            createdAt: wrapParams.createdAt,
          };
          return slot;
        } finally {
          wrapParams.prfOutput.fill(0);
          dispose();
        }
      },
      dispose,
    };

    return { dek, session };
  } catch (err) {
    dispose();
    throw err;
  }
}

export function isEncryptedEnvelope(value: unknown): value is EncryptedEnvelope {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Record<string, unknown>;
  return (
    candidate.__e2ee === 1 &&
    candidate.alg === 'AES-256-GCM' &&
    typeof candidate.iv === 'string' &&
    typeof candidate.ct === 'string'
  );
}

/**
 * Encrypts a JSON-serializable payload with AES-256-GCM + fresh random 96-bit IV + AAD.
 */
export async function encryptPayload<T>(
  dek: CryptoKey,
  payload: T,
  householdId: string,
  collectionName: string,
  docId: string
): Promise<EncryptedEnvelope> {
  const iv = randomBytes(12);
  const plaintext = encodeUtf8(JSON.stringify(payload));
  const ciphertext = await getCrypto().subtle.encrypt(
    {
      name: 'AES-GCM',
      iv,
      additionalData: buildDocAad(householdId, collectionName, docId),
    },
    dek,
    plaintext
  );

  return {
    __e2ee: 1,
    alg: 'AES-256-GCM',
    iv: bytesToBase64(iv),
    ct: bytesToBase64(new Uint8Array(ciphertext)),
  };
}

/**
 * Decrypts an AES-256-GCM EncryptedEnvelope after verifying its GCM authentication tag and AAD.
 */
export async function decryptPayload<T>(
  dek: CryptoKey,
  envelope: EncryptedEnvelope,
  householdId: string,
  collectionName: string,
  docId: string
): Promise<T> {
  const iv = base64ToBytes(envelope.iv);
  const ct = base64ToBytes(envelope.ct);
  const decrypted = await getCrypto().subtle.decrypt(
    {
      name: 'AES-GCM',
      iv,
      additionalData: buildDocAad(householdId, collectionName, docId),
    },
    dek,
    ct
  );
  const json = textDecoder.decode(decrypted);
  return JSON.parse(json) as T;
}
