import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut as firebaseSignOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import { isFirebaseEnvConfigured } from '../config/firebaseEnv';
import { createSampleWorkspace } from '../data/seedData';
import {
  getFirebaseServices,
  toUserFacingFirebaseError,
} from '../services/firebase';
import {
  checkHouseholdExists,
  clearFinancialCollectionsInFirestore,
  createHouseholdForUser,
  createInviteInFirestore,
  decryptHouseholdSettings,
  deleteContactDoc,
  deleteDocumentMeta,
  deleteInvestmentDocs,
  deleteLoanDocs,
  deletePolicyDoc,
  deleteReminderDoc,
  encryptAllExistingRecordsInFirestore,
  fetchUserHouseholds,
  fetchUserProfile,
  joinHouseholdWithInviteCode,
  removeMemberFromFirestore,
  revokeInviteInFirestore,
  saveContactDoc,
  saveDocumentMeta,
  saveHouseholdFields,
  saveInvestmentDoc,
  saveInvestmentSnapshotDoc,
  saveLoanDoc,
  saveLoanEventDoc,
  savePolicyDoc,
  saveReminderDoc,
  saveUserHouseholdPasskeys,
  setActiveHouseholdForUser,
  subscribeHouseholdFinancialCollections,
  subscribeHouseholdHeader,
  updateMemberDriveAccessInFirestore,
  updateMemberRoleInFirestore,
  type HouseholdSummary,
} from '../services/firestoreService';
import {
  createHouseholdVault,
  createPasskeyEnrollmentSession,
  rotateVaultPassphrase,
  unlockVaultWithPasskeyPrf,
  unlockVaultWithPassphrase,
  unlockVaultWithRecoveryKey,
  type PasskeyEnrollmentSession,
} from '../services/vaultCrypto';
import {
  authenticatePasskeyForPrf,
  beginPasskeyPrfEnrollment,
  completePasskeyPrfVerification,
  isWebAuthnPasskeySupported,
  suggestPasskeyDeviceLabel,
} from '../services/vaultPasskey';
import {
  downloadDriveFileBlob,
  ensureHouseholdDriveFolders,
  ensureLoanDedicatedDriveFolder,
  ensurePolicyDedicatedDriveFolder,
  ensureSubfolderPathInDrive,
  requestGoogleDriveAccess,
  shareDriveFolderPrivately,
  trashDriveFile,
  uploadFileToDriveFolder,
  type DriveAccessSession,
} from '../services/googleDriveService';
import {
  buildLoanDriveFolderName,
  buildLoanDriveFolderPath,
} from '../features/loans/loanDocuments';
import {
  buildPolicyDriveFolderName,
  buildPolicyDriveFolderPath,
} from '../features/insurance/policyDocuments';
import {
  clearAllPolicyDraftsFromStorage,
  clearPolicyDraftFromStorage,
  hasStoredPolicyDraft,
  loadPolicyDraftFromStorage,
  savePolicyDraftToStorage,
  type PolicyFormDraft,
} from '../features/insurance/policyDraft';
import type {
  AuthMode,
  DocumentLink,
  EmergencyContact,
  EncryptedEnvelope,
  HouseholdDocument,
  HouseholdInvite,
  HouseholdMember,
  HouseholdSettings,
  HouseholdWorkspaceState,
  InsurancePolicy,
  Investment,
  InvestmentSnapshot,
  Loan,
  LoanEvent,
  MemberRole,
  OwnerLabel,
  PasskeyWrappedSlot,
  Reminder,
  StockLot,
  TaskComment,
  VaultStatus,
} from '../types/finance';
import {
  computeStockPositionFromLots,
  DEFAULT_USD_INR_FALLBACK,
} from '../features/investments/stockMath';
import {
  describeTaskChanges,
  formatTaskChangeLog,
} from '../features/tasks/taskActivity';
import { todayISO } from '../utils/format';
import { generateInviteCode, generateSecureId } from '../utils/validation';

export interface PasskeyEnrollmentState {
  source: 'gate' | 'settings';
  stage: 'create' | 'verify';
  label: string;
}

export interface AuthUserSummary {
  uid: string;
  email: string;
  displayName: string;
}

export type NewLoanInput = Omit<
  Loan,
  'id' | 'createdAt' | 'createdBy' | 'updatedAt' | 'updatedBy' | 'status' | 'flaggedForReview'
> & { flaggedForReview?: boolean };

export type NewLoanEventInput = Omit<LoanEvent, 'id' | 'createdAt' | 'createdBy'>;

export type NewPolicyInput = Omit<
  InsurancePolicy,
  | 'id'
  | 'createdAt'
  | 'createdBy'
  | 'updatedAt'
  | 'updatedBy'
  | 'status'
  | 'reviewNotes'
  | 'flaggedForReview'
> & { flaggedForReview?: boolean };

export type NewInvestmentInput = Omit<
  Investment,
  'id' | 'createdAt' | 'createdBy' | 'updatedAt' | 'updatedBy' | 'status' | 'flaggedForReview'
> & { flaggedForReview?: boolean };

export type NewSnapshotInput = Omit<InvestmentSnapshot, 'id' | 'createdAt' | 'createdBy'>;

export type NewDocumentInput = Omit<
  HouseholdDocument,
  'id' | 'createdAt' | 'createdBy' | 'updatedAt' | 'updatedBy' | 'uploadedAt'
>;

export interface UploadDocumentPayload {
  file: File;
  fileName: string;
  title: string;
  category: HouseholdDocument['category'];
  issuer: string;
  driveFolder: string;
  ownerLabelId: string;
  links: DocumentLink[];
  loanId?: string;
  policyId?: string;
  checklistKey?: string;
  financialYear?: string;
  effectiveDate?: string;
  expiryDate?: string;
  notes?: string;
}

export interface ReplaceDocumentMetadataUpdates {
  title?: string;
  category?: HouseholdDocument['category'];
  issuer?: string;
  ownerLabelId?: string;
  checklistKey?: string;
  financialYear?: string;
  effectiveDate?: string;
  expiryDate?: string;
  notes?: string;
}

export type NewReminderInput = Omit<
  Reminder,
  'id' | 'createdAt' | 'createdBy' | 'status' | 'completedAt' | 'completedBy'
>;

export type NewContactInput = Omit<
  EmergencyContact,
  'id' | 'createdAt' | 'createdBy' | 'updatedAt' | 'updatedBy'
>;

export interface InviteInput {
  inviteeName: string;
  email: string;
  relationship: string;
  role: Exclude<MemberRole, 'owner'>;
  grantDriveAccess: boolean;
  note?: string;
}

interface HouseholdContextValue {
  authMode: AuthMode;
  authChecking: boolean;
  authBusy: boolean;
  authError: string;
  clearAuthError: () => void;
  syncError: string;
  clearSyncError: () => void;
  authUser: AuthUserSummary | null;
  userHouseholds: HouseholdSummary[];
  isLiveFirestore: boolean;
  // Zero-knowledge E2EE vault state & actions
  vaultStatus: VaultStatus;
  vaultBusy: boolean;
  vaultError: string;
  clearVaultError: () => void;
  pendingRecoveryKey: string | null;
  unencryptedRecordCount: number;
  passkeySupported: boolean;
  householdPasskeys: PasskeyWrappedSlot[];
  passkeyEnrollment: PasskeyEnrollmentState | null;
  driveSessionActive: boolean;
  driveBusy: boolean;
  driveStatusMessage: string;
  driveError: string;
  clearDriveError: () => void;
  connectGoogleDrive: (options?: { loanId?: string; policyId?: string }) => Promise<boolean>;
  uploadDocumentWithDrive: (
    payload: UploadDocumentPayload
  ) => Promise<HouseholdDocument | null>;
  replaceDocumentFileWithDrive: (
    docId: string,
    file: File,
    safeName: string,
    metadataUpdates?: ReplaceDocumentMetadataUpdates
  ) => Promise<boolean>;
  loadDriveDocumentPreview: (docId: string) => Promise<string | null>;
  // Encrypted localStorage Policy form draft helpers
  hasPolicyDraft: boolean;
  savePolicyDraft: (draft: PolicyFormDraft) => Promise<boolean>;
  loadPolicyDraft: () => Promise<PolicyFormDraft | null>;
  clearPolicyDraft: () => void;
  setupHouseholdVault: (passphrase: string) => Promise<boolean>;
  acknowledgeRecoveryKey: () => void;
  unlockVault: (
    passphrase: string,
    options?: { enrollPasskey?: boolean }
  ) => Promise<boolean>;
  unlockWithPasskey: () => Promise<boolean>;
  preparePasskeyEnrollment: (
    currentPassphrase: string,
    customLabel?: string
  ) => Promise<boolean>;
  runPasskeyEnrollmentStep: () => Promise<'done' | 'verify' | 'error'>;
  cancelPasskeyEnrollment: () => void;
  removeHouseholdPasskey: (credentialId: string) => Promise<boolean>;
  unlockWithRecoveryKey: (
    recoveryKey: string,
    newPassphrase?: string
  ) => Promise<boolean>;
  changeVaultPassphrase: (
    currentPassphrase: string,
    newPassphrase: string
  ) => Promise<boolean>;
  lockVault: () => void;
  encryptLegacyRecords: () => Promise<number>;
  workspace: HouseholdWorkspaceState;
  currentMember: HouseholdMember;
  canWrite: boolean;
  canManageHousehold: boolean;
  // Auth & workspace lifecycle
  signInWithGoogle: () => Promise<void>;
  finishFirstTimeProfile: (displayName: string) => Promise<boolean>;
  acceptInviteCode: (inviteCode: string, displayName: string) => Promise<boolean>;
  switchHousehold: (householdId: string) => Promise<void>;
  startOnboarding: () => void;
  switchActiveMember: (uid: string) => void;
  resetSampleData: () => void;
  signOut: () => void;
  // Household profile & settings
  updateHouseholdMeta: (updates: {
    name?: string;
    driveConnected?: boolean;
    driveFolderName?: string;
  }) => void;
  updateSettings: (updates: Partial<HouseholdSettings>) => void;
  markHouseholdReviewed: () => void;
  updateEmergencyNote: (note: string) => void;
  markEmergencyReviewed: () => void;
  // Owner labels
  addOwnerLabel: (label: Omit<OwnerLabel, 'id'>) => void;
  removeOwnerLabel: (id: string) => void;
  // Family sharing & members
  inviteFamilyMember: (input: InviteInput) => HouseholdInvite;
  revokeInvite: (inviteId: string) => void;
  simulateAcceptInvite: (inviteId: string) => void;
  updateMemberRole: (uid: string, role: MemberRole) => void;
  toggleMemberDriveAccess: (uid: string) => void;
  removeMember: (uid: string) => void;
  // Loans
  createLoan: (input: NewLoanInput) => Loan;
  updateLoan: (id: string, input: Partial<NewLoanInput> & { flaggedForReview?: boolean }) => void;
  toggleArchiveLoan: (id: string) => void;
  deleteLoan: (id: string) => void;
  addLoanEvent: (input: NewLoanEventInput) => void;
  attachDocumentToLoanEvent: (eventId: string, documentId: string) => void;
  // Insurance
  createPolicy: (input: NewPolicyInput) => InsurancePolicy;
  updatePolicy: (id: string, input: Partial<NewPolicyInput> & { flaggedForReview?: boolean }) => void;
  toggleArchivePolicy: (id: string) => void;
  deletePolicy: (id: string) => void;
  recordPolicyReview: (policyId: string, note: string, clearFlag?: boolean) => void;
  // Investments
  createInvestment: (input: NewInvestmentInput) => Investment;
  updateInvestment: (id: string, input: Partial<NewInvestmentInput> & { flaggedForReview?: boolean }) => void;
  toggleArchiveInvestment: (id: string) => void;
  deleteInvestment: (id: string) => void;
  addInvestmentSnapshot: (input: NewSnapshotInput) => void;
  addStockLot: (
    investmentId: string,
    lot: Omit<StockLot, 'id'>,
    livePriceHint?: { price?: number; fxRate?: number }
  ) => void;
  updateStockLot: (
    investmentId: string,
    lotId: string,
    updates: Partial<Omit<StockLot, 'id'>>,
    livePriceHint?: { price?: number; fxRate?: number }
  ) => void;
  deleteStockLot: (
    investmentId: string,
    lotId: string,
    livePriceHint?: { price?: number; fxRate?: number }
  ) => void;
  convertStockToLotMode: (investmentId: string, openingDate?: string) => void;
  getFirebaseIdToken: () => Promise<string | null>;
  // Documents (Google Drive metadata persisted in Firestore)
  addDocument: (input: NewDocumentInput) => HouseholdDocument;
  replaceDocumentFile: (
    id: string,
    fileMeta: {
      fileName: string;
      driveFileId: string;
      mimeType: string;
      fileSizeBytes: number;
      localPreviewUrl?: string;
    }
  ) => void;
  updateDocumentLinks: (id: string, links: DocumentLink[]) => void;
  deleteDocument: (id: string) => void;
  // Reminders / Tasks
  addReminder: (input: NewReminderInput) => Reminder;
  addReminders: (inputs: NewReminderInput[]) => Reminder[];
  updateReminder: (id: string, input: Partial<NewReminderInput>) => void;
  addTaskComment: (taskId: string, text: string) => void;
  deleteTaskComment: (taskId: string, commentId: string) => void;
  toggleReminderComplete: (id: string) => void;
  deleteReminder: (id: string) => void;
  // Contacts
  addContact: (input: NewContactInput) => void;
  updateContact: (id: string, input: Partial<NewContactInput>) => void;
  deleteContact: (id: string) => void;
  // Danger zone
  clearAllHouseholdRecords: () => void;
  // Helpers
  getOwnerLabel: (id: string) => OwnerLabel | undefined;
}

const HouseholdContext = createContext<HouseholdContextValue | null>(null);

function createEmptyWorkspaceSkeleton(householdId: string, user: AuthUserSummary): HouseholdWorkspaceState {
  const today = todayISO();
  const selfLabelId = 'own_self';
  return {
    household: {
      id: householdId,
      name: 'Loading household…',
      defaultCurrency: 'INR',
      createdAt: today,
      createdBy: user.uid,
      isSampleData: false,
      drive: {
        connected: false,
        providerLabel: 'Google Drive (Not connected)',
        rootFolderName: 'Homefolio Vault',
        rootFolderIdMasked: 'Not linked yet',
        scope: 'drive.file',
        sharedWithMemberCount: 1,
        lastSyncedAt: today,
        subfolders: [],
      },
      settings: {
        staleThresholdDays: 60,
        expiryWarningMonths: 12,
        maskSensitiveByDefault: true,
        compactIndianNumbers: false,
        lastHouseholdReviewDate: today,
        emergencyLastReviewedDate: today,
        emergencyReviewedBy: user.displayName,
        emergencyWhatToDoFirst: '',
      },
    },
    ownerLabels: [{ id: selfLabelId, name: user.displayName.split(/\s+/)[0] || 'Self', relationship: 'Self', color: '#0F5C4D' }],
    members: [
      {
        uid: user.uid,
        role: 'owner',
        displayName: user.displayName,
        email: user.email,
        ownerLabelId: selfLabelId,
        relationship: 'Self',
        status: 'active',
        driveAccessGranted: true,
        joinedAt: today,
        lastActiveAt: today,
      },
    ],
    invites: [],
    loans: [],
    loanEvents: [],
    policies: [],
    investments: [],
    investmentSnapshots: [],
    documents: [],
    reminders: [],
    contacts: [],
  };
}

function toSummary(user: User): AuthUserSummary {
  const email = user.email ?? '';
  const fallbackName = email ? email.split('@')[0] : 'Member';
  return {
    uid: user.uid,
    email,
    displayName: user.displayName?.trim() || fallbackName,
  };
}

/**
 * Household state + live Firebase Authentication & Cloud Firestore sync provider.
 *
 * Security notes:
 * - Client-side `canWrite` / `canManageHousehold` are UX helpers only; authorization
 *   is enforced server-side in `firestore.rules`.
 * - Firestore is initialized with `memoryLocalCache()` in `src/services/firebase.ts`
 *   so sensitive financial records are not persisted offline in IndexedDB.
 * - Never log user objects, auth tokens, or financial payloads to console.
 */
export function HouseholdProvider({ children }: { children: ReactNode }) {
  const [authChecking, setAuthChecking] = useState<boolean>(() => isFirebaseEnvConfigured());
  const [authMode, setAuthMode] = useState<AuthMode>('signed_out');
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState('');
  const [syncError, setSyncError] = useState('');
  const [authUser, setAuthUser] = useState<AuthUserSummary | null>(null);
  const [activeHouseholdId, setActiveHouseholdId] = useState<string | null>(null);
  const [userHouseholds, setUserHouseholds] = useState<HouseholdSummary[]>([]);

  // Zero-knowledge E2EE in-memory vault state (never persisted to browser storage)
  const [vaultKey, setVaultKey] = useState<CryptoKey | null>(null);
  const [vaultBusy, setVaultBusy] = useState(false);
  const [vaultError, setVaultError] = useState('');
  const [pendingRecoveryKey, setPendingRecoveryKey] = useState<string | null>(null);
  const [headerLoadedHouseholdId, setHeaderLoadedHouseholdId] = useState<string | null>(null);
  const [unencryptedRecordCount, setUnencryptedRecordCount] = useState(0);
  const [userPasskeysByHousehold, setUserPasskeysByHousehold] = useState<
    Record<string, PasskeyWrappedSlot[]>
  >({});
  const [passkeyEnrollment, setPasskeyEnrollment] =
    useState<PasskeyEnrollmentState | null>(null);
  const [driveSessionActive, setDriveSessionActive] = useState(false);
  const [driveBusy, setDriveBusy] = useState(false);
  const [driveStatusMessage, setDriveStatusMessage] = useState('');
  const [driveError, setDriveError] = useState('');
  const [policyDraftRevision, setPolicyDraftRevision] = useState(0);

  const passkeySupported = useMemo(() => isWebAuthnPasskeySupported(), []);
  const householdPasskeys = useMemo(
    () => (activeHouseholdId ? userPasskeysByHousehold[activeHouseholdId] ?? [] : []),
    [activeHouseholdId, userPasskeysByHousehold]
  );

  const [workspace, setWorkspace] = useState<HouseholdWorkspaceState>(() =>
    createSampleWorkspace()
  );
  const [activeMemberUid, setActiveMemberUid] = useState<string>('');

  const workspaceRef = useRef(workspace);
  workspaceRef.current = workspace;
  const userHouseholdsRef = useRef(userHouseholds);
  userHouseholdsRef.current = userHouseholds;
  const vaultKeyRef = useRef<CryptoKey | null>(null);
  const passkeySessionRef = useRef<PasskeyEnrollmentSession | null>(null);
  const pendingPrfVerifyRef = useRef<{
    credentialId: string;
    prfSalt: Uint8Array<ArrayBuffer>;
    transports?: string[];
  } | null>(null);
  const rawSettingsRef = useRef<
    (HouseholdSettings & { emergencyWhatToDoFirstEncrypted?: EncryptedEnvelope }) | null
  >(null);
  const plaintextCountsRef = useRef<Record<string, number>>({});
  const activeBlobUrlsRef = useRef<Set<string>>(new Set());
  const localDocPreviewMapRef = useRef<Map<string, string>>(new Map());
  const firebaseUserRef = useRef<User | null>(null);
  const driveSessionRef = useRef<DriveAccessSession | null>(null);

  const isLiveFirestore = Boolean(activeHouseholdId && authUser);

  const clearAuthError = useCallback(() => setAuthError(''), []);
  const clearSyncError = useCallback(() => setSyncError(''), []);
  const clearVaultError = useCallback(() => setVaultError(''), []);
  const clearDriveError = useCallback(() => setDriveError(''), []);

  const setActiveVaultKey = useCallback((key: CryptoKey | null) => {
    vaultKeyRef.current = key;
    setVaultKey(key);
  }, []);

  const disposePasskeyEnrollment = useCallback(() => {
    passkeySessionRef.current?.dispose();
    passkeySessionRef.current = null;
    pendingPrfVerifyRef.current = null;
    setPasskeyEnrollment(null);
  }, []);

  const clearVaultMemory = useCallback(() => {
    vaultKeyRef.current = null;
    setVaultKey(null);
    setPendingRecoveryKey(null);
    disposePasskeyEnrollment();
    driveSessionRef.current = null;
    setDriveSessionActive(false);
    setDriveStatusMessage('');
    setDriveError('');
    setVaultError('');
    plaintextCountsRef.current = {};
    setUnencryptedRecordCount(0);
    rawSettingsRef.current = null;
  }, [disposePasskeyEnrollment]);

  useEffect(() => {
    return () => {
      passkeySessionRef.current?.dispose();
      passkeySessionRef.current = null;
      pendingPrfVerifyRef.current = null;
    };
  }, []);

  const vaultStatus: VaultStatus = useMemo(() => {
    if (!isLiveFirestore || !activeHouseholdId) return 'not_applicable';
    if (headerLoadedHouseholdId !== activeHouseholdId) return 'loading';
    if (pendingRecoveryKey) return 'needs_setup';
    if (!workspace.household.vault) return 'needs_setup';
    if (passkeyEnrollment?.source === 'gate') return 'locked';
    if (!vaultKey) return 'locked';
    return 'unlocked';
  }, [
    isLiveFirestore,
    activeHouseholdId,
    headerLoadedHouseholdId,
    pendingRecoveryKey,
    workspace.household.vault,
    passkeyEnrollment,
    vaultKey,
  ]);

  const revokeAllBlobUrls = useCallback(() => {
    for (const url of activeBlobUrlsRef.current) {
      URL.revokeObjectURL(url);
    }
    activeBlobUrlsRef.current.clear();
    localDocPreviewMapRef.current.clear();
  }, []);

  const runPersist = useCallback((op: Promise<unknown>, fallbackMessage: string) => {
    void op.then(
      () => {
        setSyncError('');
      },
      (err: unknown) => {
        setSyncError(toUserFacingFirebaseError(err, fallbackMessage));
      }
    );
  }, []);

  // Observe Firebase Authentication state
  useEffect(() => {
    if (!isFirebaseEnvConfigured()) {
      setAuthChecking(false);
      return;
    }

    let cancelled = false;
    const { auth } = getFirebaseServices();

    const unsubscribe = onAuthStateChanged(auth, (fbUser) => {
      firebaseUserRef.current = fbUser;

      if (!fbUser) {
        if (!cancelled) {
          clearVaultMemory();
          setHeaderLoadedHouseholdId(null);
          setAuthUser(null);
          setActiveHouseholdId(null);
          setUserHouseholds([]);
          setUserPasskeysByHousehold({});
          setActiveMemberUid('');
          setAuthMode('signed_out');
          setAuthChecking(false);
          setSyncError('');
        }
        return;
      }

      const summary = toSummary(fbUser);
      setAuthUser(summary);
      setActiveMemberUid(summary.uid);

      void (async () => {
        try {
          const profile = await fetchUserProfile(summary.uid);
          if (cancelled) return;
          setUserPasskeysByHousehold(profile?.vaultPasskeys ?? {});

          const allIds = [
            ...(profile?.activeHouseholdId ? [profile.activeHouseholdId] : []),
            ...(profile?.householdIds ?? []),
          ];
          const summaries = await fetchUserHouseholds(summary.uid, allIds);
          if (cancelled) return;
          setUserHouseholds(summaries);

          const preferredId =
            profile?.activeHouseholdId &&
            summaries.some((h) => h.id === profile.activeHouseholdId)
              ? profile.activeHouseholdId
              : summaries[0]?.id ?? null;

          if (preferredId) {
            const exists = await checkHouseholdExists(preferredId);
            if (cancelled) return;
            if (exists) {
              setWorkspace((prev) =>
                prev.household.id === preferredId
                  ? prev
                  : createEmptyWorkspaceSkeleton(preferredId, {
                      ...summary,
                      displayName: profile?.displayName || summary.displayName,
                    })
              );
              setActiveHouseholdId(preferredId);
              setAuthMode('authenticated');
              setAuthChecking(false);
              if (!window.location.hash || window.location.hash === '#/') {
                window.location.hash = '#/overview';
              }
              return;
            }
          }

          // First-time authenticated user: show display-name override / profile creation step
          setActiveHouseholdId(null);
          setAuthMode('onboarding');
          setAuthChecking(false);
        } catch (err: unknown) {
          if (cancelled) return;
          setAuthError(
            toUserFacingFirebaseError(
              err,
              'Signed in, but could not load your profile. Please try again.'
            )
          );
          setActiveHouseholdId(null);
          setUserHouseholds([]);
          setAuthMode('onboarding');
          setAuthChecking(false);
        }
      })();
    });

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [clearVaultMemory]);

  // 1. Live Firestore subscription for household header, vault metadata, members & invites
  useEffect(() => {
    if (!activeHouseholdId || !authUser) return;

    const unsubscribe = subscribeHouseholdHeader(activeHouseholdId, {
      onHouseholdDoc: (household, ownerLabels, rawSettings) => {
        rawSettingsRef.current = rawSettings;
        setHeaderLoadedHouseholdId(activeHouseholdId);

        const applyHeader = (resolvedSettings: HouseholdSettings) => {
          setWorkspace((prev) => ({
            ...prev,
            household: { ...household, settings: resolvedSettings },
            ownerLabels: ownerLabels.length > 0 ? ownerLabels : prev.ownerLabels,
          }));
        };

        if (vaultKeyRef.current && rawSettings.emergencyWhatToDoFirstEncrypted) {
          void decryptHouseholdSettings(
            activeHouseholdId,
            rawSettings,
            vaultKeyRef.current
          ).then(applyHeader);
        } else {
          applyHeader(household.settings);
        }
      },
      onMembers: (members) => {
        if (members.length === 0) return;
        setWorkspace((prev) => ({ ...prev, members }));
      },
      onInvites: (invites) => {
        setWorkspace((prev) => ({ ...prev, invites }));
      },
      onMissingHousehold: () => {
        clearVaultMemory();
        setHeaderLoadedHouseholdId(null);
        setActiveHouseholdId(null);
        setAuthMode('onboarding');
      },
      onError: (err: unknown) => {
        setSyncError(
          toUserFacingFirebaseError(
            err,
            'Live Firestore sync paused due to a connection or permissions error.'
          )
        );
      },
    });

    return () => {
      unsubscribe();
    };
  }, [activeHouseholdId, authUser, clearVaultMemory]);

  // 2. Live Firestore subscription for all 8 encrypted financial collections (ONLY when unlocked)
  useEffect(() => {
    if (!activeHouseholdId || !authUser || !vaultKey) return;

    let cancelled = false;
    plaintextCountsRef.current = {};

    // Decrypt emergency note as soon as the key is unlocked in memory
    if (rawSettingsRef.current) {
      void decryptHouseholdSettings(
        activeHouseholdId,
        rawSettingsRef.current,
        vaultKey
      ).then((resolvedSettings) => {
        if (cancelled) return;
        setWorkspace((prev) => ({
          ...prev,
          household: { ...prev.household, settings: resolvedSettings },
        }));
      });
    }

    const unsubscribe = subscribeHouseholdFinancialCollections(
      activeHouseholdId,
      vaultKey,
      {
        onLoans: (loans) => {
          setWorkspace((prev) => ({ ...prev, loans }));
        },
        onLoanEvents: (loanEvents) => {
          setWorkspace((prev) => ({ ...prev, loanEvents }));
        },
        onPolicies: (policies) => {
          setWorkspace((prev) => ({ ...prev, policies }));
        },
        onInvestments: (investments) => {
          setWorkspace((prev) => ({ ...prev, investments }));
        },
        onSnapshots: (investmentSnapshots) => {
          setWorkspace((prev) => ({ ...prev, investmentSnapshots }));
        },
        onDocuments: (documents) => {
          const merged = documents.map((d) => {
            const localUrl = localDocPreviewMapRef.current.get(d.id);
            return localUrl ? { ...d, localPreviewUrl: localUrl } : d;
          });
          setWorkspace((prev) => ({ ...prev, documents: merged }));
        },
        onReminders: (reminders) => {
          setWorkspace((prev) => ({ ...prev, reminders }));
        },
        onContacts: (contacts) => {
          setWorkspace((prev) => ({ ...prev, contacts }));
        },
        onPlaintextStats: (colName, count) => {
          plaintextCountsRef.current[colName] = count;
          const total = Object.values(plaintextCountsRef.current).reduce(
            (sum, val) => sum + val,
            0
          );
          setUnencryptedRecordCount(total);
        },
        onDecryptError: () => {
          setSyncError(
            'One or more encrypted records could not be decrypted with this household vault key.'
          );
        },
        onError: (err: unknown) => {
          setSyncError(
            toUserFacingFirebaseError(
              err,
              'Live Firestore sync paused due to a connection or permissions error.'
            )
          );
        },
      }
    );

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [activeHouseholdId, authUser, vaultKey]);

  const currentMember = useMemo<HouseholdMember>(() => {
    const matched = workspace.members.find((m) => m.uid === activeMemberUid);
    if (matched) return matched;
    if (authUser) {
      const byAuth = workspace.members.find((m) => m.uid === authUser.uid);
      if (byAuth) return byAuth;
      return {
        uid: authUser.uid,
        role: 'owner',
        displayName: authUser.displayName,
        email: authUser.email,
        ownerLabelId: workspace.ownerLabels[0]?.id ?? 'own_self',
        relationship: 'Self',
        status: 'active',
        driveAccessGranted: true,
        joinedAt: todayISO(),
        lastActiveAt: todayISO(),
      };
    }
    return workspace.members[0];
  }, [workspace.members, workspace.ownerLabels, activeMemberUid, authUser]);

  const actorName = currentMember?.displayName ?? authUser?.displayName ?? 'Member';
  const canManageHousehold = currentMember?.role === 'owner';
  const canWrite = currentMember?.role === 'owner' || currentMember?.role === 'member';

  // Helper to sync bidirectional loan <-> policy links
  const syncLinksFromLoan = (
    policies: InsurancePolicy[],
    loanId: string,
    linkedPolicyIds: string[]
  ): { nextPolicies: InsurancePolicy[]; changed: InsurancePolicy[] } => {
    const linkedSet = new Set(linkedPolicyIds);
    const changed: InsurancePolicy[] = [];
    const nextPolicies = policies.map((pol) => {
      const hasLoan = pol.linkedLoanIds.includes(loanId);
      const shouldHave = linkedSet.has(pol.id);
      if (hasLoan === shouldHave) return pol;
      const updated: InsurancePolicy = {
        ...pol,
        linkedLoanIds: shouldHave
          ? [...pol.linkedLoanIds, loanId]
          : pol.linkedLoanIds.filter((id) => id !== loanId),
      };
      changed.push(updated);
      return updated;
    });
    return { nextPolicies, changed };
  };

  const syncLinksFromPolicy = (
    loans: Loan[],
    policyId: string,
    linkedLoanIds: string[]
  ): { nextLoans: Loan[]; changed: Loan[] } => {
    const linkedSet = new Set(linkedLoanIds);
    const changed: Loan[] = [];
    const nextLoans = loans.map((loan) => {
      const hasPol = loan.linkedPolicyIds.includes(policyId);
      const shouldHave = linkedSet.has(loan.id);
      if (hasPol === shouldHave) return loan;
      const updated: Loan = {
        ...loan,
        linkedPolicyIds: shouldHave
          ? [...loan.linkedPolicyIds, policyId]
          : loan.linkedPolicyIds.filter((id) => id !== policyId),
      };
      changed.push(updated);
      return updated;
    });
    return { nextLoans, changed };
  };

  const signInWithGoogle = useCallback(async () => {
    setAuthError('');
    if (!isFirebaseEnvConfigured()) {
      setAuthError(
        'Firebase environment variables are missing. Add VITE_FIREBASE_* values to .env.local and restart the dev server.'
      );
      return;
    }
    setAuthBusy(true);
    try {
      const { auth, googleProvider } = getFirebaseServices();
      await signInWithPopup(auth, googleProvider);
      // onAuthStateChanged routes returning users to #/overview and new users to display-name confirmation
    } catch (err: unknown) {
      setAuthError(
        toUserFacingFirebaseError(err, 'Google sign-in failed. Please try again.')
      );
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const finishFirstTimeProfile = useCallback(
    async (displayName: string): Promise<boolean> => {
      if (!authUser) return false;
      const cleanName = displayName.trim();
      setAuthError('');
      setAuthBusy(true);
      try {
        const fbUser = firebaseUserRef.current;
        if (fbUser && cleanName !== (fbUser.displayName ?? '')) {
          await updateProfile(fbUser, { displayName: cleanName });
        }
        const firstName = cleanName.split(/\s+/)[0] || cleanName;
        const householdName = `${firstName}’s Household`;

        const { householdId, initialState } = await createHouseholdForUser({
          uid: authUser.uid,
          email: authUser.email,
          displayName: cleanName,
          householdName,
        });

        clearVaultMemory();
        setHeaderLoadedHouseholdId(null);
        setAuthUser({ ...authUser, displayName: cleanName });
        setWorkspace(initialState);
        setUserHouseholds((prev) => [
          ...prev.filter((h) => h.id !== householdId),
          { id: householdId, name: householdName, role: 'owner' },
        ]);
        setActiveMemberUid(authUser.uid);
        setActiveHouseholdId(householdId);
        setAuthMode('authenticated');
        setSyncError('');
        return true;
      } catch (err: unknown) {
        setAuthError(
          toUserFacingFirebaseError(
            err,
            'Could not create your profile. Please check your connection and try again.'
          )
        );
        return false;
      } finally {
        setAuthBusy(false);
      }
    },
    [authUser, clearVaultMemory]
  );

  const acceptInviteCode = useCallback(
    async (inviteCode: string, displayName: string): Promise<boolean> => {
      if (!authUser) return false;
      const cleanName = displayName.trim() || authUser.displayName;
      setAuthError('');
      setAuthBusy(true);
      try {
        const fbUser = firebaseUserRef.current;
        if (fbUser && cleanName !== (fbUser.displayName ?? '')) {
          await updateProfile(fbUser, { displayName: cleanName });
        }
        const existingIds = [
          ...(activeHouseholdId ? [activeHouseholdId] : []),
          ...userHouseholdsRef.current.map((h) => h.id),
        ];
        const joined = await joinHouseholdWithInviteCode({
          uid: authUser.uid,
          email: authUser.email,
          displayName: cleanName,
          inviteCode,
          existingHouseholdIds: existingIds,
        });
        clearVaultMemory();
        setHeaderLoadedHouseholdId(null);
        setAuthUser({ ...authUser, displayName: cleanName });
        setUserHouseholds((prev) => [
          ...prev.filter((h) => h.id !== joined.id),
          joined,
        ]);
        setWorkspace(
          createEmptyWorkspaceSkeleton(joined.id, { ...authUser, displayName: cleanName })
        );
        setActiveMemberUid(authUser.uid);
        setActiveHouseholdId(joined.id);
        setAuthMode('authenticated');
        setSyncError('');
        return true;
      } catch (err: unknown) {
        if (err instanceof Error) {
          if (err.message === 'INVITE_NOT_FOUND') {
            setAuthError('Invite code not found. Double-check the code with your household owner.');
            return false;
          }
          if (err.message === 'INVITE_USED') {
            setAuthError('This invite has already been used or revoked.');
            return false;
          }
          if (err.message === 'INVITE_EMAIL_MISMATCH') {
            setAuthError('This invite was sent to a different Google email address.');
            return false;
          }
          if (err.message === 'INVITE_EXPIRED') {
            setAuthError('This invite code has expired. Ask the household owner for a new invite.');
            return false;
          }
          if (err.message === 'ALREADY_MEMBER') {
            setAuthError('You are already a member of this household.');
            return false;
          }
        }
        setAuthError(
          toUserFacingFirebaseError(
            err,
            'Could not verify this invite code. Make sure it was sent to your signed-in Google email.'
          )
        );
        return false;
      } finally {
        setAuthBusy(false);
      }
    },
    [authUser, activeHouseholdId, clearVaultMemory]
  );

  const switchHousehold = useCallback(
    async (householdId: string): Promise<void> => {
      if (!authUser || householdId === activeHouseholdId) return;
      revokeAllBlobUrls();
      clearVaultMemory();
      setHeaderLoadedHouseholdId(null);
      setSyncError('');
      setWorkspace(createEmptyWorkspaceSkeleton(householdId, authUser));
      setActiveMemberUid(authUser.uid);
      setActiveHouseholdId(householdId);
      runPersist(
        setActiveHouseholdForUser(authUser.uid, householdId),
        'Switched household locally, but could not save your default selection.'
      );
    },
    [authUser, activeHouseholdId, revokeAllBlobUrls, clearVaultMemory, runPersist]
  );

  const startOnboarding = useCallback(() => {
    setAuthError('');
    setAuthMode('onboarding');
  }, []);

  const switchActiveMember = useCallback((uid: string) => {
    setActiveMemberUid(uid);
  }, []);

  const resetSampleData = useCallback(() => {
    // Only available locally when not connected to a live Firestore household
    if (activeHouseholdId) {
      setSyncError('Sample data reset is disabled while connected to a live Firestore household.');
      return;
    }
    revokeAllBlobUrls();
    const sample = createSampleWorkspace();
    setWorkspace(sample);
    setActiveMemberUid('uid_arjun');
  }, [activeHouseholdId, revokeAllBlobUrls]);

  const signOut = useCallback(() => {
    clearAllPolicyDraftsFromStorage();
    setPolicyDraftRevision((r) => r + 1);
    revokeAllBlobUrls();
    clearVaultMemory();
    setHeaderLoadedHouseholdId(null);
    setActiveHouseholdId(null);
    setAuthUser(null);
    setActiveMemberUid('');
    setAuthMode('signed_out');
    setSyncError('');
    setAuthError('');

    const finishRedirect = () => {
      window.location.hash = '';
      window.location.assign('/');
    };

    if (isFirebaseEnvConfigured()) {
      const { auth } = getFirebaseServices();
      void firebaseSignOut(auth).finally(finishRedirect);
    } else {
      finishRedirect();
    }
  }, [revokeAllBlobUrls, clearVaultMemory]);

  // Zero-knowledge E2EE Vault actions
  const setupHouseholdVault = useCallback(
    async (passphrase: string): Promise<boolean> => {
      if (!activeHouseholdId || !canManageHousehold) return false;
      setVaultError('');
      setVaultBusy(true);
      try {
        const { dek, vaultMeta, recoveryKey } = await createHouseholdVault({
          householdId: activeHouseholdId,
          passphrase,
          enabledBy: actorName,
          enabledAt: todayISO(),
        });
        await saveHouseholdFields(activeHouseholdId, { vault: vaultMeta });
        await encryptAllExistingRecordsInFirestore(activeHouseholdId, dek);

        setWorkspace((prev) => ({
          ...prev,
          household: { ...prev.household, vault: vaultMeta },
        }));
        setActiveVaultKey(dek);
        setPendingRecoveryKey(recoveryKey);
        setUnencryptedRecordCount(0);
        return true;
      } catch (err: unknown) {
        setVaultError(
          err instanceof Error
            ? err.message
            : 'Could not enable vault encryption. Please try again.'
        );
        return false;
      } finally {
        setVaultBusy(false);
      }
    },
    [activeHouseholdId, canManageHousehold, actorName, setActiveVaultKey]
  );

  const acknowledgeRecoveryKey = useCallback(() => {
    setPendingRecoveryKey(null);
  }, []);

  const unlockVault = useCallback(
    async (
      passphrase: string,
      options?: { enrollPasskey?: boolean }
    ): Promise<boolean> => {
      const vaultMeta = workspaceRef.current.household.vault;
      if (!activeHouseholdId || !vaultMeta) return false;
      setVaultError('');
      setVaultBusy(true);
      try {
        if (options?.enrollPasskey && passkeySupported && authUser) {
          const { dek, session } = await createPasskeyEnrollmentSession({
            vaultMeta,
            passphrase,
            householdId: activeHouseholdId,
          });
          passkeySessionRef.current?.dispose();
          passkeySessionRef.current = session;
          pendingPrfVerifyRef.current = null;
          setActiveVaultKey(dek);
          setPasskeyEnrollment({
            source: 'gate',
            stage: 'create',
            label: suggestPasskeyDeviceLabel(),
          });
          return true;
        }

        const dek = await unlockVaultWithPassphrase(
          vaultMeta,
          passphrase,
          activeHouseholdId
        );
        setActiveVaultKey(dek);
        return true;
      } catch {
        setVaultError('Incorrect vault passphrase. Please try again or use your Recovery Key.');
        return false;
      } finally {
        setVaultBusy(false);
      }
    },
    [activeHouseholdId, authUser, passkeySupported, setActiveVaultKey]
  );

  const unlockWithPasskey = useCallback(async (): Promise<boolean> => {
    if (!activeHouseholdId || !passkeySupported) return false;
    const slots = userPasskeysByHousehold[activeHouseholdId] ?? [];
    if (slots.length === 0) {
      setVaultError('No passkey is registered for this household yet.');
      return false;
    }
    setVaultError('');
    setVaultBusy(true);
    let prfOutput: Uint8Array<ArrayBuffer> | null = null;
    try {
      const authResult = await authenticatePasskeyForPrf(slots);
      prfOutput = authResult.prfOutput;
      const dek = await unlockVaultWithPasskeyPrf({
        slot: authResult.matchedSlot,
        prfOutput: authResult.prfOutput,
        householdId: activeHouseholdId,
      });
      setActiveVaultKey(dek);
      return true;
    } catch (err: unknown) {
      setVaultError(
        err instanceof Error
          ? err.message
          : 'Passkey unlock failed. Enter your Vault Passphrase instead.'
      );
      return false;
    } finally {
      prfOutput?.fill(0);
      setVaultBusy(false);
    }
  }, [activeHouseholdId, passkeySupported, setActiveVaultKey, userPasskeysByHousehold]);

  const preparePasskeyEnrollment = useCallback(
    async (currentPassphrase: string, customLabel?: string): Promise<boolean> => {
      const vaultMeta = workspaceRef.current.household.vault;
      if (!activeHouseholdId || !vaultMeta || !authUser) return false;
      if (!passkeySupported) {
        setVaultError(
          'Passkey quick unlock requires a modern browser over HTTPS (or localhost).'
        );
        return false;
      }
      setVaultError('');
      setVaultBusy(true);
      try {
        const { session } = await createPasskeyEnrollmentSession({
          vaultMeta,
          passphrase: currentPassphrase,
          householdId: activeHouseholdId,
        });
        passkeySessionRef.current?.dispose();
        passkeySessionRef.current = session;
        pendingPrfVerifyRef.current = null;
        setPasskeyEnrollment({
          source: 'settings',
          stage: 'create',
          label: customLabel?.trim() || suggestPasskeyDeviceLabel(),
        });
        return true;
      } catch {
        setVaultError('Vault passphrase is incorrect.');
        return false;
      } finally {
        setVaultBusy(false);
      }
    },
    [activeHouseholdId, authUser, passkeySupported]
  );

  const runPasskeyEnrollmentStep = useCallback(async (): Promise<
    'done' | 'verify' | 'error'
  > => {
    const session = passkeySessionRef.current;
    const state = passkeyEnrollment;
    if (!activeHouseholdId || !authUser || !session || !state) {
      setVaultError('Passkey setup session expired. Please enter your passphrase again.');
      disposePasskeyEnrollment();
      return 'error';
    }
    setVaultError('');
    setVaultBusy(true);
    try {
      const existing = userPasskeysByHousehold[activeHouseholdId] ?? [];

      if (state.stage === 'create') {
        const result = await beginPasskeyPrfEnrollment({
          uid: authUser.uid,
          email: authUser.email,
          displayName: authUser.displayName,
          householdId: activeHouseholdId,
          householdName: workspaceRef.current.household.name || 'Household',
          existingCredentialIds: existing.map((s) => s.credentialId),
        });

        if (result.status === 'needs_verification') {
          pendingPrfVerifyRef.current = {
            credentialId: result.credentialId,
            prfSalt: result.prfSalt,
            transports: result.transports,
          };
          setPasskeyEnrollment((prev) =>
            prev ? { ...prev, stage: 'verify' } : prev
          );
          return 'verify';
        }

        const passkeySlot = await session.wrapWithPrf({
          credentialId: result.credentialId,
          prfSalt: result.prfSalt,
          prfOutput: result.prfOutput,
          label: state.label,
          transports: result.transports,
          createdAt: todayISO(),
        });
        const nextSlots = [...existing, passkeySlot];
        await saveUserHouseholdPasskeys(authUser.uid, activeHouseholdId, nextSlots);
        setUserPasskeysByHousehold((prev) => ({
          ...prev,
          [activeHouseholdId]: nextSlots,
        }));
        disposePasskeyEnrollment();
        return 'done';
      }

      // Stage === 'verify': fresh user gesture for credentials.get() PRF evaluation
      const pendingVerify = pendingPrfVerifyRef.current;
      if (!pendingVerify) {
        setVaultError('Passkey verification state was lost. Please try again.');
        setPasskeyEnrollment((prev) => (prev ? { ...prev, stage: 'create' } : prev));
        return 'error';
      }

      const prfOutput = await completePasskeyPrfVerification(pendingVerify);
      const passkeySlot = await session.wrapWithPrf({
        credentialId: pendingVerify.credentialId,
        prfSalt: pendingVerify.prfSalt,
        prfOutput,
        label: state.label,
        transports: pendingVerify.transports,
        createdAt: todayISO(),
      });
      const nextSlots = [...existing, passkeySlot];
      await saveUserHouseholdPasskeys(authUser.uid, activeHouseholdId, nextSlots);
      setUserPasskeysByHousehold((prev) => ({
        ...prev,
        [activeHouseholdId]: nextSlots,
      }));
      disposePasskeyEnrollment();
      return 'done';
    } catch (err: unknown) {
      setVaultError(
        err instanceof Error
          ? err.message
          : 'Could not enable passkey quick unlock on this device.'
      );
      return 'error';
    } finally {
      setVaultBusy(false);
    }
  }, [
    activeHouseholdId,
    authUser,
    passkeyEnrollment,
    userPasskeysByHousehold,
    disposePasskeyEnrollment,
  ]);

  const cancelPasskeyEnrollment = useCallback(() => {
    disposePasskeyEnrollment();
    setVaultError('');
  }, [disposePasskeyEnrollment]);

  const removeHouseholdPasskey = useCallback(
    async (credentialId: string): Promise<boolean> => {
      if (!activeHouseholdId || !authUser) return false;
      setVaultError('');
      setVaultBusy(true);
      try {
        const existing = userPasskeysByHousehold[activeHouseholdId] ?? [];
        const nextSlots = existing.filter((s) => s.credentialId !== credentialId);
        await saveUserHouseholdPasskeys(authUser.uid, activeHouseholdId, nextSlots);
        setUserPasskeysByHousehold((prev) => ({
          ...prev,
          [activeHouseholdId]: nextSlots,
        }));
        return true;
      } catch (err: unknown) {
        setVaultError(
          toUserFacingFirebaseError(err, 'Could not remove passkey. Please try again.')
        );
        return false;
      } finally {
        setVaultBusy(false);
      }
    },
    [activeHouseholdId, authUser, userPasskeysByHousehold]
  );

  const unlockWithRecoveryKey = useCallback(
    async (recoveryKeyInput: string, newPassphrase?: string): Promise<boolean> => {
      const vaultMeta = workspaceRef.current.household.vault;
      if (!activeHouseholdId || !vaultMeta) return false;
      setVaultError('');
      setVaultBusy(true);
      try {
        if (newPassphrase && canManageHousehold) {
          const { dek, updatedVaultMeta } = await rotateVaultPassphrase({
            vaultMeta,
            householdId: activeHouseholdId,
            recoveryKey: recoveryKeyInput,
            newPassphrase,
            rotatedAt: todayISO(),
          });
          await saveHouseholdFields(activeHouseholdId, { vault: updatedVaultMeta });
          setWorkspace((prev) => ({
            ...prev,
            household: { ...prev.household, vault: updatedVaultMeta },
          }));
          setActiveVaultKey(dek);
          return true;
        }
        const dek = await unlockVaultWithRecoveryKey(
          vaultMeta,
          recoveryKeyInput,
          activeHouseholdId
        );
        setActiveVaultKey(dek);
        return true;
      } catch {
        setVaultError(
          'Recovery key could not unlock this household vault. Double-check all characters.'
        );
        return false;
      } finally {
        setVaultBusy(false);
      }
    },
    [activeHouseholdId, canManageHousehold, setActiveVaultKey]
  );

  const changeVaultPassphrase = useCallback(
    async (currentPassphrase: string, newPassphrase: string): Promise<boolean> => {
      const vaultMeta = workspaceRef.current.household.vault;
      if (!activeHouseholdId || !vaultMeta || !canManageHousehold) return false;
      setVaultError('');
      setVaultBusy(true);
      try {
        const { dek, updatedVaultMeta } = await rotateVaultPassphrase({
          vaultMeta,
          householdId: activeHouseholdId,
          currentPassphrase,
          newPassphrase,
          rotatedAt: todayISO(),
        });
        await saveHouseholdFields(activeHouseholdId, { vault: updatedVaultMeta });
        setWorkspace((prev) => ({
          ...prev,
          household: { ...prev.household, vault: updatedVaultMeta },
        }));
        setActiveVaultKey(dek);
        return true;
      } catch {
        setVaultError('Current vault passphrase is incorrect.');
        return false;
      } finally {
        setVaultBusy(false);
      }
    },
    [activeHouseholdId, canManageHousehold, setActiveVaultKey]
  );

  const lockVault = useCallback(() => {
    revokeAllBlobUrls();
    clearVaultMemory();
    setWorkspace((prev) => ({
      ...prev,
      household: {
        ...prev.household,
        settings: { ...prev.household.settings, emergencyWhatToDoFirst: '' },
      },
      loans: [],
      loanEvents: [],
      policies: [],
      investments: [],
      investmentSnapshots: [],
      documents: [],
      reminders: [],
      contacts: [],
    }));
  }, [revokeAllBlobUrls, clearVaultMemory]);

  const encryptLegacyRecords = useCallback(async (): Promise<number> => {
    const dek = vaultKeyRef.current;
    if (!activeHouseholdId || !dek || !canWrite) return 0;
    setVaultBusy(true);
    setVaultError('');
    try {
      const { encryptedCount } = await encryptAllExistingRecordsInFirestore(
        activeHouseholdId,
        dek
      );
      plaintextCountsRef.current = {};
      setUnencryptedRecordCount(0);
      return encryptedCount;
    } catch (err: unknown) {
      setSyncError(
        toUserFacingFirebaseError(err, 'Failed to encrypt legacy records.')
      );
      return 0;
    } finally {
      setVaultBusy(false);
    }
  }, [activeHouseholdId, canWrite]);

  // Household settings
  const updateHouseholdMeta = useCallback(
    (updates: { name?: string; driveConnected?: boolean; driveFolderName?: string }) => {
      if (!canManageHousehold) return;
      const prev = workspaceRef.current;
      const nextFolder = updates.driveFolderName?.trim() || prev.household.drive.rootFolderName;
      const nextConnected =
        updates.driveConnected !== undefined ? updates.driveConnected : prev.household.drive.connected;
      const nextName = updates.name?.trim() || prev.household.name;
      const nextDrive = {
        ...prev.household.drive,
        connected: nextConnected,
        providerLabel: nextConnected
          ? 'Google Drive (Connected)'
          : 'Google Drive (Not connected)',
        rootFolderName: nextFolder,
        rootFolderIdMasked: nextConnected ? '1aB9•••••7xQ2' : 'Not linked yet',
        lastSyncedAt: todayISO(),
      };
      setWorkspace((curr) => ({
        ...curr,
        household: { ...curr.household, name: nextName, drive: nextDrive },
      }));
      if (updates.name?.trim()) {
        setUserHouseholds((list) =>
          list.map((h) => (h.id === prev.household.id ? { ...h, name: nextName } : h))
        );
      }
      if (activeHouseholdId) {
        runPersist(
          saveHouseholdFields(activeHouseholdId, { name: nextName, drive: nextDrive }),
          'Failed to save household profile.'
        );
      }
    },
    [canManageHousehold, activeHouseholdId, runPersist]
  );

  const updateSettings = useCallback(
    (updates: Partial<HouseholdSettings>) => {
      if (!canWrite) return;
      const nextSettings: HouseholdSettings = {
        ...workspaceRef.current.household.settings,
        ...updates,
      };
      setWorkspace((prev) => ({
        ...prev,
        household: { ...prev.household, settings: nextSettings },
      }));
      if (activeHouseholdId) {
        runPersist(
          saveHouseholdFields(
            activeHouseholdId,
            { settings: nextSettings },
            vaultKeyRef.current
          ),
          'Failed to save household settings.'
        );
      }
    },
    [canWrite, activeHouseholdId, runPersist]
  );

  const markHouseholdReviewed = useCallback(() => {
    updateSettings({ lastHouseholdReviewDate: todayISO() });
  }, [updateSettings]);

  const updateEmergencyNote = useCallback(
    (note: string) => {
      if (!canManageHousehold) return;
      const today = todayISO();
      updateSettings({
        emergencyWhatToDoFirst: note,
        emergencyLastReviewedDate: today,
        emergencyReviewedBy: actorName,
      });
    },
    [canManageHousehold, actorName, updateSettings]
  );

  const markEmergencyReviewed = useCallback(() => {
    const today = todayISO();
    const nextSettings: HouseholdSettings = {
      ...workspaceRef.current.household.settings,
      emergencyLastReviewedDate: today,
      emergencyReviewedBy: actorName,
    };
    setWorkspace((prev) => ({
      ...prev,
      household: { ...prev.household, settings: nextSettings },
    }));
    if (activeHouseholdId && canWrite) {
      runPersist(
        saveHouseholdFields(
          activeHouseholdId,
          { settings: nextSettings },
          vaultKeyRef.current
        ),
        'Failed to update emergency review date.'
      );
    }
  }, [actorName, activeHouseholdId, canWrite, runPersist]);

  // Owner labels
  const addOwnerLabel = useCallback(
    (label: Omit<OwnerLabel, 'id'>) => {
      if (!canManageHousehold) return;
      const nextLabels = [...workspaceRef.current.ownerLabels, { ...label, id: generateSecureId('own') }];
      setWorkspace((prev) => ({ ...prev, ownerLabels: nextLabels }));
      if (activeHouseholdId) {
        runPersist(
          saveHouseholdFields(activeHouseholdId, { ownerLabels: nextLabels }),
          'Failed to add owner label.'
        );
      }
    },
    [canManageHousehold, activeHouseholdId, runPersist]
  );

  const removeOwnerLabel = useCallback(
    (id: string) => {
      if (!canManageHousehold) return;
      if (workspaceRef.current.ownerLabels.length <= 1) return;
      const nextLabels = workspaceRef.current.ownerLabels.filter((o) => o.id !== id);
      setWorkspace((prev) => ({ ...prev, ownerLabels: nextLabels }));
      if (activeHouseholdId) {
        runPersist(
          saveHouseholdFields(activeHouseholdId, { ownerLabels: nextLabels }),
          'Failed to remove owner label.'
        );
      }
    },
    [canManageHousehold, activeHouseholdId, runPersist]
  );

  // Family sharing & members
  const inviteFamilyMember = useCallback(
    (input: InviteInput): HouseholdInvite => {
      const today = todayISO();
      const expiry = new Date();
      expiry.setDate(expiry.getDate() + 7);
      const invite: HouseholdInvite = {
        id: generateSecureId('inv'),
        inviteeName: input.inviteeName.trim(),
        email: input.email.trim().toLowerCase(),
        relationship: input.relationship.trim() || 'Family',
        role: input.role,
        grantDriveAccess: input.grantDriveAccess,
        inviteCode: generateInviteCode(),
        status: 'pending',
        createdAt: today,
        createdBy: actorName,
        expiresAt: expiry.toISOString().slice(0, 10),
        note: input.note?.trim() || undefined,
      };
      if (canManageHousehold) {
        setWorkspace((prev) => ({ ...prev, invites: [invite, ...prev.invites] }));
        if (activeHouseholdId) {
          runPersist(
            createInviteInFirestore(
              activeHouseholdId,
              workspaceRef.current.household.name,
              invite
            ),
            'Failed to create invitation in Firestore.'
          );
        }
      }
      return invite;
    },
    [actorName, canManageHousehold, activeHouseholdId, runPersist]
  );

  const revokeInvite = useCallback(
    (inviteId: string) => {
      if (!canManageHousehold) return;
      const target = workspaceRef.current.invites.find((i) => i.id === inviteId);
      setWorkspace((prev) => ({
        ...prev,
        invites: prev.invites.map((inv) =>
          inv.id === inviteId ? { ...inv, status: 'revoked' } : inv
        ),
      }));
      if (activeHouseholdId && target) {
        runPersist(
          revokeInviteInFirestore(activeHouseholdId, inviteId, target.inviteCode),
          'Failed to revoke invitation.'
        );
      }
    },
    [canManageHousehold, activeHouseholdId, runPersist]
  );

  const simulateAcceptInvite = useCallback(
    (inviteId: string) => {
      if (!canManageHousehold || activeHouseholdId) return;
      const today = todayISO();
      setWorkspace((prev) => {
        const inv = prev.invites.find((i) => i.id === inviteId);
        if (!inv || inv.status !== 'pending') return prev;
        const newLabelId = generateSecureId('own');
        const newMember: HouseholdMember = {
          uid: generateSecureId('uid'),
          role: inv.role,
          displayName: inv.inviteeName,
          email: inv.email,
          ownerLabelId: newLabelId,
          relationship: inv.relationship,
          status: 'active',
          driveAccessGranted: inv.grantDriveAccess,
          joinedAt: today,
          lastActiveAt: today,
        };
        const nextMembers = [...prev.members, newMember];
        return {
          ...prev,
          ownerLabels: [
            ...prev.ownerLabels,
            {
              id: newLabelId,
              name: inv.inviteeName.split(/\s+/)[0] || inv.inviteeName,
              relationship: inv.relationship,
              color: '#3A5A40',
            },
          ],
          members: nextMembers,
          invites: prev.invites.map((i) =>
            i.id === inviteId ? { ...i, status: 'accepted' } : i
          ),
          household: {
            ...prev.household,
            drive: {
              ...prev.household.drive,
              sharedWithMemberCount: nextMembers.filter((m) => m.driveAccessGranted).length,
            },
          },
        };
      });
    },
    [canManageHousehold, activeHouseholdId]
  );

  const updateMemberRole = useCallback(
    (uid: string, role: MemberRole) => {
      if (!canManageHousehold) return;
      const prev = workspaceRef.current;
      const ownerCount = prev.members.filter((m) => m.role === 'owner').length;
      const target = prev.members.find((m) => m.uid === uid);
      if (!target) return;
      if (target.role === 'owner' && role !== 'owner' && ownerCount <= 1) return;
      setWorkspace((curr) => ({
        ...curr,
        members: curr.members.map((m) => (m.uid === uid ? { ...m, role } : m)),
      }));
      if (activeHouseholdId) {
        runPersist(
          updateMemberRoleInFirestore(activeHouseholdId, uid, role),
          'Failed to update member role.'
        );
      }
    },
    [canManageHousehold, activeHouseholdId, runPersist]
  );

  const toggleMemberDriveAccess = useCallback(
    (uid: string) => {
      if (!canManageHousehold) return;
      const prev = workspaceRef.current;
      const target = prev.members.find((m) => m.uid === uid);
      if (!target || target.role === 'owner') return;
      const nextGranted = !target.driveAccessGranted;
      const nextMembers = prev.members.map((m) =>
        m.uid === uid ? { ...m, driveAccessGranted: nextGranted } : m
      );
      const nextDrive = {
        ...prev.household.drive,
        sharedWithMemberCount: nextMembers.filter((m) => m.driveAccessGranted).length,
      };
      setWorkspace((curr) => ({
        ...curr,
        members: nextMembers,
        household: { ...curr.household, drive: nextDrive },
      }));
      if (activeHouseholdId) {
        runPersist(
          updateMemberDriveAccessInFirestore(activeHouseholdId, uid, nextGranted, nextDrive),
          'Failed to update Google Drive sharing flag.'
        );
      }
    },
    [canManageHousehold, activeHouseholdId, runPersist]
  );

  const removeMember = useCallback(
    (uid: string) => {
      if (!canManageHousehold) return;
      const prev = workspaceRef.current;
      const target = prev.members.find((m) => m.uid === uid);
      if (!target || target.role === 'owner') return;
      const nextMembers = prev.members.filter((m) => m.uid !== uid);
      const nextDrive = {
        ...prev.household.drive,
        sharedWithMemberCount: nextMembers.filter((m) => m.driveAccessGranted).length,
      };
      setWorkspace((curr) => ({
        ...curr,
        members: nextMembers,
        household: { ...curr.household, drive: nextDrive },
      }));
      if (activeHouseholdId) {
        runPersist(
          removeMemberFromFirestore(activeHouseholdId, uid, nextDrive),
          'Failed to remove member from household.'
        );
      }
    },
    [canManageHousehold, activeHouseholdId, runPersist]
  );

  // Loans CRUD
  const createLoan = useCallback(
    (input: NewLoanInput): Loan => {
      const today = todayISO();
      const loan: Loan = {
        ...input,
        id: generateSecureId('loan'),
        flaggedForReview: input.flaggedForReview ?? false,
        status: 'active',
        createdAt: today,
        createdBy: actorName,
        updatedAt: today,
        updatedBy: actorName,
      };
      const initialEvent: LoanEvent = {
        id: generateSecureId('lev'),
        loanId: loan.id,
        eventType: 'balance_update',
        date: loan.lastBalanceUpdateDate || today,
        amount: 0,
        principalAfter: loan.outstandingPrincipal,
        source: loan.lastBalanceSource || 'Initial entry',
        notes: 'Initial recorded balance in Homefolio.',
        createdBy: actorName,
        createdAt: today,
      };
      if (canWrite) {
        const { nextPolicies, changed } = syncLinksFromLoan(
          workspaceRef.current.policies,
          loan.id,
          loan.linkedPolicyIds
        );
        setWorkspace((prev) => ({
          ...prev,
          loans: [loan, ...prev.loans],
          loanEvents: [initialEvent, ...prev.loanEvents],
          policies: nextPolicies,
        }));
        if (activeHouseholdId) {
          const dek = vaultKeyRef.current;
          runPersist(
            Promise.all([
              saveLoanDoc(activeHouseholdId, loan, dek),
              saveLoanEventDoc(activeHouseholdId, initialEvent, dek),
              ...changed.map((p) => savePolicyDoc(activeHouseholdId, p, dek)),
            ]),
            'Failed to save new loan to Firestore.'
          );
        }
      }
      return loan;
    },
    [actorName, canWrite, activeHouseholdId, runPersist]
  );

  const updateLoan = useCallback(
    (id: string, input: Partial<NewLoanInput> & { flaggedForReview?: boolean }) => {
      if (!canWrite) return;
      const today = todayISO();
      const existing = workspaceRef.current.loans.find((l) => l.id === id);
      if (!existing) return;
      const updatedLoan: Loan = {
        ...existing,
        ...input,
        updatedAt: today,
        updatedBy: actorName,
      };
      const policySync = input.linkedPolicyIds
        ? syncLinksFromLoan(workspaceRef.current.policies, id, input.linkedPolicyIds)
        : null;
      setWorkspace((prev) => ({
        ...prev,
        loans: prev.loans.map((l) => (l.id === id ? updatedLoan : l)),
        policies: policySync ? policySync.nextPolicies : prev.policies,
      }));
      if (activeHouseholdId) {
        const dek = vaultKeyRef.current;
        runPersist(
          Promise.all([
            saveLoanDoc(activeHouseholdId, updatedLoan, dek),
            ...(policySync ? policySync.changed.map((p) => savePolicyDoc(activeHouseholdId, p, dek)) : []),
          ]),
          'Failed to update loan in Firestore.'
        );
      }
    },
    [actorName, canWrite, activeHouseholdId, runPersist]
  );

  const toggleArchiveLoan = useCallback(
    (id: string) => {
      if (!canWrite) return;
      const existing = workspaceRef.current.loans.find((l) => l.id === id);
      if (!existing) return;
      const today = todayISO();
      const updatedLoan: Loan = {
        ...existing,
        status: existing.status === 'active' ? 'archived' : 'active',
        updatedAt: today,
        updatedBy: actorName,
      };
      setWorkspace((prev) => ({
        ...prev,
        loans: prev.loans.map((l) => (l.id === id ? updatedLoan : l)),
      }));
      if (activeHouseholdId) {
        runPersist(
          saveLoanDoc(activeHouseholdId, updatedLoan, vaultKeyRef.current),
          'Failed to update loan archive status.'
        );
      }
    },
    [actorName, canWrite, activeHouseholdId, runPersist]
  );

  const deleteLoan = useCallback(
    (id: string) => {
      if (!canWrite) return;
      const prev = workspaceRef.current;
      const eventIds = prev.loanEvents.filter((e) => e.loanId === id).map((e) => e.id);
      const changedPolicies = prev.policies
        .filter((p) => p.linkedLoanIds.includes(id))
        .map((p) => ({ ...p, linkedLoanIds: p.linkedLoanIds.filter((lid) => lid !== id) }));
      const changedDocs = prev.documents
        .filter((d) => d.links.some((lnk) => lnk.entityType === 'loan' && lnk.entityId === id))
        .map((d) => ({
          ...d,
          links: d.links.filter((lnk) => !(lnk.entityType === 'loan' && lnk.entityId === id)),
        }));

      setWorkspace((curr) => ({
        ...curr,
        loans: curr.loans.filter((l) => l.id !== id),
        loanEvents: curr.loanEvents.filter((e) => e.loanId !== id),
        policies: curr.policies.map(
          (p) => changedPolicies.find((cp) => cp.id === p.id) ?? p
        ),
        documents: curr.documents.map(
          (d) => changedDocs.find((cd) => cd.id === d.id) ?? d
        ),
      }));
      if (activeHouseholdId) {
        const dek = vaultKeyRef.current;
        runPersist(
          Promise.all([
            deleteLoanDocs(activeHouseholdId, id, eventIds),
            ...changedPolicies.map((p) => savePolicyDoc(activeHouseholdId, p, dek)),
            ...changedDocs.map((d) => saveDocumentMeta(activeHouseholdId, d, dek)),
          ]),
          'Failed to delete loan from Firestore.'
        );
      }
    },
    [canWrite, activeHouseholdId, runPersist]
  );

  const addLoanEvent = useCallback(
    (input: NewLoanEventInput) => {
      if (!canWrite) return;
      const today = todayISO();
      const event: LoanEvent = {
        ...input,
        id: generateSecureId('lev'),
        createdBy: actorName,
        createdAt: today,
      };
      const existing = workspaceRef.current.loans.find((l) => l.id === input.loanId);
      let updatedLoan: Loan | null = null;
      if (existing) {
        const isNewer = input.date >= existing.lastBalanceUpdateDate;
        updatedLoan = {
          ...existing,
          outstandingPrincipal: isNewer ? input.principalAfter : existing.outstandingPrincipal,
          interestRate:
            input.interestRateAfter !== undefined && isNewer
              ? input.interestRateAfter
              : existing.interestRate,
          lastBalanceUpdateDate: isNewer ? input.date : existing.lastBalanceUpdateDate,
          lastBalanceSource: isNewer ? input.source : existing.lastBalanceSource,
          flaggedForReview: false,
          updatedAt: today,
          updatedBy: actorName,
        };
      }
      setWorkspace((prev) => ({
        ...prev,
        loanEvents: [event, ...prev.loanEvents],
        loans: updatedLoan
          ? prev.loans.map((l) => (l.id === input.loanId ? updatedLoan! : l))
          : prev.loans,
      }));
      if (activeHouseholdId) {
        const dek = vaultKeyRef.current;
        runPersist(
          Promise.all([
            saveLoanEventDoc(activeHouseholdId, event, dek),
            ...(updatedLoan ? [saveLoanDoc(activeHouseholdId, updatedLoan, dek)] : []),
          ]),
          'Failed to record loan balance update.'
        );
      }
    },
    [actorName, canWrite, activeHouseholdId, runPersist]
  );

  const attachDocumentToLoanEvent = useCallback(
    (eventId: string, documentId: string) => {
      if (!canWrite) return;
      const existing = workspaceRef.current.loanEvents.find((e) => e.id === eventId);
      if (!existing) return;
      const currentIds = existing.documentIds ?? [];
      if (currentIds.includes(documentId)) return;
      const updatedEvent: LoanEvent = {
        ...existing,
        documentIds: [...currentIds, documentId],
      };
      setWorkspace((prev) => ({
        ...prev,
        loanEvents: prev.loanEvents.map((e) =>
          e.id === eventId ? updatedEvent : e
        ),
      }));
      if (activeHouseholdId) {
        runPersist(
          saveLoanEventDoc(activeHouseholdId, updatedEvent, vaultKeyRef.current),
          'Failed to attach proof document to loan entry.'
        );
      }
    },
    [canWrite, activeHouseholdId, runPersist]
  );

  // Insurance CRUD
  const createPolicy = useCallback(
    (input: NewPolicyInput): InsurancePolicy => {
      const today = todayISO();
      const policy: InsurancePolicy = {
        ...input,
        id: generateSecureId('pol'),
        reviewNotes: [],
        flaggedForReview: input.flaggedForReview ?? false,
        status: 'active',
        createdAt: today,
        createdBy: actorName,
        updatedAt: today,
        updatedBy: actorName,
      };
      if (canWrite) {
        const { nextLoans, changed } = syncLinksFromPolicy(
          workspaceRef.current.loans,
          policy.id,
          policy.linkedLoanIds
        );
        setWorkspace((prev) => ({
          ...prev,
          policies: [policy, ...prev.policies],
          loans: nextLoans,
        }));
        if (activeHouseholdId) {
          const dek = vaultKeyRef.current;
          runPersist(
            Promise.all([
              savePolicyDoc(activeHouseholdId, policy, dek),
              ...changed.map((l) => saveLoanDoc(activeHouseholdId, l, dek)),
            ]),
            'Failed to save insurance policy.'
          );
        }
      }
      return policy;
    },
    [actorName, canWrite, activeHouseholdId, runPersist]
  );

  const updatePolicy = useCallback(
    (id: string, input: Partial<NewPolicyInput> & { flaggedForReview?: boolean }) => {
      if (!canWrite) return;
      const existing = workspaceRef.current.policies.find((p) => p.id === id);
      if (!existing) return;
      const today = todayISO();
      const updated: InsurancePolicy = {
        ...existing,
        ...input,
        updatedAt: today,
        updatedBy: actorName,
      };
      const loanSync = input.linkedLoanIds
        ? syncLinksFromPolicy(workspaceRef.current.loans, id, input.linkedLoanIds)
        : null;
      setWorkspace((prev) => ({
        ...prev,
        policies: prev.policies.map((p) => (p.id === id ? updated : p)),
        loans: loanSync ? loanSync.nextLoans : prev.loans,
      }));
      if (activeHouseholdId) {
        const dek = vaultKeyRef.current;
        runPersist(
          Promise.all([
            savePolicyDoc(activeHouseholdId, updated, dek),
            ...(loanSync ? loanSync.changed.map((l) => saveLoanDoc(activeHouseholdId, l, dek)) : []),
          ]),
          'Failed to update insurance policy.'
        );
      }
    },
    [actorName, canWrite, activeHouseholdId, runPersist]
  );

  const toggleArchivePolicy = useCallback(
    (id: string) => {
      if (!canWrite) return;
      const existing = workspaceRef.current.policies.find((p) => p.id === id);
      if (!existing) return;
      const today = todayISO();
      const updated: InsurancePolicy = {
        ...existing,
        status: existing.status === 'active' ? 'archived' : 'active',
        updatedAt: today,
        updatedBy: actorName,
      };
      setWorkspace((prev) => ({
        ...prev,
        policies: prev.policies.map((p) => (p.id === id ? updated : p)),
      }));
      if (activeHouseholdId) {
        runPersist(
          savePolicyDoc(activeHouseholdId, updated, vaultKeyRef.current),
          'Failed to update policy archive status.'
        );
      }
    },
    [actorName, canWrite, activeHouseholdId, runPersist]
  );

  const deletePolicy = useCallback(
    (id: string) => {
      if (!canWrite) return;
      const prev = workspaceRef.current;
      const changedLoans = prev.loans
        .filter((l) => l.linkedPolicyIds.includes(id))
        .map((l) => ({ ...l, linkedPolicyIds: l.linkedPolicyIds.filter((pid) => pid !== id) }));
      const changedDocs = prev.documents
        .filter((d) =>
          d.links.some((lnk) => lnk.entityType === 'insurance' && lnk.entityId === id)
        )
        .map((d) => ({
          ...d,
          links: d.links.filter(
            (lnk) => !(lnk.entityType === 'insurance' && lnk.entityId === id)
          ),
        }));
      setWorkspace((curr) => ({
        ...curr,
        policies: curr.policies.filter((p) => p.id !== id),
        loans: curr.loans.map((l) => changedLoans.find((cl) => cl.id === l.id) ?? l),
        documents: curr.documents.map((d) => changedDocs.find((cd) => cd.id === d.id) ?? d),
      }));
      if (activeHouseholdId) {
        const dek = vaultKeyRef.current;
        runPersist(
          Promise.all([
            deletePolicyDoc(activeHouseholdId, id),
            ...changedLoans.map((l) => saveLoanDoc(activeHouseholdId, l, dek)),
            ...changedDocs.map((d) => saveDocumentMeta(activeHouseholdId, d, dek)),
          ]),
          'Failed to delete policy from Firestore.'
        );
      }
    },
    [canWrite, activeHouseholdId, runPersist]
  );

  const recordPolicyReview = useCallback(
    (policyId: string, note: string, clearFlag = true) => {
      if (!canWrite) return;
      const existing = workspaceRef.current.policies.find((p) => p.id === policyId);
      if (!existing) return;
      const today = todayISO();
      const updated: InsurancePolicy = {
        ...existing,
        lastReviewedDate: today,
        flaggedForReview: clearFlag ? false : existing.flaggedForReview,
        reviewNotes: [
          {
            id: generateSecureId('prn'),
            date: today,
            note: note.trim(),
            reviewedBy: actorName,
          },
          ...existing.reviewNotes,
        ],
        updatedAt: today,
        updatedBy: actorName,
      };
      setWorkspace((prev) => ({
        ...prev,
        policies: prev.policies.map((p) => (p.id === policyId ? updated : p)),
      }));
      if (activeHouseholdId) {
        runPersist(
          savePolicyDoc(activeHouseholdId, updated, vaultKeyRef.current),
          'Failed to save policy review note.'
        );
      }
    },
    [actorName, canWrite, activeHouseholdId, runPersist]
  );

  // Investments CRUD
  const createInvestment = useCallback(
    (input: NewInvestmentInput): Investment => {
      const today = todayISO();
      const inv: Investment = {
        ...input,
        id: generateSecureId('inv'),
        flaggedForReview: input.flaggedForReview ?? false,
        status: 'active',
        createdAt: today,
        createdBy: actorName,
        updatedAt: today,
        updatedBy: actorName,
      };
      const firstSnapshot: InvestmentSnapshot | null = inv.stock
        ? null
        : {
            id: generateSecureId('snap'),
            investmentId: inv.id,
            date: inv.valuationDate || today,
            investedAmount: inv.investedAmount,
            currentValue: inv.currentValue,
            units: inv.units,
            source: inv.valuationSource || 'Initial manual entry',
            notes: 'Initial recorded valuation snapshot.',
            createdBy: actorName,
            createdAt: today,
          };
      if (canWrite) {
        setWorkspace((prev) => ({
          ...prev,
          investments: [inv, ...prev.investments],
          investmentSnapshots: firstSnapshot
            ? [firstSnapshot, ...prev.investmentSnapshots]
            : prev.investmentSnapshots,
        }));
        if (activeHouseholdId) {
          const dek = vaultKeyRef.current;
          runPersist(
            Promise.all([
              saveInvestmentDoc(activeHouseholdId, inv, dek),
              ...(firstSnapshot
                ? [saveInvestmentSnapshotDoc(activeHouseholdId, firstSnapshot, dek)]
                : []),
            ]),
            'Failed to save investment.'
          );
        }
      }
      return inv;
    },
    [actorName, canWrite, activeHouseholdId, runPersist]
  );

  const updateInvestment = useCallback(
    (id: string, input: Partial<NewInvestmentInput> & { flaggedForReview?: boolean }) => {
      if (!canWrite) return;
      const existing = workspaceRef.current.investments.find((i) => i.id === id);
      if (!existing) return;
      const today = todayISO();
      const updated: Investment = {
        ...existing,
        ...input,
        updatedAt: today,
        updatedBy: actorName,
      };
      setWorkspace((prev) => ({
        ...prev,
        investments: prev.investments.map((i) => (i.id === id ? updated : i)),
      }));
      if (activeHouseholdId) {
        runPersist(
          saveInvestmentDoc(activeHouseholdId, updated, vaultKeyRef.current),
          'Failed to update investment.'
        );
      }
    },
    [actorName, canWrite, activeHouseholdId, runPersist]
  );

  const toggleArchiveInvestment = useCallback(
    (id: string) => {
      if (!canWrite) return;
      const existing = workspaceRef.current.investments.find((i) => i.id === id);
      if (!existing) return;
      const today = todayISO();
      const updated: Investment = {
        ...existing,
        status: existing.status === 'active' ? 'archived' : 'active',
        updatedAt: today,
        updatedBy: actorName,
      };
      setWorkspace((prev) => ({
        ...prev,
        investments: prev.investments.map((i) => (i.id === id ? updated : i)),
      }));
      if (activeHouseholdId) {
        runPersist(
          saveInvestmentDoc(activeHouseholdId, updated, vaultKeyRef.current),
          'Failed to update investment status.'
        );
      }
    },
    [actorName, canWrite, activeHouseholdId, runPersist]
  );

  const deleteInvestment = useCallback(
    (id: string) => {
      if (!canWrite) return;
      const prev = workspaceRef.current;
      const snapIds = prev.investmentSnapshots
        .filter((s) => s.investmentId === id)
        .map((s) => s.id);
      const changedDocs = prev.documents
        .filter((d) =>
          d.links.some((lnk) => lnk.entityType === 'investment' && lnk.entityId === id)
        )
        .map((d) => ({
          ...d,
          links: d.links.filter(
            (lnk) => !(lnk.entityType === 'investment' && lnk.entityId === id)
          ),
        }));
      setWorkspace((curr) => ({
        ...curr,
        investments: curr.investments.filter((i) => i.id !== id),
        investmentSnapshots: curr.investmentSnapshots.filter((s) => s.investmentId !== id),
        documents: curr.documents.map((d) => changedDocs.find((cd) => cd.id === d.id) ?? d),
      }));
      if (activeHouseholdId) {
        const dek = vaultKeyRef.current;
        runPersist(
          Promise.all([
            deleteInvestmentDocs(activeHouseholdId, id, snapIds),
            ...changedDocs.map((d) => saveDocumentMeta(activeHouseholdId, d, dek)),
          ]),
          'Failed to delete investment from Firestore.'
        );
      }
    },
    [canWrite, activeHouseholdId, runPersist]
  );

  const addInvestmentSnapshot = useCallback(
    (input: NewSnapshotInput) => {
      if (!canWrite) return;
      const today = todayISO();
      const snapshot: InvestmentSnapshot = {
        ...input,
        id: generateSecureId('snap'),
        createdBy: actorName,
        createdAt: today,
      };
      const nextSnapshots = [snapshot, ...workspaceRef.current.investmentSnapshots];
      const latest = nextSnapshots
        .filter((s) => s.investmentId === input.investmentId)
        .sort((a, b) => b.date.localeCompare(a.date))[0];
      const existing = workspaceRef.current.investments.find(
        (i) => i.id === input.investmentId
      );
      const updatedInv: Investment | null =
        existing && latest
          ? {
              ...existing,
              currentValue: latest.currentValue,
              investedAmount: latest.investedAmount,
              units: latest.units ?? existing.units,
              valuationDate: latest.date,
              valuationSource: latest.source,
              flaggedForReview: false,
              updatedAt: today,
              updatedBy: actorName,
            }
          : null;

      setWorkspace((prev) => ({
        ...prev,
        investmentSnapshots: nextSnapshots,
        investments: updatedInv
          ? prev.investments.map((i) => (i.id === input.investmentId ? updatedInv : i))
          : prev.investments,
      }));
      if (activeHouseholdId) {
        const dek = vaultKeyRef.current;
        runPersist(
          Promise.all([
            saveInvestmentSnapshotDoc(activeHouseholdId, snapshot, dek),
            ...(updatedInv ? [saveInvestmentDoc(activeHouseholdId, updatedInv, dek)] : []),
          ]),
          'Failed to save valuation snapshot.'
        );
      }
    },
    [actorName, canWrite, activeHouseholdId, runPersist]
  );

  const persistStockLotsUpdate = useCallback(
    (
      investmentId: string,
      computeNextLots: (existing: Investment) => StockLot[] | null,
      livePriceHint?: { price?: number; fxRate?: number }
    ) => {
      if (!canWrite) return;
      const existing = workspaceRef.current.investments.find((i) => i.id === investmentId);
      if (!existing || !existing.stock) return;
      const nextLots = computeNextLots(existing);
      if (!nextLots) return;

      const today = todayISO();
      const pos = computeStockPositionFromLots(nextLots);
      const isUsd = existing.stock.currency === 'USD';
      const fxRate = isUsd
        ? livePriceHint?.fxRate && livePriceHint.fxRate > 0
          ? livePriceHint.fxRate
          : existing.stock.lastKnownFxRate && existing.stock.lastKnownFxRate > 0
            ? existing.stock.lastKnownFxRate
            : DEFAULT_USD_INR_FALLBACK
        : 1;
      const unitPrice =
        livePriceHint?.price && livePriceHint.price > 0
          ? livePriceHint.price
          : existing.stock.lastKnownPrice && existing.stock.lastKnownPrice > 0
            ? existing.stock.lastKnownPrice
            : pos.avgBuyPriceNative ?? 0;

      const investedAmount =
        pos.totalInvestedNative !== null
          ? Math.round(pos.totalInvestedNative * fxRate)
          : null;
      const currentValue = Math.round(pos.netShares * unitPrice * fxRate);

      const updated: Investment = {
        ...existing,
        units: pos.netShares,
        investedAmount,
        currentValue,
        valuationDate: today,
        stock: {
          ...existing.stock,
          entryMode: 'lots',
          lots: nextLots,
          averageBuyPrice: pos.avgBuyPriceNative ?? undefined,
          ...(livePriceHint?.price && livePriceHint.price > 0
            ? {
                lastKnownPrice: livePriceHint.price,
                lastKnownPriceAt: new Date().toISOString(),
              }
            : {}),
          ...(isUsd && livePriceHint?.fxRate && livePriceHint.fxRate > 0
            ? { lastKnownFxRate: livePriceHint.fxRate }
            : {}),
        },
        updatedAt: today,
        updatedBy: actorName,
      };

      setWorkspace((prev) => ({
        ...prev,
        investments: prev.investments.map((i) => (i.id === investmentId ? updated : i)),
      }));
      if (activeHouseholdId) {
        runPersist(
          saveInvestmentDoc(activeHouseholdId, updated, vaultKeyRef.current),
          'Failed to save stock transaction lot.'
        );
      }
    },
    [actorName, canWrite, activeHouseholdId, runPersist]
  );

  const addStockLot = useCallback(
    (
      investmentId: string,
      lot: Omit<StockLot, 'id'>,
      livePriceHint?: { price?: number; fxRate?: number }
    ) => {
      persistStockLotsUpdate(
        investmentId,
        (existing) => {
          const stock = existing.stock!;
          const baseLots =
            stock.entryMode === 'simple' &&
            stock.lots.length === 0 &&
            (existing.units ?? 0) > 0
              ? [
                  {
                    id: generateSecureId('lot'),
                    type: 'buy' as const,
                    date: existing.valuationDate || existing.createdAt || todayISO(),
                    shares: existing.units ?? 0,
                    pricePerShare: stock.averageBuyPrice ?? 0,
                    notes: 'Opening balance converted from quick entry',
                  },
                ]
              : stock.lots;
          return [...baseLots, { ...lot, id: generateSecureId('lot') }];
        },
        livePriceHint
      );
    },
    [persistStockLotsUpdate]
  );

  const updateStockLot = useCallback(
    (
      investmentId: string,
      lotId: string,
      updates: Partial<Omit<StockLot, 'id'>>,
      livePriceHint?: { price?: number; fxRate?: number }
    ) => {
      persistStockLotsUpdate(
        investmentId,
        (existing) => {
          const stock = existing.stock!;
          return stock.lots.map((l) => (l.id === lotId ? { ...l, ...updates } : l));
        },
        livePriceHint
      );
    },
    [persistStockLotsUpdate]
  );

  const deleteStockLot = useCallback(
    (
      investmentId: string,
      lotId: string,
      livePriceHint?: { price?: number; fxRate?: number }
    ) => {
      persistStockLotsUpdate(
        investmentId,
        (existing) => existing.stock!.lots.filter((l) => l.id !== lotId),
        livePriceHint
      );
    },
    [persistStockLotsUpdate]
  );

  const convertStockToLotMode = useCallback(
    (investmentId: string, openingDate?: string) => {
      persistStockLotsUpdate(investmentId, (existing) => {
        const stock = existing.stock!;
        if (stock.entryMode === 'lots' && stock.lots.length > 0) return null;
        const shares = existing.units ?? 0;
        if (shares <= 0) return [];
        return [
          {
            id: generateSecureId('lot'),
            type: 'buy',
            date: openingDate || existing.valuationDate || todayISO(),
            shares,
            pricePerShare: stock.averageBuyPrice ?? 0,
            notes: 'Opening holding converted from quick entry',
          },
        ];
      });
    },
    [persistStockLotsUpdate]
  );

  const getFirebaseIdToken = useCallback(async (): Promise<string | null> => {
    const fbUser = firebaseUserRef.current;
    if (!fbUser) return null;
    try {
      return await fbUser.getIdToken();
    } catch {
      return null;
    }
  }, []);

  // Documents CRUD (metadata in Firestore; binary files wired with Google Drive later)
  const addDocument = useCallback(
    (input: NewDocumentInput): HouseholdDocument => {
      const today = todayISO();
      const docItem: HouseholdDocument = {
        ...input,
        id: generateSecureId('doc'),
        uploadedAt: today,
        createdAt: today,
        createdBy: actorName,
        updatedAt: today,
        updatedBy: actorName,
      };
      if (input.localPreviewUrl) {
        activeBlobUrlsRef.current.add(input.localPreviewUrl);
        localDocPreviewMapRef.current.set(docItem.id, input.localPreviewUrl);
      }
      if (canWrite) {
        setWorkspace((prev) => ({
          ...prev,
          documents: [docItem, ...prev.documents],
        }));
        if (activeHouseholdId) {
          runPersist(
            saveDocumentMeta(activeHouseholdId, docItem, vaultKeyRef.current),
            'Failed to save document metadata to Firestore.'
          );
        }
      }
      return docItem;
    },
    [actorName, canWrite, activeHouseholdId, runPersist]
  );

  const replaceDocumentFile = useCallback(
    (
      id: string,
      fileMeta: {
        fileName: string;
        driveFileId: string;
        mimeType: string;
        fileSizeBytes: number;
        localPreviewUrl?: string;
      }
    ) => {
      if (!canWrite) return;
      const existing = workspaceRef.current.documents.find((d) => d.id === id);
      if (!existing) return;
      const today = todayISO();
      if (existing.localPreviewUrl) {
        URL.revokeObjectURL(existing.localPreviewUrl);
        activeBlobUrlsRef.current.delete(existing.localPreviewUrl);
        localDocPreviewMapRef.current.delete(id);
      }
      if (fileMeta.localPreviewUrl) {
        activeBlobUrlsRef.current.add(fileMeta.localPreviewUrl);
        localDocPreviewMapRef.current.set(id, fileMeta.localPreviewUrl);
      }
      const updated: HouseholdDocument = {
        ...existing,
        ...fileMeta,
        syncStatus: fileMeta.localPreviewUrl ? 'local_session' : 'synced_preview',
        uploadedAt: today,
        updatedAt: today,
        updatedBy: actorName,
      };
      setWorkspace((prev) => ({
        ...prev,
        documents: prev.documents.map((d) => (d.id === id ? updated : d)),
      }));
      if (activeHouseholdId) {
        runPersist(
          saveDocumentMeta(activeHouseholdId, updated, vaultKeyRef.current),
          'Failed to update document metadata.'
        );
      }
    },
    [actorName, canWrite, activeHouseholdId, runPersist]
  );

  const updateDocumentLinks = useCallback(
    (id: string, links: DocumentLink[]) => {
      if (!canWrite) return;
      const existing = workspaceRef.current.documents.find((d) => d.id === id);
      if (!existing) return;
      const today = todayISO();
      const updated: HouseholdDocument = {
        ...existing,
        links,
        updatedAt: today,
        updatedBy: actorName,
      };
      setWorkspace((prev) => ({
        ...prev,
        documents: prev.documents.map((d) => (d.id === id ? updated : d)),
      }));
      if (activeHouseholdId) {
        runPersist(
          saveDocumentMeta(activeHouseholdId, updated, vaultKeyRef.current),
          'Failed to update document links.'
        );
      }
    },
    [actorName, canWrite, activeHouseholdId, runPersist]
  );

  const deleteDocument = useCallback(
    (id: string) => {
      if (!canWrite) return;
      const target = workspaceRef.current.documents.find((d) => d.id === id);
      if (target?.localPreviewUrl) {
        URL.revokeObjectURL(target.localPreviewUrl);
        activeBlobUrlsRef.current.delete(target.localPreviewUrl);
        localDocPreviewMapRef.current.delete(id);
      }
      if (
        target?.syncStatus === 'drive_synced' &&
        target.driveFileId &&
        driveSessionRef.current &&
        driveSessionRef.current.expiresAtMs > Date.now()
      ) {
        void trashDriveFile(
          driveSessionRef.current.accessToken,
          target.driveFileId
        ).catch(() => {
          // Best-effort soft-trash in Google Drive
        });
      }
      const affectedEvents: LoanEvent[] = [];
      for (const evt of workspaceRef.current.loanEvents) {
        if (evt.documentIds?.includes(id)) {
          const remaining = evt.documentIds.filter((docId) => docId !== id);
          affectedEvents.push({
            ...evt,
            documentIds: remaining.length > 0 ? remaining : undefined,
          });
        }
      }
      setWorkspace((prev) => ({
        ...prev,
        documents: prev.documents.filter((d) => d.id !== id),
        loanEvents:
          affectedEvents.length > 0
            ? prev.loanEvents.map(
                (evt) => affectedEvents.find((u) => u.id === evt.id) ?? evt
              )
            : prev.loanEvents,
      }));
      if (activeHouseholdId) {
        const dek = vaultKeyRef.current;
        runPersist(
          Promise.all([
            deleteDocumentMeta(activeHouseholdId, id),
            ...affectedEvents.map((evt) =>
              saveLoanEventDoc(activeHouseholdId, evt, dek)
            ),
          ]),
          'Failed to delete document metadata.'
        );
      }
    },
    [canWrite, activeHouseholdId, runPersist]
  );

  // Google Drive least-privilege (`drive.file`) session, folder & upload helpers
  const getValidDriveToken = useCallback(async (interactive: boolean): Promise<string | null> => {
    const existing = driveSessionRef.current;
    if (existing && existing.expiresAtMs > Date.now() + 60_000) {
      return existing.accessToken;
    }
    driveSessionRef.current = null;
    setDriveSessionActive(false);
    if (!interactive) return null;
    const fbUser = firebaseUserRef.current;
    if (!fbUser) {
      throw new Error('Sign in with Google to connect your private Google Drive folder.');
    }
    const next = await requestGoogleDriveAccess(fbUser);
    driveSessionRef.current = next;
    setDriveSessionActive(true);
    return next.accessToken;
  }, []);

  const persistDriveConfig = useCallback(
    (updates: {
      rootFolderId: string;
      loansFolderId?: string;
      insuranceFolderId?: string;
      sharedCount?: number;
    }) => {
      const prevDrive = workspaceRef.current.household.drive;
      const maskedId =
        updates.rootFolderId.length > 8
          ? `${updates.rootFolderId.slice(0, 4)}•••••${updates.rootFolderId.slice(-4)}`
          : updates.rootFolderId;
      const nextDrive = {
        ...prevDrive,
        connected: true,
        providerLabel: 'Google Drive (Connected)',
        rootFolderId: updates.rootFolderId,
        ...(updates.loansFolderId ? { loansFolderId: updates.loansFolderId } : {}),
        ...(updates.insuranceFolderId
          ? { insuranceFolderId: updates.insuranceFolderId }
          : {}),
        rootFolderIdMasked: maskedId,
        sharedWithMemberCount:
          updates.sharedCount ?? prevDrive.sharedWithMemberCount,
        lastSyncedAt: todayISO(),
      };
      setWorkspace((curr) => ({
        ...curr,
        household: { ...curr.household, drive: nextDrive },
      }));
      if (activeHouseholdId && canManageHousehold) {
        runPersist(
          saveHouseholdFields(activeHouseholdId, { drive: nextDrive }),
          'Failed to save Google Drive folder metadata.'
        );
      }
    },
    [activeHouseholdId, canManageHousehold, runPersist]
  );

  const connectGoogleDrive = useCallback(
    async (options?: { loanId?: string; policyId?: string }): Promise<boolean> => {
      setDriveError('');
      setDriveBusy(true);
      try {
        setDriveStatusMessage('Waiting for Google Drive permission…');
        const token = await getValidDriveToken(true);
        if (!token) return false;
        const hh = workspaceRef.current.household;
        const rootName = hh.drive.rootFolderName.trim() || 'Homefolio Vault';

        let rootFolderId = hh.drive.rootFolderId;
        let loansFolderId = hh.drive.loansFolderId;
        let insuranceFolderId = hh.drive.insuranceFolderId;

        if (options?.loanId) {
          const targetLoan = workspaceRef.current.loans.find(
            (l) => l.id === options.loanId
          );
          if (targetLoan) {
            setDriveStatusMessage(`Setting up folder for ${targetLoan.name}…`);
            const loanFolderName = buildLoanDriveFolderName(targetLoan);
            const resolved = await ensureLoanDedicatedDriveFolder(token, {
              rootFolderName: rootName,
              existingRootFolderId: rootFolderId,
              existingLoansFolderId: loansFolderId,
              existingLoanFolderId: targetLoan.driveFolderId,
              loanFolderName,
            });
            rootFolderId = resolved.rootFolderId;
            loansFolderId = resolved.loansFolderId;

            if (
              canWrite &&
              (targetLoan.driveFolderId !== resolved.loanFolderId ||
                targetLoan.driveFolderName !== loanFolderName)
            ) {
              const updatedLoan: Loan = {
                ...targetLoan,
                driveFolderId: resolved.loanFolderId,
                driveFolderName: loanFolderName,
                updatedAt: todayISO(),
                updatedBy: actorName,
              };
              setWorkspace((curr) => ({
                ...curr,
                loans: curr.loans.map((l) =>
                  l.id === targetLoan.id ? updatedLoan : l
                ),
              }));
              if (activeHouseholdId) {
                runPersist(
                  saveLoanDoc(activeHouseholdId, updatedLoan, vaultKeyRef.current),
                  'Failed to save loan Drive folder reference.'
                );
              }
            }
          }
        }

        if (options?.policyId) {
          const targetPolicy = workspaceRef.current.policies.find(
            (p) => p.id === options.policyId
          );
          if (targetPolicy) {
            setDriveStatusMessage(`Setting up folder for ${targetPolicy.policyName}…`);
            const policyFolderName = buildPolicyDriveFolderName(targetPolicy);
            const resolved = await ensurePolicyDedicatedDriveFolder(token, {
              rootFolderName: rootName,
              existingRootFolderId: rootFolderId,
              existingInsuranceFolderId: insuranceFolderId,
              existingPolicyFolderId: targetPolicy.driveFolderId,
              policyFolderName,
            });
            rootFolderId = resolved.rootFolderId;
            insuranceFolderId = resolved.insuranceFolderId;

            if (
              canWrite &&
              (targetPolicy.driveFolderId !== resolved.policyFolderId ||
                targetPolicy.driveFolderName !== policyFolderName)
            ) {
              const updatedPolicy: InsurancePolicy = {
                ...targetPolicy,
                driveFolderId: resolved.policyFolderId,
                driveFolderName: policyFolderName,
                updatedAt: todayISO(),
                updatedBy: actorName,
              };
              setWorkspace((curr) => ({
                ...curr,
                policies: curr.policies.map((p) =>
                  p.id === targetPolicy.id ? updatedPolicy : p
                ),
              }));
              if (activeHouseholdId) {
                runPersist(
                  savePolicyDoc(activeHouseholdId, updatedPolicy, vaultKeyRef.current),
                  'Failed to save policy Drive folder reference.'
                );
              }
            }
          }
        }

        if (!rootFolderId || !loansFolderId) {
          setDriveStatusMessage(`Setting up /${rootName} in Google Drive…`);
          const ensured = await ensureHouseholdDriveFolders(token, {
            rootFolderName: rootName,
            existingRootFolderId: rootFolderId,
            existingLoansFolderId: loansFolderId,
          });
          rootFolderId = ensured.rootFolderId;
          loansFolderId = ensured.loansFolderId;
        }

        // Privately share household root folder with other family members granted Drive access
        let sharedCount = 1;
        const eligibleOthers = workspaceRef.current.members.filter(
          (m) =>
            m.status === 'active' &&
            m.driveAccessGranted &&
            m.uid !== authUser?.uid &&
            Boolean(m.email)
        );
        if (eligibleOthers.length > 0) {
          setDriveStatusMessage('Syncing private family folder permissions…');
        }
        for (const member of eligibleOthers) {
          try {
            await shareDriveFolderPrivately(
              token,
              rootFolderId,
              member.email,
              member.role === 'viewer' ? 'reader' : 'writer'
            );
            sharedCount += 1;
          } catch {
            // Non-fatal: continue even if sharing a specific email fails
          }
        }

        persistDriveConfig({
          rootFolderId,
          loansFolderId,
          insuranceFolderId,
          sharedCount,
        });
        return true;
      } catch (err: unknown) {
        driveSessionRef.current = null;
        setDriveSessionActive(false);
        setDriveError(
          err instanceof Error
            ? err.message
            : 'Could not connect Google Drive. Please try again.'
        );
        return false;
      } finally {
        setDriveStatusMessage('');
        setDriveBusy(false);
      }
    },
    [
      actorName,
      activeHouseholdId,
      authUser?.uid,
      canWrite,
      getValidDriveToken,
      persistDriveConfig,
      runPersist,
    ]
  );

  const uploadDocumentWithDrive = useCallback(
    async (payload: UploadDocumentPayload): Promise<HouseholdDocument | null> => {
      if (!canWrite) return null;
      setDriveError('');
      setDriveBusy(true);
      let previewUrl: string | null = null;
      try {
        const hh = workspaceRef.current.household;
        const rootName = hh.drive.rootFolderName.trim() || 'Homefolio Vault';

        const inferredLoanId =
          payload.loanId ??
          (payload.links.length === 1 && payload.links[0].entityType === 'loan'
            ? payload.links[0].entityId
            : undefined);
        const linkedLoan = inferredLoanId
          ? workspaceRef.current.loans.find((l) => l.id === inferredLoanId)
          : undefined;

        const inferredPolicyId =
          payload.policyId ??
          (payload.links.length === 1 && payload.links[0].entityType === 'insurance'
            ? payload.links[0].entityId
            : undefined);
        const linkedPolicy = !linkedLoan && inferredPolicyId
          ? workspaceRef.current.policies.find((p) => p.id === inferredPolicyId)
          : undefined;

        const targetFolderPath = linkedLoan
          ? buildLoanDriveFolderPath(rootName, linkedLoan)
          : linkedPolicy
            ? buildPolicyDriveFolderPath(rootName, linkedPolicy)
            : payload.driveFolder;

        if (isLiveFirestore) {
          if (!firebaseUserRef.current) {
            setDriveError('Sign in with Google to upload documents to Google Drive.');
            return null;
          }
          setDriveStatusMessage('Connecting to Google Drive…');
          const token = await getValidDriveToken(true);
          if (!token) return null;

          let targetFolderId: string;
          if (linkedLoan) {
            setDriveStatusMessage(`Preparing folder for ${linkedLoan.name}…`);
            const loanFolderName = buildLoanDriveFolderName(linkedLoan);
            const resolved = await ensureLoanDedicatedDriveFolder(token, {
              rootFolderName: rootName,
              existingRootFolderId: hh.drive.rootFolderId,
              existingLoansFolderId: hh.drive.loansFolderId,
              existingLoanFolderId: linkedLoan.driveFolderId,
              loanFolderName,
            });
            targetFolderId = resolved.loanFolderId;
            persistDriveConfig({
              rootFolderId: resolved.rootFolderId,
              loansFolderId: resolved.loansFolderId,
            });
            if (
              linkedLoan.driveFolderId !== resolved.loanFolderId ||
              linkedLoan.driveFolderName !== loanFolderName
            ) {
              const updatedLoan: Loan = {
                ...linkedLoan,
                driveFolderId: resolved.loanFolderId,
                driveFolderName: loanFolderName,
                updatedAt: todayISO(),
                updatedBy: actorName,
              };
              setWorkspace((curr) => ({
                ...curr,
                loans: curr.loans.map((l) =>
                  l.id === linkedLoan.id ? updatedLoan : l
                ),
              }));
              if (activeHouseholdId) {
                runPersist(
                  saveLoanDoc(activeHouseholdId, updatedLoan, vaultKeyRef.current),
                  'Failed to save loan Drive folder reference.'
                );
              }
            }
          } else if (linkedPolicy) {
            setDriveStatusMessage(`Preparing folder for ${linkedPolicy.policyName}…`);
            const policyFolderName = buildPolicyDriveFolderName(linkedPolicy);
            const resolved = await ensurePolicyDedicatedDriveFolder(token, {
              rootFolderName: rootName,
              existingRootFolderId: hh.drive.rootFolderId,
              existingInsuranceFolderId: hh.drive.insuranceFolderId,
              existingPolicyFolderId: linkedPolicy.driveFolderId,
              policyFolderName,
            });
            targetFolderId = resolved.policyFolderId;
            persistDriveConfig({
              rootFolderId: resolved.rootFolderId,
              insuranceFolderId: resolved.insuranceFolderId,
            });
            if (
              linkedPolicy.driveFolderId !== resolved.policyFolderId ||
              linkedPolicy.driveFolderName !== policyFolderName
            ) {
              const updatedPolicy: InsurancePolicy = {
                ...linkedPolicy,
                driveFolderId: resolved.policyFolderId,
                driveFolderName: policyFolderName,
                updatedAt: todayISO(),
                updatedBy: actorName,
              };
              setWorkspace((curr) => ({
                ...curr,
                policies: curr.policies.map((p) =>
                  p.id === linkedPolicy.id ? updatedPolicy : p
                ),
              }));
              if (activeHouseholdId) {
                runPersist(
                  savePolicyDoc(activeHouseholdId, updatedPolicy, vaultKeyRef.current),
                  'Failed to save policy Drive folder reference.'
                );
              }
            }
          } else {
            setDriveStatusMessage('Preparing Google Drive folder…');
            const ensured = await ensureSubfolderPathInDrive(token, {
              rootFolderName: rootName,
              existingRootFolderId: hh.drive.rootFolderId,
              folderPath: targetFolderPath,
            });
            targetFolderId = ensured.targetFolderId;
            persistDriveConfig({ rootFolderId: ensured.rootFolderId });
          }

          setDriveStatusMessage(`Uploading ${payload.fileName} to Google Drive…`);
          const uploaded = await uploadFileToDriveFolder(token, {
            file: payload.file,
            fileName: payload.fileName,
            parentFolderId: targetFolderId,
            description: payload.title.trim(),
          });

          previewUrl = URL.createObjectURL(payload.file);
          return addDocument({
            title: payload.title.trim(),
            category: payload.category,
            issuer: payload.issuer.trim() || 'Household upload',
            fileName: payload.fileName,
            driveFileId: uploaded.id,
            driveFolder: targetFolderPath,
            driveFolderId: targetFolderId,
            driveWebViewLink: uploaded.webViewLink,
            checklistKey: payload.checklistKey,
            financialYear: payload.financialYear || undefined,
            mimeType: payload.file.type,
            fileSizeBytes: payload.file.size,
            ownerLabelId: payload.ownerLabelId,
            links: payload.links,
            effectiveDate: payload.effectiveDate || undefined,
            expiryDate: payload.expiryDate || undefined,
            notes: payload.notes?.trim() || undefined,
            syncStatus: 'drive_synced',
            localPreviewUrl: previewUrl,
          });
        }

        // Offline / local preview mode only (when Firebase is not configured)
        previewUrl = URL.createObjectURL(payload.file);
        return addDocument({
          title: payload.title.trim(),
          category: payload.category,
          issuer: payload.issuer.trim() || 'Household upload',
          fileName: payload.fileName,
          driveFileId: generateSecureId('drv'),
          driveFolder: targetFolderPath,
          checklistKey: payload.checklistKey,
          financialYear: payload.financialYear || undefined,
          mimeType: payload.file.type,
          fileSizeBytes: payload.file.size,
          ownerLabelId: payload.ownerLabelId,
          links: payload.links,
          effectiveDate: payload.effectiveDate || undefined,
          expiryDate: payload.expiryDate || undefined,
          notes: payload.notes?.trim() || undefined,
          syncStatus: 'local_session',
          localPreviewUrl: previewUrl,
        });
      } catch (err: unknown) {
        if (previewUrl) {
          URL.revokeObjectURL(previewUrl);
        }
        setDriveError(
          err instanceof Error
            ? err.message
            : 'Document upload to Google Drive failed. Please try again.'
        );
        return null;
      } finally {
        setDriveStatusMessage('');
        setDriveBusy(false);
      }
    },
    [
      actorName,
      activeHouseholdId,
      addDocument,
      canWrite,
      getValidDriveToken,
      isLiveFirestore,
      persistDriveConfig,
      runPersist,
    ]
  );

  const replaceDocumentFileWithDrive = useCallback(
    async (
      docId: string,
      file: File,
      safeName: string,
      metadataUpdates?: ReplaceDocumentMetadataUpdates
    ): Promise<boolean> => {
      if (!canWrite) return false;
      const existing = workspaceRef.current.documents.find((d) => d.id === docId);
      if (!existing) return false;

      const resolvedMeta = {
        title: metadataUpdates?.title?.trim() || existing.title,
        category: metadataUpdates?.category ?? existing.category,
        issuer: metadataUpdates?.issuer?.trim() || existing.issuer,
        ownerLabelId: metadataUpdates?.ownerLabelId ?? existing.ownerLabelId,
        checklistKey: metadataUpdates?.checklistKey ?? existing.checklistKey,
        financialYear:
          metadataUpdates?.financialYear !== undefined
            ? metadataUpdates.financialYear || undefined
            : existing.financialYear,
        effectiveDate:
          metadataUpdates?.effectiveDate !== undefined
            ? metadataUpdates.effectiveDate || undefined
            : existing.effectiveDate,
        expiryDate:
          metadataUpdates?.expiryDate !== undefined
            ? metadataUpdates.expiryDate || undefined
            : existing.expiryDate,
        notes:
          metadataUpdates?.notes !== undefined
            ? metadataUpdates.notes.trim() || undefined
            : existing.notes,
      };

      setDriveError('');
      setDriveBusy(true);
      let nextPreviewUrl: string | null = null;
      try {
        if (isLiveFirestore) {
          if (!firebaseUserRef.current) {
            setDriveError('Sign in with Google to replace files in Google Drive.');
            return false;
          }
          setDriveStatusMessage('Connecting to Google Drive…');
          const token = await getValidDriveToken(true);
          if (!token) return false;

          const hh = workspaceRef.current.household;
          const rootName = hh.drive.rootFolderName.trim() || 'Homefolio Vault';
          let targetFolderId = existing.driveFolderId;

          if (!targetFolderId) {
            const loanLink = existing.links.find((l) => l.entityType === 'loan');
            const linkedLoan = loanLink
              ? workspaceRef.current.loans.find((l) => l.id === loanLink.entityId)
              : undefined;
            const policyLink = !linkedLoan
              ? existing.links.find((l) => l.entityType === 'insurance')
              : undefined;
            const linkedPolicy = policyLink
              ? workspaceRef.current.policies.find((p) => p.id === policyLink.entityId)
              : undefined;
            if (linkedLoan) {
              setDriveStatusMessage(`Preparing folder for ${linkedLoan.name}…`);
              const loanFolderName = buildLoanDriveFolderName(linkedLoan);
              const resolved = await ensureLoanDedicatedDriveFolder(token, {
                rootFolderName: rootName,
                existingRootFolderId: hh.drive.rootFolderId,
                existingLoansFolderId: hh.drive.loansFolderId,
                existingLoanFolderId: linkedLoan.driveFolderId,
                loanFolderName,
              });
              targetFolderId = resolved.loanFolderId;
              persistDriveConfig({
                rootFolderId: resolved.rootFolderId,
                loansFolderId: resolved.loansFolderId,
              });
            } else if (linkedPolicy) {
              setDriveStatusMessage(`Preparing folder for ${linkedPolicy.policyName}…`);
              const policyFolderName = buildPolicyDriveFolderName(linkedPolicy);
              const resolved = await ensurePolicyDedicatedDriveFolder(token, {
                rootFolderName: rootName,
                existingRootFolderId: hh.drive.rootFolderId,
                existingInsuranceFolderId: hh.drive.insuranceFolderId,
                existingPolicyFolderId: linkedPolicy.driveFolderId,
                policyFolderName,
              });
              targetFolderId = resolved.policyFolderId;
              persistDriveConfig({
                rootFolderId: resolved.rootFolderId,
                insuranceFolderId: resolved.insuranceFolderId,
              });
            } else {
              setDriveStatusMessage('Preparing Google Drive folder…');
              const ensured = await ensureSubfolderPathInDrive(token, {
                rootFolderName: rootName,
                existingRootFolderId: hh.drive.rootFolderId,
                folderPath: existing.driveFolder,
              });
              targetFolderId = ensured.targetFolderId;
              persistDriveConfig({ rootFolderId: ensured.rootFolderId });
            }
          }

          setDriveStatusMessage(`Uploading ${safeName} to Google Drive…`);
          const uploaded = await uploadFileToDriveFolder(token, {
            file,
            fileName: safeName,
            parentFolderId: targetFolderId,
            description: resolvedMeta.title,
          });

          const previousDriveFileId =
            existing.syncStatus === 'drive_synced' ? existing.driveFileId : undefined;
          const today = todayISO();
          nextPreviewUrl = URL.createObjectURL(file);

          if (existing.localPreviewUrl) {
            URL.revokeObjectURL(existing.localPreviewUrl);
            activeBlobUrlsRef.current.delete(existing.localPreviewUrl);
            localDocPreviewMapRef.current.delete(docId);
          }
          activeBlobUrlsRef.current.add(nextPreviewUrl);
          localDocPreviewMapRef.current.set(docId, nextPreviewUrl);

          const updated: HouseholdDocument = {
            ...existing,
            ...resolvedMeta,
            fileName: safeName,
            driveFileId: uploaded.id,
            driveFolderId: targetFolderId,
            driveWebViewLink: uploaded.webViewLink,
            mimeType: file.type,
            fileSizeBytes: file.size,
            localPreviewUrl: nextPreviewUrl,
            syncStatus: 'drive_synced',
            uploadedAt: today,
            updatedAt: today,
            updatedBy: actorName,
          };

          setWorkspace((prev) => ({
            ...prev,
            documents: prev.documents.map((d) => (d.id === docId ? updated : d)),
          }));
          if (activeHouseholdId) {
            runPersist(
              saveDocumentMeta(activeHouseholdId, updated, vaultKeyRef.current),
              'Failed to update document metadata.'
            );
          }
          if (previousDriveFileId && previousDriveFileId !== uploaded.id) {
            void trashDriveFile(token, previousDriveFileId).catch(() => {
              // Best-effort cleanup of replaced Drive file
            });
          }
          return true;
        }

        // Local preview mode fallback
        const today = todayISO();
        nextPreviewUrl = URL.createObjectURL(file);
        if (existing.localPreviewUrl) {
          URL.revokeObjectURL(existing.localPreviewUrl);
          activeBlobUrlsRef.current.delete(existing.localPreviewUrl);
          localDocPreviewMapRef.current.delete(docId);
        }
        activeBlobUrlsRef.current.add(nextPreviewUrl);
        localDocPreviewMapRef.current.set(docId, nextPreviewUrl);
        const updatedLocal: HouseholdDocument = {
          ...existing,
          ...resolvedMeta,
          fileName: safeName,
          driveFileId: generateSecureId('drv'),
          mimeType: file.type,
          fileSizeBytes: file.size,
          localPreviewUrl: nextPreviewUrl,
          syncStatus: 'local_session',
          uploadedAt: today,
          updatedAt: today,
          updatedBy: actorName,
        };
        setWorkspace((prev) => ({
          ...prev,
          documents: prev.documents.map((d) => (d.id === docId ? updatedLocal : d)),
        }));
        return true;
      } catch (err: unknown) {
        if (nextPreviewUrl) {
          URL.revokeObjectURL(nextPreviewUrl);
        }
        setDriveError(
          err instanceof Error
            ? err.message
            : 'Could not replace file in Google Drive. Please try again.'
        );
        return false;
      } finally {
        setDriveStatusMessage('');
        setDriveBusy(false);
      }
    },
    [
      actorName,
      activeHouseholdId,
      canWrite,
      getValidDriveToken,
      isLiveFirestore,
      persistDriveConfig,
      runPersist,
    ]
  );

  const loadDriveDocumentPreview = useCallback(
    async (docId: string): Promise<string | null> => {
      const target = workspaceRef.current.documents.find((d) => d.id === docId);
      if (!target) return null;
      if (target.localPreviewUrl) return target.localPreviewUrl;
      if (target.syncStatus !== 'drive_synced' || !target.driveFileId) return null;

      setDriveError('');
      setDriveBusy(true);
      try {
        setDriveStatusMessage('Connecting to Google Drive…');
        const token = await getValidDriveToken(true);
        if (!token) return null;
        setDriveStatusMessage(`Loading ${target.fileName} from Google Drive…`);
        const blob = await downloadDriveFileBlob(token, target.driveFileId);
        const url = URL.createObjectURL(blob);
        activeBlobUrlsRef.current.add(url);
        localDocPreviewMapRef.current.set(docId, url);
        setWorkspace((prev) => ({
          ...prev,
          documents: prev.documents.map((d) =>
            d.id === docId ? { ...d, localPreviewUrl: url } : d
          ),
        }));
        return url;
      } catch (err: unknown) {
        setDriveError(
          err instanceof Error
            ? err.message
            : 'Could not load document from Google Drive.'
        );
        return null;
      } finally {
        setDriveStatusMessage('');
        setDriveBusy(false);
      }
    },
    [getValidDriveToken]
  );

  // Encrypted localStorage Policy form draft helpers (scoped per household)
  const draftHouseholdKey = activeHouseholdId || workspace.household.id;

  const hasPolicyDraft = useMemo(() => {
    void policyDraftRevision;
    return hasStoredPolicyDraft(draftHouseholdKey);
  }, [draftHouseholdKey, policyDraftRevision]);

  const savePolicyDraft = useCallback(
    async (draft: PolicyFormDraft): Promise<boolean> => {
      const ok = await savePolicyDraftToStorage({
        householdId: draftHouseholdKey,
        draft,
        dek: vaultKeyRef.current,
        allowPlaintextPreview: !isLiveFirestore,
      });
      if (ok) {
        setPolicyDraftRevision((r) => r + 1);
      }
      return ok;
    },
    [draftHouseholdKey, isLiveFirestore]
  );

  const loadPolicyDraft = useCallback(async (): Promise<PolicyFormDraft | null> => {
    return loadPolicyDraftFromStorage({
      householdId: draftHouseholdKey,
      dek: vaultKeyRef.current,
      allowPlaintextPreview: !isLiveFirestore,
    });
  }, [draftHouseholdKey, isLiveFirestore]);

  const clearPolicyDraft = useCallback(() => {
    clearPolicyDraftFromStorage(draftHouseholdKey);
    setPolicyDraftRevision((r) => r + 1);
  }, [draftHouseholdKey]);

  // Reminders / Tasks
  const addReminder = useCallback(
    (input: NewReminderInput): Reminder => {
      const today = todayISO();
      const reminder: Reminder = {
        ...input,
        id: generateSecureId('rem'),
        status: 'open',
        createdBy: actorName,
        createdAt: today,
      };
      if (canWrite) {
        setWorkspace((prev) => ({ ...prev, reminders: [reminder, ...prev.reminders] }));
        if (activeHouseholdId) {
          runPersist(
            saveReminderDoc(activeHouseholdId, reminder, vaultKeyRef.current),
            'Failed to save task.'
          );
        }
      }
      return reminder;
    },
    [actorName, canWrite, activeHouseholdId, runPersist]
  );

  const addReminders = useCallback(
    (inputs: NewReminderInput[]): Reminder[] => {
      if (!canWrite || inputs.length === 0) return [];
      const today = todayISO();
      const created: Reminder[] = inputs.map((input) => ({
        ...input,
        id: generateSecureId('rem'),
        status: 'open',
        createdBy: actorName,
        createdAt: today,
      }));
      setWorkspace((prev) => ({
        ...prev,
        reminders: [...created, ...prev.reminders],
      }));
      if (activeHouseholdId) {
        runPersist(
          Promise.all(
            created.map((reminder) =>
              saveReminderDoc(activeHouseholdId, reminder, vaultKeyRef.current)
            )
          ),
          'Failed to save analyzed tasks.'
        );
      }
      return created;
    },
    [actorName, canWrite, activeHouseholdId, runPersist]
  );

  const updateReminder = useCallback(
    (id: string, input: Partial<NewReminderInput>) => {
      if (!canWrite) return;
      const existing = workspaceRef.current.reminders.find((r) => r.id === id);
      if (!existing) return;
      const candidate: Reminder = {
        ...existing,
        ...input,
      };
      const changes = describeTaskChanges(existing, candidate, workspaceRef.current);
      const changeLogText = formatTaskChangeLog(changes);
      if (!changeLogText) return;

      const activityComment: TaskComment = {
        id: generateSecureId('cmt'),
        text: changeLogText,
        kind: 'activity',
        createdAt: new Date().toISOString(),
        createdBy: actorName,
      };
      const updated: Reminder = {
        ...candidate,
        comments: [...(existing.comments ?? []), activityComment],
      };
      setWorkspace((prev) => ({
        ...prev,
        reminders: prev.reminders.map((r) => (r.id === id ? updated : r)),
      }));
      if (activeHouseholdId) {
        runPersist(
          saveReminderDoc(activeHouseholdId, updated, vaultKeyRef.current),
          'Failed to update task.'
        );
      }
    },
    [actorName, canWrite, activeHouseholdId, runPersist]
  );

  const addTaskComment = useCallback(
    (taskId: string, text: string) => {
      const trimmed = text.trim();
      if (!canWrite || !trimmed) return;
      const existing = workspaceRef.current.reminders.find((r) => r.id === taskId);
      if (!existing) return;
      const comment: TaskComment = {
        id: generateSecureId('cmt'),
        text: trimmed.slice(0, 600),
        kind: 'comment',
        createdAt: new Date().toISOString(),
        createdBy: actorName,
      };
      const updated: Reminder = {
        ...existing,
        comments: [...(existing.comments ?? []), comment],
      };
      setWorkspace((prev) => ({
        ...prev,
        reminders: prev.reminders.map((r) => (r.id === taskId ? updated : r)),
      }));
      if (activeHouseholdId) {
        runPersist(
          saveReminderDoc(activeHouseholdId, updated, vaultKeyRef.current),
          'Failed to save progress comment.'
        );
      }
    },
    [actorName, canWrite, activeHouseholdId, runPersist]
  );

  const deleteTaskComment = useCallback(
    (taskId: string, commentId: string) => {
      if (!canWrite) return;
      const existing = workspaceRef.current.reminders.find((r) => r.id === taskId);
      if (!existing || !existing.comments) return;
      const target = existing.comments.find((c) => c.id === commentId);
      if (!target || target.kind === 'activity') return;
      const updated: Reminder = {
        ...existing,
        comments: existing.comments.filter((c) => c.id !== commentId),
      };
      setWorkspace((prev) => ({
        ...prev,
        reminders: prev.reminders.map((r) => (r.id === taskId ? updated : r)),
      }));
      if (activeHouseholdId) {
        runPersist(
          saveReminderDoc(activeHouseholdId, updated, vaultKeyRef.current),
          'Failed to remove progress comment.'
        );
      }
    },
    [canWrite, activeHouseholdId, runPersist]
  );

  const toggleReminderComplete = useCallback(
    (id: string) => {
      if (!canWrite) return;
      const existing = workspaceRef.current.reminders.find((r) => r.id === id);
      if (!existing) return;
      const today = todayISO();
      const nextDone = existing.status === 'open';
      const activityComment: TaskComment = {
        id: generateSecureId('cmt'),
        text: nextDone ? 'Marked task as completed' : 'Reopened task',
        kind: 'activity',
        createdAt: new Date().toISOString(),
        createdBy: actorName,
      };
      const updated: Reminder = {
        ...existing,
        status: nextDone ? 'completed' : 'open',
        completedAt: nextDone ? today : undefined,
        completedBy: nextDone ? actorName : undefined,
        comments: [...(existing.comments ?? []), activityComment],
      };
      setWorkspace((prev) => ({
        ...prev,
        reminders: prev.reminders.map((r) => (r.id === id ? updated : r)),
      }));
      if (activeHouseholdId) {
        runPersist(
          saveReminderDoc(activeHouseholdId, updated, vaultKeyRef.current),
          'Failed to update reminder.'
        );
      }
    },
    [actorName, canWrite, activeHouseholdId, runPersist]
  );

  const deleteReminder = useCallback(
    (id: string) => {
      if (!canWrite) return;
      setWorkspace((prev) => ({
        ...prev,
        reminders: prev.reminders.filter((r) => r.id !== id),
      }));
      if (activeHouseholdId) {
        runPersist(
          deleteReminderDoc(activeHouseholdId, id),
          'Failed to delete reminder.'
        );
      }
    },
    [canWrite, activeHouseholdId, runPersist]
  );

  // Contacts
  const addContact = useCallback(
    (input: NewContactInput) => {
      if (!canWrite) return;
      const today = todayISO();
      const contact: EmergencyContact = {
        ...input,
        id: generateSecureId('con'),
        createdAt: today,
        createdBy: actorName,
        updatedAt: today,
        updatedBy: actorName,
      };
      setWorkspace((prev) => ({ ...prev, contacts: [...prev.contacts, contact] }));
      if (activeHouseholdId) {
        runPersist(
          saveContactDoc(activeHouseholdId, contact, vaultKeyRef.current),
          'Failed to save emergency contact.'
        );
      }
    },
    [actorName, canWrite, activeHouseholdId, runPersist]
  );

  const updateContact = useCallback(
    (id: string, input: Partial<NewContactInput>) => {
      if (!canWrite) return;
      const existing = workspaceRef.current.contacts.find((c) => c.id === id);
      if (!existing) return;
      const today = todayISO();
      const updated: EmergencyContact = {
        ...existing,
        ...input,
        updatedAt: today,
        updatedBy: actorName,
      };
      setWorkspace((prev) => ({
        ...prev,
        contacts: prev.contacts.map((c) => (c.id === id ? updated : c)),
      }));
      if (activeHouseholdId) {
        runPersist(
          saveContactDoc(activeHouseholdId, updated, vaultKeyRef.current),
          'Failed to update emergency contact.'
        );
      }
    },
    [actorName, canWrite, activeHouseholdId, runPersist]
  );

  const deleteContact = useCallback(
    (id: string) => {
      if (!canWrite) return;
      setWorkspace((prev) => ({
        ...prev,
        contacts: prev.contacts.filter((c) => c.id !== id),
      }));
      if (activeHouseholdId) {
        runPersist(
          deleteContactDoc(activeHouseholdId, id),
          'Failed to delete emergency contact.'
        );
      }
    },
    [canWrite, activeHouseholdId, runPersist]
  );

  const clearAllHouseholdRecords = useCallback(() => {
    if (!canManageHousehold) return;
    revokeAllBlobUrls();
    setWorkspace((prev) => ({
      ...prev,
      household: { ...prev.household, isSampleData: false },
      loans: [],
      loanEvents: [],
      policies: [],
      investments: [],
      investmentSnapshots: [],
      documents: [],
      reminders: [],
      contacts: [],
    }));
    if (activeHouseholdId) {
      runPersist(
        clearFinancialCollectionsInFirestore(activeHouseholdId),
        'Failed to clear records in Firestore.'
      );
    }
  }, [canManageHousehold, revokeAllBlobUrls, activeHouseholdId, runPersist]);

  const ownerMap = useMemo(
    () => new Map(workspace.ownerLabels.map((o) => [o.id, o])),
    [workspace.ownerLabels]
  );

  const getOwnerLabel = useCallback(
    (id: string) => ownerMap.get(id),
    [ownerMap]
  );

  const value: HouseholdContextValue = {
    authMode,
    authChecking,
    authBusy,
    authError,
    clearAuthError,
    syncError,
    clearSyncError,
    authUser,
    userHouseholds,
    isLiveFirestore,
    vaultStatus,
    vaultBusy,
    vaultError,
    clearVaultError,
    pendingRecoveryKey,
    unencryptedRecordCount,
    passkeySupported,
    householdPasskeys,
    passkeyEnrollment,
    driveSessionActive,
    driveBusy,
    driveStatusMessage,
    driveError,
    clearDriveError,
    connectGoogleDrive,
    uploadDocumentWithDrive,
    replaceDocumentFileWithDrive,
    loadDriveDocumentPreview,
    hasPolicyDraft,
    savePolicyDraft,
    loadPolicyDraft,
    clearPolicyDraft,
    setupHouseholdVault,
    acknowledgeRecoveryKey,
    unlockVault,
    unlockWithPasskey,
    preparePasskeyEnrollment,
    runPasskeyEnrollmentStep,
    cancelPasskeyEnrollment,
    removeHouseholdPasskey,
    unlockWithRecoveryKey,
    changeVaultPassphrase,
    lockVault,
    encryptLegacyRecords,
    workspace,
    currentMember,
    canWrite,
    canManageHousehold,
    signInWithGoogle,
    finishFirstTimeProfile,
    acceptInviteCode,
    switchHousehold,
    startOnboarding,
    switchActiveMember,
    resetSampleData,
    signOut,
    updateHouseholdMeta,
    updateSettings,
    markHouseholdReviewed,
    updateEmergencyNote,
    markEmergencyReviewed,
    addOwnerLabel,
    removeOwnerLabel,
    inviteFamilyMember,
    revokeInvite,
    simulateAcceptInvite,
    updateMemberRole,
    toggleMemberDriveAccess,
    removeMember,
    createLoan,
    updateLoan,
    toggleArchiveLoan,
    deleteLoan,
    addLoanEvent,
    attachDocumentToLoanEvent,
    createPolicy,
    updatePolicy,
    toggleArchivePolicy,
    deletePolicy,
    recordPolicyReview,
    createInvestment,
    updateInvestment,
    toggleArchiveInvestment,
    deleteInvestment,
    addInvestmentSnapshot,
    addStockLot,
    updateStockLot,
    deleteStockLot,
    convertStockToLotMode,
    getFirebaseIdToken,
    addDocument,
    replaceDocumentFile,
    updateDocumentLinks,
    deleteDocument,
    addReminder,
    addReminders,
    updateReminder,
    addTaskComment,
    deleteTaskComment,
    toggleReminderComplete,
    deleteReminder,
    addContact,
    updateContact,
    deleteContact,
    clearAllHouseholdRecords,
    getOwnerLabel,
  };

  return (
    <HouseholdContext.Provider value={value}>
      {children}
    </HouseholdContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useHousehold(): HouseholdContextValue {
  const ctx = useContext(HouseholdContext);
  if (!ctx) {
    throw new Error('useHousehold must be used within HouseholdProvider');
  }
  return ctx;
}
