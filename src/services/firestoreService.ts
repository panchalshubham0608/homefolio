import {
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
  type DocumentData,
  type Firestore,
  type Unsubscribe,
  type UpdateData,
} from 'firebase/firestore';
import type {
  EmergencyContact,
  EncryptedEnvelope,
  Household,
  HouseholdDocument,
  HouseholdInvite,
  HouseholdMember,
  HouseholdSettings,
  HouseholdVaultMeta,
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
} from '../types/finance';
import { todayISO } from '../utils/format';
import { generateSecureId } from '../utils/validation';
import { getFirebaseServices } from './firebase';
import {
  decryptPayload,
  encryptPayload,
  isEncryptedEnvelope,
} from './vaultCrypto';

export interface UserProfileDoc {
  uid: string;
  email: string;
  displayName: string;
  activeHouseholdId: string | null;
  householdIds: string[];
  vaultPasskeys: Record<string, PasskeyWrappedSlot[]>;
}

type StoredHouseholdSettings = HouseholdSettings & {
  emergencyWhatToDoFirstEncrypted?: EncryptedEnvelope;
};

interface HouseholdFirestoreDoc {
  id: string;
  name: string;
  defaultCurrency: 'INR';
  createdAt: string;
  createdBy: string;
  isSampleData: boolean;
  drive: Household['drive'];
  settings: StoredHouseholdSettings;
  vault?: HouseholdVaultMeta;
  ownerLabels: OwnerLabel[];
  memberUids: string[];
  ownerUids: string[];
  writerUids: string[];
  lastClaimedInviteCode?: string;
}

const ENCRYPTED_COLLECTIONS = [
  'loans',
  'loanEvents',
  'policies',
  'investments',
  'investmentSnapshots',
  'documents',
  'reminders',
  'contacts',
] as const;

type EncryptedCollectionName = (typeof ENCRYPTED_COLLECTIONS)[number];

async function prepareSettingsForFirestore(
  householdId: string,
  settings: HouseholdSettings,
  dek: CryptoKey | null
): Promise<StoredHouseholdSettings> {
  if (!dek) {
    return { ...settings };
  }
  const encryptedNote = await encryptPayload(
    dek,
    { text: settings.emergencyWhatToDoFirst },
    householdId,
    'householdSettings',
    'emergencyWhatToDoFirst'
  );
  return {
    ...settings,
    emergencyWhatToDoFirst: '',
    emergencyWhatToDoFirstEncrypted: encryptedNote,
  };
}

export async function decryptHouseholdSettings(
  householdId: string,
  stored: StoredHouseholdSettings,
  dek: CryptoKey | null
): Promise<HouseholdSettings> {
  const { emergencyWhatToDoFirstEncrypted, ...plain } = stored;
  if (dek && isEncryptedEnvelope(emergencyWhatToDoFirstEncrypted)) {
    try {
      const decoded = await decryptPayload<{ text?: string }>(
        dek,
        emergencyWhatToDoFirstEncrypted,
        householdId,
        'householdSettings',
        'emergencyWhatToDoFirst'
      );
      return {
        ...plain,
        emergencyWhatToDoFirst: typeof decoded.text === 'string' ? decoded.text : '',
      };
    } catch {
      return plain;
    }
  }
  return plain;
}

async function encodeRecordForFirestore<T extends { id: string }>(
  householdId: string,
  collectionName: EncryptedCollectionName,
  record: T,
  dek: CryptoKey | null
): Promise<DocumentData> {
  if (!dek) {
    return record;
  }
  const envelope = await encryptPayload(
    dek,
    record,
    householdId,
    collectionName,
    record.id
  );
  return {
    id: record.id,
    ...envelope,
    serverUpdatedAt: serverTimestamp(),
  };
}

async function decodeRecordFromFirestore<T extends { id: string }>(
  householdId: string,
  collectionName: EncryptedCollectionName,
  docId: string,
  raw: DocumentData,
  dek: CryptoKey | null
): Promise<{ item: T | null; wasPlaintext: boolean }> {
  if (isEncryptedEnvelope(raw)) {
    if (!dek) {
      return { item: null, wasPlaintext: false };
    }
    const decrypted = await decryptPayload<T>(
      dek,
      raw,
      householdId,
      collectionName,
      docId
    );
    return {
      item: { ...decrypted, id: decrypted.id ?? docId },
      wasPlaintext: false,
    };
  }
  const plain = { ...(raw as T), id: (raw as { id?: string }).id ?? docId };
  return { item: plain, wasPlaintext: true };
}

interface InviteLookupDoc {
  householdId: string;
  householdName: string;
  inviteId: string;
  inviteCode: string;
  email: string;
  role: Exclude<MemberRole, 'owner'>;
  relationship: string;
  grantDriveAccess: boolean;
  status: HouseholdInvite['status'];
  expiresAt: string;
}

function db(): Firestore {
  return getFirebaseServices().db;
}

function stripBlobUrl(docItem: HouseholdDocument): Omit<HouseholdDocument, 'localPreviewUrl'> {
  const { localPreviewUrl: _unused, ...rest } = docItem;
  void _unused;
  return rest;
}

function parsePasskeySlot(raw: unknown): PasskeyWrappedSlot | null {
  if (!raw || typeof raw !== 'object') return null;
  const c = raw as Record<string, unknown>;
  if (
    typeof c.credentialId !== 'string' ||
    typeof c.prfSalt !== 'string' ||
    typeof c.hkdfSalt !== 'string' ||
    typeof c.iv !== 'string' ||
    typeof c.wrappedDek !== 'string' ||
    c.kdf !== 'HKDF-SHA256'
  ) {
    return null;
  }
  return {
    credentialId: c.credentialId,
    prfSalt: c.prfSalt,
    hkdfSalt: c.hkdfSalt,
    iv: c.iv,
    wrappedDek: c.wrappedDek,
    kdf: 'HKDF-SHA256',
    label: typeof c.label === 'string' && c.label.trim() ? c.label.trim() : 'Synced Passkey',
    ...(Array.isArray(c.transports)
      ? { transports: c.transports.filter((t): t is string => typeof t === 'string') }
      : {}),
    createdAt: typeof c.createdAt === 'string' ? c.createdAt : todayISO(),
  };
}

function parseVaultPasskeysMap(raw: unknown): Record<string, PasskeyWrappedSlot[]> {
  if (!raw || typeof raw !== 'object') return {};
  const out: Record<string, PasskeyWrappedSlot[]> = {};
  for (const [hhId, list] of Object.entries(raw as Record<string, unknown>)) {
    if (!Array.isArray(list)) continue;
    const valid = list
      .map(parsePasskeySlot)
      .filter((item): item is PasskeyWrappedSlot => item !== null);
    if (valid.length > 0) {
      out[hhId] = valid;
    }
  }
  return out;
}

export async function fetchUserProfile(uid: string): Promise<UserProfileDoc | null> {
  const snap = await getDoc(doc(db(), 'users', uid));
  if (!snap.exists()) return null;
  const data = snap.data() as Partial<UserProfileDoc>;
  return {
    uid: data.uid ?? uid,
    email: data.email ?? '',
    displayName: data.displayName ?? '',
    activeHouseholdId: data.activeHouseholdId ?? null,
    householdIds: Array.isArray(data.householdIds) ? data.householdIds : [],
    vaultPasskeys: parseVaultPasskeysMap(data.vaultPasskeys),
  };
}

export async function saveUserHouseholdPasskeys(
  uid: string,
  householdId: string,
  slots: PasskeyWrappedSlot[]
): Promise<void> {
  await updateDoc(doc(db(), 'users', uid), {
    [`vaultPasskeys.${householdId}`]: slots,
    updatedAt: serverTimestamp(),
  });
}

export interface HouseholdSummary {
  id: string;
  name: string;
  role: MemberRole;
}

export async function checkHouseholdExists(householdId: string): Promise<boolean> {
  const snap = await getDoc(doc(db(), 'households', householdId));
  return snap.exists();
}

export async function fetchUserHouseholds(
  uid: string,
  householdIds: string[]
): Promise<HouseholdSummary[]> {
  const uniqueIds = Array.from(new Set(householdIds.filter(Boolean)));
  if (uniqueIds.length === 0) return [];

  const results = await Promise.allSettled(
    uniqueIds.map(async (id): Promise<HouseholdSummary | null> => {
      const snap = await getDoc(doc(db(), 'households', id));
      if (!snap.exists()) return null;
      const data = snap.data() as Partial<HouseholdFirestoreDoc>;
      const ownerUids = Array.isArray(data.ownerUids) ? data.ownerUids : [];
      const writerUids = Array.isArray(data.writerUids) ? data.writerUids : [];
      const role: MemberRole = ownerUids.includes(uid)
        ? 'owner'
        : writerUids.includes(uid)
          ? 'member'
          : 'viewer';
      return {
        id: snap.id,
        name: data.name?.trim() || 'Household',
        role,
      };
    })
  );

  return results
    .filter(
      (r): r is PromiseFulfilledResult<HouseholdSummary | null> =>
        r.status === 'fulfilled'
    )
    .map((r) => r.value)
    .filter((item): item is HouseholdSummary => item !== null);
}

export async function setActiveHouseholdForUser(
  uid: string,
  householdId: string
): Promise<void> {
  await updateDoc(doc(db(), 'users', uid), {
    activeHouseholdId: householdId,
    updatedAt: serverTimestamp(),
  });
}

export async function createHouseholdForUser(params: {
  uid: string;
  email: string;
  displayName: string;
  householdName: string;
  staleThresholdDays?: number;
  driveFolderName?: string;
}): Promise<{ householdId: string; initialState: HouseholdWorkspaceState }> {
  const firestore = db();
  const today = todayISO();
  const householdId = generateSecureId('hh');
  const selfLabelId = generateSecureId('own');
  const jointLabelId = generateSecureId('own');
  const firstName = params.displayName.trim().split(/\s+/)[0] || params.displayName.trim();
  const folderName = params.driveFolderName?.trim() || 'Homefolio Vault';
  const normalizedEmail = params.email.trim().toLowerCase();

  const ownerLabels: OwnerLabel[] = [
    { id: selfLabelId, name: firstName, relationship: 'Self', color: '#0F5C4D' },
    { id: jointLabelId, name: 'Joint', relationship: 'Shared Household', color: '#7A5C2E' },
  ];

  const household: Household = {
    id: householdId,
    name: params.householdName.trim(),
    defaultCurrency: 'INR',
    createdAt: today,
    createdBy: params.uid,
    isSampleData: false,
    drive: {
      connected: false,
      providerLabel: 'Google Drive (Not connected)',
      rootFolderName: folderName,
      rootFolderIdMasked: 'Not linked yet',
      scope: 'drive.file',
      sharedWithMemberCount: 1,
      lastSyncedAt: today,
      subfolders: [
        `/${folderName}/Loans`,
        `/${folderName}/Insurance`,
        `/${folderName}/Investments`,
        `/${folderName}/Claims & Guides`,
        `/${folderName}/Identity & General`,
      ],
    },
    settings: {
      staleThresholdDays: params.staleThresholdDays ?? 60,
      expiryWarningMonths: 12,
      maskSensitiveByDefault: true,
      compactIndianNumbers: false,
      lastHouseholdReviewDate: today,
      emergencyLastReviewedDate: today,
      emergencyReviewedBy: params.displayName.trim(),
      emergencyWhatToDoFirst:
        'Add calm, plain-language first steps for your family here — such as which bank account pays EMIs, who to contact at your employer, and where key documents are stored.',
    },
  };

  const member: HouseholdMember = {
    uid: params.uid,
    role: 'owner',
    displayName: params.displayName.trim(),
    email: normalizedEmail,
    ownerLabelId: selfLabelId,
    relationship: 'Self',
    status: 'active',
    driveAccessGranted: true,
    joinedAt: today,
    lastActiveAt: today,
  };

  const nextWeek = new Date();
  nextWeek.setDate(nextWeek.getDate() + 7);
  const reminder: Reminder = {
    id: generateSecureId('rem'),
    title: 'Complete your first household review',
    type: 'record_review',
    dueDate: nextWeek.toISOString().slice(0, 10),
    recurrence: 'once',
    status: 'open',
    notes: 'Add loans, active insurance policies, and investments, then share access with family.',
    createdBy: params.displayName.trim(),
    createdAt: today,
  };

  const householdDocData: HouseholdFirestoreDoc & { updatedAt: unknown } = {
    ...household,
    ownerLabels,
    memberUids: [params.uid],
    ownerUids: [params.uid],
    writerUids: [params.uid],
    updatedAt: serverTimestamp(),
  };

  const batch = writeBatch(firestore);
  batch.set(doc(firestore, 'households', householdId), householdDocData);
  batch.set(doc(firestore, 'households', householdId, 'members', params.uid), {
    ...member,
    serverUpdatedAt: serverTimestamp(),
  });
  batch.set(doc(firestore, 'households', householdId, 'reminders', reminder.id), {
    ...reminder,
    serverCreatedAt: serverTimestamp(),
  });
  batch.set(
    doc(firestore, 'users', params.uid),
    {
      uid: params.uid,
      email: normalizedEmail,
      displayName: params.displayName.trim(),
      activeHouseholdId: householdId,
      householdIds: arrayUnion(householdId),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );

  await batch.commit();

  return {
    householdId,
    initialState: {
      household,
      ownerLabels,
      members: [member],
      invites: [],
      loans: [],
      loanEvents: [],
      policies: [],
      investments: [],
      investmentSnapshots: [],
      documents: [],
      reminders: [reminder],
      contacts: [],
    },
  };
}

export async function joinHouseholdWithInviteCode(params: {
  uid: string;
  email: string;
  displayName: string;
  inviteCode: string;
  existingHouseholdIds?: string[];
}): Promise<HouseholdSummary> {
  const firestore = db();
  const normalizedCode = params.inviteCode.trim().toUpperCase();
  const normalizedEmail = params.email.trim().toLowerCase();

  const lookupRef = doc(firestore, 'invitesByCode', normalizedCode);
  const lookupSnap = await getDoc(lookupRef);
  if (!lookupSnap.exists()) {
    throw new Error('INVITE_NOT_FOUND');
  }

  const invite = lookupSnap.data() as InviteLookupDoc;
  if (invite.status !== 'pending') {
    throw new Error('INVITE_USED');
  }
  if (invite.email.toLowerCase() !== normalizedEmail) {
    throw new Error('INVITE_EMAIL_MISMATCH');
  }
  if (invite.expiresAt && invite.expiresAt < todayISO()) {
    throw new Error('INVITE_EXPIRED');
  }
  if (params.existingHouseholdIds?.includes(invite.householdId)) {
    throw new Error('ALREADY_MEMBER');
  }

  const today = todayISO();
  const newLabelId = generateSecureId('own');
  const firstName = params.displayName.trim().split(/\s+/)[0] || params.displayName.trim();

  const newMember: HouseholdMember & { inviteCode: string } = {
    uid: params.uid,
    role: invite.role,
    displayName: params.displayName.trim(),
    email: normalizedEmail,
    ownerLabelId: newLabelId,
    relationship: invite.relationship || 'Family',
    status: 'active',
    driveAccessGranted: invite.grantDriveAccess,
    joinedAt: today,
    lastActiveAt: today,
    inviteCode: normalizedCode,
  };

  const newLabel: OwnerLabel = {
    id: newLabelId,
    name: firstName,
    relationship: invite.relationship || 'Family',
    color: '#3A5A40',
  };

  const householdRef = doc(firestore, 'households', invite.householdId);
  const householdUpdate: UpdateData<DocumentData> = {
    memberUids: arrayUnion(params.uid),
    ownerLabels: arrayUnion(newLabel),
    lastClaimedInviteCode: normalizedCode,
    updatedAt: serverTimestamp(),
  };
  if (invite.role === 'member') {
    householdUpdate.writerUids = arrayUnion(params.uid);
  }

  const batch = writeBatch(firestore);
  batch.update(householdRef, householdUpdate);
  batch.set(
    doc(firestore, 'households', invite.householdId, 'members', params.uid),
    newMember
  );
  batch.update(
    doc(firestore, 'households', invite.householdId, 'invites', invite.inviteId),
    { status: 'accepted' }
  );
  batch.update(lookupRef, {
    status: 'accepted',
    acceptedAt: today,
    acceptedByUid: params.uid,
  });
  batch.set(
    doc(firestore, 'users', params.uid),
    {
      uid: params.uid,
      email: normalizedEmail,
      displayName: params.displayName.trim(),
      activeHouseholdId: invite.householdId,
      householdIds: arrayUnion(invite.householdId),
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );

  await batch.commit();
  return {
    id: invite.householdId,
    name: invite.householdName || 'Shared Household',
    role: invite.role,
  };
}

/**
 * Subscribes only to structural household metadata (header, vault meta, members, invites).
 * Financial subcollections are subscribed separately once the vault is unlocked.
 */
export function subscribeHouseholdHeader(
  householdId: string,
  callbacks: {
    onHouseholdDoc: (
      household: Household,
      ownerLabels: OwnerLabel[],
      rawSettings: StoredHouseholdSettings
    ) => void;
    onMembers: (members: HouseholdMember[]) => void;
    onInvites: (invites: HouseholdInvite[]) => void;
    onMissingHousehold: () => void;
    onError: (error: unknown) => void;
  }
): Unsubscribe {
  const firestore = db();
  const unsubs: Unsubscribe[] = [];

  unsubs.push(
    onSnapshot(
      doc(firestore, 'households', householdId),
      (snap) => {
        if (!snap.exists()) {
          callbacks.onMissingHousehold();
          return;
        }
        const raw = snap.data() as HouseholdFirestoreDoc;
        const rawSettings: StoredHouseholdSettings = raw.settings;
        const { emergencyWhatToDoFirstEncrypted: _enc, ...safeSettings } = rawSettings;
        void _enc;
        const household: Household = {
          id: raw.id ?? snap.id,
          name: raw.name,
          defaultCurrency: 'INR',
          createdAt: raw.createdAt,
          createdBy: raw.createdBy,
          isSampleData: Boolean(raw.isSampleData),
          drive: raw.drive,
          settings: safeSettings,
          vault: raw.vault,
        };
        callbacks.onHouseholdDoc(
          household,
          Array.isArray(raw.ownerLabels) ? raw.ownerLabels : [],
          rawSettings
        );
      },
      callbacks.onError
    )
  );

  unsubs.push(
    onSnapshot(
      collection(firestore, 'households', householdId, 'members'),
      (snap) => {
        const items = snap.docs.map((d) => {
          const data = d.data() as HouseholdMember;
          return { ...data, uid: data.uid ?? d.id };
        });
        callbacks.onMembers(items);
      },
      callbacks.onError
    )
  );

  unsubs.push(
    onSnapshot(
      collection(firestore, 'households', householdId, 'invites'),
      (snap) => {
        const items = snap.docs.map((d) => ({
          ...(d.data() as HouseholdInvite),
          id: (d.data() as { id?: string }).id ?? d.id,
        }));
        callbacks.onInvites(items);
      },
      callbacks.onError
    )
  );

  return () => {
    for (const unsub of unsubs) {
      unsub();
    }
  };
}

/**
 * Subscribes to all 8 financial & emergency subcollections, transparently decrypting
 * AES-256-GCM envelopes using the in-memory DEK when unlocked.
 */
export function subscribeHouseholdFinancialCollections(
  householdId: string,
  dek: CryptoKey | null,
  callbacks: {
    onLoans: (loans: Loan[]) => void;
    onLoanEvents: (events: LoanEvent[]) => void;
    onPolicies: (policies: InsurancePolicy[]) => void;
    onInvestments: (investments: Investment[]) => void;
    onSnapshots: (snapshots: InvestmentSnapshot[]) => void;
    onDocuments: (documents: HouseholdDocument[]) => void;
    onReminders: (reminders: Reminder[]) => void;
    onContacts: (contacts: EmergencyContact[]) => void;
    onPlaintextStats?: (collectionName: EncryptedCollectionName, count: number) => void;
    onDecryptError?: () => void;
    onError: (error: unknown) => void;
  }
): Unsubscribe {
  const firestore = db();
  const unsubs: Unsubscribe[] = [];
  let active = true;

  const subEncrypted = <T extends { id: string }>(
    path: EncryptedCollectionName,
    handler: (items: T[]) => void
  ) => {
    let seq = 0;
    unsubs.push(
      onSnapshot(
        collection(firestore, 'households', householdId, path),
        (snap) => {
          const mySeq = ++seq;
          void (async () => {
            try {
              let plaintextCount = 0;
              let hadDecryptFailure = false;
              const decodedList: Array<T | null> = await Promise.all(
                snap.docs.map(async (d): Promise<T | null> => {
                  try {
                    const res = await decodeRecordFromFirestore<T>(
                      householdId,
                      path,
                      d.id,
                      d.data(),
                      dek
                    );
                    if (res.wasPlaintext) plaintextCount += 1;
                    return res.item;
                  } catch {
                    hadDecryptFailure = true;
                    return null;
                  }
                })
              );

              if (!active || mySeq !== seq) return;
              callbacks.onPlaintextStats?.(path, plaintextCount);
              if (hadDecryptFailure) {
                callbacks.onDecryptError?.();
              }
              const items: T[] = [];
              for (const entry of decodedList) {
                if (entry !== null) items.push(entry);
              }
              handler(items);
            } catch (err) {
              if (!active || mySeq !== seq) return;
              callbacks.onError(err);
            }
          })();
        },
        callbacks.onError
      )
    );
  };

  subEncrypted<Loan>('loans', callbacks.onLoans);
  subEncrypted<LoanEvent>('loanEvents', callbacks.onLoanEvents);
  subEncrypted<InsurancePolicy>('policies', callbacks.onPolicies);
  subEncrypted<Investment>('investments', callbacks.onInvestments);
  subEncrypted<InvestmentSnapshot>('investmentSnapshots', callbacks.onSnapshots);
  subEncrypted<HouseholdDocument>('documents', callbacks.onDocuments);
  subEncrypted<Reminder>('reminders', callbacks.onReminders);
  subEncrypted<EmergencyContact>('contacts', callbacks.onContacts);

  return () => {
    active = false;
    for (const unsub of unsubs) {
      unsub();
    }
  };
}

// Targeted persistence writes

export async function saveHouseholdFields(
  householdId: string,
  fields: Partial<{
    name: string;
    drive: Household['drive'];
    settings: HouseholdSettings;
    ownerLabels: OwnerLabel[];
    isSampleData: boolean;
    vault: HouseholdVaultMeta;
  }>,
  dek: CryptoKey | null = null
): Promise<void> {
  const payload: UpdateData<DocumentData> = {
    ...fields,
    updatedAt: serverTimestamp(),
  };
  if (fields.settings) {
    payload.settings = await prepareSettingsForFirestore(
      householdId,
      fields.settings,
      dek
    );
  }
  await updateDoc(doc(db(), 'households', householdId), payload);
}

/**
 * Encrypts all legacy plaintext documents across all 8 financial subcollections
 * plus the emergency "what to do first" guide in Firestore.
 */
export async function encryptAllExistingRecordsInFirestore(
  householdId: string,
  dek: CryptoKey
): Promise<{ encryptedCount: number }> {
  const firestore = db();
  let encryptedCount = 0;

  // 1. Encrypt emergency instructions on household root doc if currently plaintext
  const hhRef = doc(firestore, 'households', householdId);
  const hhSnap = await getDoc(hhRef);
  if (hhSnap.exists()) {
    const raw = hhSnap.data() as HouseholdFirestoreDoc;
    if (
      raw.settings &&
      raw.settings.emergencyWhatToDoFirst &&
      !isEncryptedEnvelope(raw.settings.emergencyWhatToDoFirstEncrypted)
    ) {
      const nextSettings = await prepareSettingsForFirestore(
        householdId,
        raw.settings,
        dek
      );
      await updateDoc(hhRef, {
        settings: nextSettings,
        updatedAt: serverTimestamp(),
      });
      encryptedCount += 1;
    }
  }

  // 2. Encrypt all plaintext records across the 8 financial subcollections in batches
  const pendingWrites: Array<{
    ref: ReturnType<typeof doc>;
    data: DocumentData;
  }> = [];

  for (const colName of ENCRYPTED_COLLECTIONS) {
    const snap = await getDocs(collection(firestore, 'households', householdId, colName));
    for (const d of snap.docs) {
      const raw = d.data();
      if (isEncryptedEnvelope(raw)) continue;
      const cleanRecord =
        colName === 'documents'
          ? stripBlobUrl({ ...(raw as HouseholdDocument), id: (raw as { id?: string }).id ?? d.id })
          : { ...raw, id: (raw as { id?: string }).id ?? d.id };
      const encoded = await encodeRecordForFirestore(
        householdId,
        colName,
        cleanRecord as { id: string },
        dek
      );
      pendingWrites.push({ ref: d.ref, data: encoded });
    }
  }

  const BATCH_LIMIT = 400;
  for (let i = 0; i < pendingWrites.length; i += BATCH_LIMIT) {
    const chunk = pendingWrites.slice(i, i + BATCH_LIMIT);
    const batch = writeBatch(firestore);
    for (const item of chunk) {
      batch.set(item.ref, item.data);
    }
    await batch.commit();
    encryptedCount += chunk.length;
  }

  return { encryptedCount };
}

export async function saveLoanDoc(
  householdId: string,
  loan: Loan,
  dek: CryptoKey | null = null
): Promise<void> {
  const data = await encodeRecordForFirestore(householdId, 'loans', loan, dek);
  await setDoc(doc(db(), 'households', householdId, 'loans', loan.id), data);
}

export async function saveLoanEventDoc(
  householdId: string,
  event: LoanEvent,
  dek: CryptoKey | null = null
): Promise<void> {
  const data = await encodeRecordForFirestore(householdId, 'loanEvents', event, dek);
  await setDoc(doc(db(), 'households', householdId, 'loanEvents', event.id), data);
}

export async function deleteLoanDocs(
  householdId: string,
  loanId: string,
  eventIds: string[]
): Promise<void> {
  const firestore = db();
  const batch = writeBatch(firestore);
  batch.delete(doc(firestore, 'households', householdId, 'loans', loanId));
  for (const eid of eventIds) {
    batch.delete(doc(firestore, 'households', householdId, 'loanEvents', eid));
  }
  await batch.commit();
}

export async function savePolicyDoc(
  householdId: string,
  policy: InsurancePolicy,
  dek: CryptoKey | null = null
): Promise<void> {
  const data = await encodeRecordForFirestore(householdId, 'policies', policy, dek);
  await setDoc(doc(db(), 'households', householdId, 'policies', policy.id), data);
}

export async function deletePolicyDoc(householdId: string, policyId: string): Promise<void> {
  await deleteDoc(doc(db(), 'households', householdId, 'policies', policyId));
}

export async function saveInvestmentDoc(
  householdId: string,
  investment: Investment,
  dek: CryptoKey | null = null
): Promise<void> {
  const data = await encodeRecordForFirestore(
    householdId,
    'investments',
    investment,
    dek
  );
  await setDoc(doc(db(), 'households', householdId, 'investments', investment.id), data);
}

export async function saveInvestmentSnapshotDoc(
  householdId: string,
  snapshot: InvestmentSnapshot,
  dek: CryptoKey | null = null
): Promise<void> {
  const data = await encodeRecordForFirestore(
    householdId,
    'investmentSnapshots',
    snapshot,
    dek
  );
  await setDoc(
    doc(db(), 'households', householdId, 'investmentSnapshots', snapshot.id),
    data
  );
}

export async function deleteInvestmentDocs(
  householdId: string,
  investmentId: string,
  snapshotIds: string[]
): Promise<void> {
  const firestore = db();
  const batch = writeBatch(firestore);
  batch.delete(doc(firestore, 'households', householdId, 'investments', investmentId));
  for (const sid of snapshotIds) {
    batch.delete(doc(firestore, 'households', householdId, 'investmentSnapshots', sid));
  }
  await batch.commit();
}

export async function saveDocumentMeta(
  householdId: string,
  documentItem: HouseholdDocument,
  dek: CryptoKey | null = null
): Promise<void> {
  const clean = stripBlobUrl(documentItem);
  const data = await encodeRecordForFirestore(householdId, 'documents', clean, dek);
  await setDoc(doc(db(), 'households', householdId, 'documents', documentItem.id), data);
}

export async function deleteDocumentMeta(
  householdId: string,
  documentId: string
): Promise<void> {
  await deleteDoc(doc(db(), 'households', householdId, 'documents', documentId));
}

export async function saveReminderDoc(
  householdId: string,
  reminder: Reminder,
  dek: CryptoKey | null = null
): Promise<void> {
  const data = await encodeRecordForFirestore(householdId, 'reminders', reminder, dek);
  await setDoc(doc(db(), 'households', householdId, 'reminders', reminder.id), data);
}

export async function deleteReminderDoc(
  householdId: string,
  reminderId: string
): Promise<void> {
  await deleteDoc(doc(db(), 'households', householdId, 'reminders', reminderId));
}

export async function saveContactDoc(
  householdId: string,
  contact: EmergencyContact,
  dek: CryptoKey | null = null
): Promise<void> {
  const data = await encodeRecordForFirestore(householdId, 'contacts', contact, dek);
  await setDoc(doc(db(), 'households', householdId, 'contacts', contact.id), data);
}

export async function deleteContactDoc(
  householdId: string,
  contactId: string
): Promise<void> {
  await deleteDoc(doc(db(), 'households', householdId, 'contacts', contactId));
}

export async function createInviteInFirestore(
  householdId: string,
  householdName: string,
  invite: HouseholdInvite
): Promise<void> {
  const firestore = db();
  const lookup: InviteLookupDoc = {
    householdId,
    householdName,
    inviteId: invite.id,
    inviteCode: invite.inviteCode.toUpperCase(),
    email: invite.email.toLowerCase(),
    role: invite.role,
    relationship: invite.relationship,
    grantDriveAccess: invite.grantDriveAccess,
    status: 'pending',
    expiresAt: invite.expiresAt,
  };
  const batch = writeBatch(firestore);
  batch.set(doc(firestore, 'households', householdId, 'invites', invite.id), invite);
  batch.set(doc(firestore, 'invitesByCode', lookup.inviteCode), lookup);
  await batch.commit();
}

export async function revokeInviteInFirestore(
  householdId: string,
  inviteId: string,
  inviteCode: string
): Promise<void> {
  const firestore = db();
  const batch = writeBatch(firestore);
  batch.update(doc(firestore, 'households', householdId, 'invites', inviteId), {
    status: 'revoked',
  });
  batch.update(doc(firestore, 'invitesByCode', inviteCode.toUpperCase()), {
    status: 'revoked',
  });
  await batch.commit();
}

export async function updateMemberRoleInFirestore(
  householdId: string,
  memberUid: string,
  role: MemberRole
): Promise<void> {
  const firestore = db();
  const householdRef = doc(firestore, 'households', householdId);
  const memberRef = doc(firestore, 'households', householdId, 'members', memberUid);

  const batch = writeBatch(firestore);
  batch.update(memberRef, { role });
  if (role === 'owner') {
    batch.update(householdRef, {
      ownerUids: arrayUnion(memberUid),
      writerUids: arrayUnion(memberUid),
      memberUids: arrayUnion(memberUid),
      updatedAt: serverTimestamp(),
    });
  } else if (role === 'member') {
    batch.update(householdRef, {
      ownerUids: arrayRemove(memberUid),
      writerUids: arrayUnion(memberUid),
      memberUids: arrayUnion(memberUid),
      updatedAt: serverTimestamp(),
    });
  } else {
    batch.update(householdRef, {
      ownerUids: arrayRemove(memberUid),
      writerUids: arrayRemove(memberUid),
      memberUids: arrayUnion(memberUid),
      updatedAt: serverTimestamp(),
    });
  }
  await batch.commit();
}

export async function updateMemberDriveAccessInFirestore(
  householdId: string,
  memberUid: string,
  driveAccessGranted: boolean,
  drive: Household['drive']
): Promise<void> {
  const firestore = db();
  const batch = writeBatch(firestore);
  batch.update(doc(firestore, 'households', householdId, 'members', memberUid), {
    driveAccessGranted,
  });
  batch.update(doc(firestore, 'households', householdId), {
    drive,
    updatedAt: serverTimestamp(),
  });
  await batch.commit();
}

export async function removeMemberFromFirestore(
  householdId: string,
  memberUid: string,
  drive: Household['drive']
): Promise<void> {
  const firestore = db();
  const batch = writeBatch(firestore);
  batch.delete(doc(firestore, 'households', householdId, 'members', memberUid));
  batch.update(doc(firestore, 'households', householdId), {
    memberUids: arrayRemove(memberUid),
    writerUids: arrayRemove(memberUid),
    ownerUids: arrayRemove(memberUid),
    drive,
    updatedAt: serverTimestamp(),
  });
  await batch.commit();
}

export async function clearFinancialCollectionsInFirestore(
  householdId: string
): Promise<void> {
  const firestore = db();
  const subcollections = [
    'loans',
    'loanEvents',
    'policies',
    'investments',
    'investmentSnapshots',
    'documents',
    'reminders',
    'contacts',
  ];

  for (const name of subcollections) {
    const snap = await getDocs(collection(firestore, 'households', householdId, name));
    if (snap.empty) continue;
    const batch = writeBatch(firestore);
    for (const d of snap.docs) {
      batch.delete(d.ref);
    }
    await batch.commit();
  }
  await updateDoc(doc(firestore, 'households', householdId), {
    isSampleData: false,
    updatedAt: serverTimestamp(),
  });
}
