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

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(b64);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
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
