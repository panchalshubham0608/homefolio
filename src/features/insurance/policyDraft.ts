/**
 * Zero-Knowledge Encrypted localStorage Draft Persistence for the Add Policy Wizard.
 *
 * Security invariants:
 * - In live E2EE households, drafts are ALWAYS encrypted with the in-memory household
 *   AES-256-GCM key (`vaultKey`) using AAD bound to `(householdId, 'drafts', 'policy-new')`
 *   before touching `localStorage`. Plaintext PII (policy numbers, member IDs, nominees)
 *   is NEVER written to `localStorage` when a household vault is active.
 * - Drafts are scoped per household ID and wiped automatically on save, discard, or sign-out.
 */

import type {
  CoverStructure,
  InsuranceType,
  LifePlanSubType,
  PolicyLoanCoverage,
  PolicyNominee,
  PremiumFrequency,
} from '../../types/finance';
import {
  decryptPayload,
  encryptPayload,
  isEncryptedEnvelope,
} from '../../services/vaultCrypto';

const DRAFT_KEY_PREFIX = 'homefolio:draft:policy:';
const DRAFT_COLLECTION = 'drafts';
const DRAFT_DOC_ID = 'policy-new';

export interface PolicyFormDraft {
  version: 1;
  savedAt: string;
  step: 0 | 1 | 2 | 3;
  // Step 1 — Basics & Identity
  type: InsuranceType;
  lifeSubType: LifePlanSubType;
  provider: string;
  policyName: string;
  policyNumber: string;
  memberId: string;
  employerName: string;
  ownerMemberUids: string[];
  extraInsuredRaw: string;
  // Step 2 — Coverage, Premium & Term
  sumAssured: string;
  coverStructure: CoverStructure;
  sumAssuredNote: string;
  premium: string;
  frequency: PremiumFrequency;
  premiumFinancedInLoan: boolean;
  startDate: string;
  expiryDate: string;
  premiumPaidUntilDate: string;
  premiumDueDate: string;
  riders: string[];
  isAcceleratedBenefit: boolean;
  // Step 3 — Loan Coverage, Nominees & Claims
  loanCoverages: PolicyLoanCoverage[];
  assignmentNotes: string;
  nomineeDetails: PolicyNominee[];
  mwpActEndorsed: boolean;
  contactLabel: string;
  contactPhone: string;
  contactEmail: string;
  exclusionsAndWaiting: string;
  claimInstructions: string;
}

interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
  readonly length: number;
  key(index: number): string | null;
}

function getDefaultStorage(): StorageLike | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // Storage unavailable (private mode or restricted context)
  }
  return null;
}

export function getPolicyDraftStorageKey(householdId: string): string {
  return `${DRAFT_KEY_PREFIX}${householdId}`;
}

export function hasStoredPolicyDraft(
  householdId: string,
  storage: StorageLike | null = getDefaultStorage()
): boolean {
  if (!householdId || !storage) return false;
  try {
    return Boolean(storage.getItem(getPolicyDraftStorageKey(householdId)));
  } catch {
    return false;
  }
}

export async function savePolicyDraftToStorage(params: {
  householdId: string;
  draft: PolicyFormDraft;
  dek: CryptoKey | null;
  allowPlaintextPreview: boolean;
  storage?: StorageLike | null;
}): Promise<boolean> {
  const storage = params.storage === undefined ? getDefaultStorage() : params.storage;
  if (!params.householdId || !storage) return false;

  const key = getPolicyDraftStorageKey(params.householdId);
  try {
    if (params.dek) {
      const envelope = await encryptPayload(
        params.dek,
        params.draft,
        params.householdId,
        DRAFT_COLLECTION,
        DRAFT_DOC_ID
      );
      storage.setItem(key, JSON.stringify(envelope));
      return true;
    }
    if (params.allowPlaintextPreview) {
      storage.setItem(key, JSON.stringify({ __previewDraft: 1, data: params.draft }));
      return true;
    }
    // Fail-closed: never persist unencrypted policy draft in a live household without vault key
    return false;
  } catch {
    return false;
  }
}

function isValidPolicyDraft(candidate: unknown): candidate is PolicyFormDraft {
  if (!candidate || typeof candidate !== 'object') return false;
  const d = candidate as Record<string, unknown>;
  return (
    d.version === 1 &&
    typeof d.savedAt === 'string' &&
    typeof d.step === 'number' &&
    d.step >= 0 &&
    d.step <= 3 &&
    typeof d.provider === 'string' &&
    typeof d.policyName === 'string' &&
    Array.isArray(d.nomineeDetails) &&
    Array.isArray(d.loanCoverages)
  );
}

export async function loadPolicyDraftFromStorage(params: {
  householdId: string;
  dek: CryptoKey | null;
  allowPlaintextPreview: boolean;
  storage?: StorageLike | null;
}): Promise<PolicyFormDraft | null> {
  const storage = params.storage === undefined ? getDefaultStorage() : params.storage;
  if (!params.householdId || !storage) return null;

  const key = getPolicyDraftStorageKey(params.householdId);
  let raw: string | null = null;
  try {
    raw = storage.getItem(key);
  } catch {
    return null;
  }
  if (!raw) return null;

  try {
    const parsed: unknown = JSON.parse(raw);
    if (isEncryptedEnvelope(parsed)) {
      if (!params.dek) return null;
      const decrypted = await decryptPayload<unknown>(
        params.dek,
        parsed,
        params.householdId,
        DRAFT_COLLECTION,
        DRAFT_DOC_ID
      );
      return isValidPolicyDraft(decrypted) ? decrypted : null;
    }
    if (
      params.allowPlaintextPreview &&
      parsed &&
      typeof parsed === 'object' &&
      (parsed as Record<string, unknown>).__previewDraft === 1
    ) {
      const inner = (parsed as Record<string, unknown>).data;
      return isValidPolicyDraft(inner) ? inner : null;
    }
    return null;
  } catch {
    return null;
  }
}

export function clearPolicyDraftFromStorage(
  householdId: string,
  storage: StorageLike | null = getDefaultStorage()
): void {
  if (!householdId || !storage) return;
  try {
    storage.removeItem(getPolicyDraftStorageKey(householdId));
  } catch {
    // Ignore storage errors
  }
}

export function clearAllPolicyDraftsFromStorage(
  storage: StorageLike | null = getDefaultStorage()
): void {
  if (!storage) return;
  try {
    const keysToDelete: string[] = [];
    for (let i = 0; i < storage.length; i += 1) {
      const k = storage.key(i);
      if (k && k.startsWith(DRAFT_KEY_PREFIX)) {
        keysToDelete.push(k);
      }
    }
    for (const k of keysToDelete) {
      storage.removeItem(k);
    }
  } catch {
    // Ignore storage errors
  }
}
