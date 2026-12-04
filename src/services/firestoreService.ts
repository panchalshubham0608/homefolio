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
  Household,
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
  Reminder,
} from '../types/finance';
import { todayISO } from '../utils/format';
import { generateSecureId } from '../utils/validation';
import { getFirebaseServices } from './firebase';

export interface UserProfileDoc {
  uid: string;
  email: string;
  displayName: string;
  activeHouseholdId: string | null;
  householdIds: string[];
}

interface HouseholdFirestoreDoc {
  id: string;
  name: string;
  defaultCurrency: 'INR';
  createdAt: string;
  createdBy: string;
  isSampleData: boolean;
  drive: Household['drive'];
  settings: HouseholdSettings;
  ownerLabels: OwnerLabel[];
  memberUids: string[];
  ownerUids: string[];
  writerUids: string[];
  lastClaimedInviteCode?: string;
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
  };
}

export async function checkHouseholdExists(householdId: string): Promise<boolean> {
  const snap = await getDoc(doc(db(), 'households', householdId));
  return snap.exists();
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
}): Promise<{ householdId: string }> {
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
  return { householdId: invite.householdId };
}

export function subscribeHouseholdWorkspace(
  householdId: string,
  callbacks: {
    onHouseholdDoc: (household: Household, ownerLabels: OwnerLabel[]) => void;
    onMembers: (members: HouseholdMember[]) => void;
    onInvites: (invites: HouseholdInvite[]) => void;
    onLoans: (loans: Loan[]) => void;
    onLoanEvents: (events: LoanEvent[]) => void;
    onPolicies: (policies: InsurancePolicy[]) => void;
    onInvestments: (investments: Investment[]) => void;
    onSnapshots: (snapshots: InvestmentSnapshot[]) => void;
    onDocuments: (documents: HouseholdDocument[]) => void;
    onReminders: (reminders: Reminder[]) => void;
    onContacts: (contacts: EmergencyContact[]) => void;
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
        const household: Household = {
          id: raw.id ?? snap.id,
          name: raw.name,
          defaultCurrency: 'INR',
          createdAt: raw.createdAt,
          createdBy: raw.createdBy,
          isSampleData: Boolean(raw.isSampleData),
          drive: raw.drive,
          settings: raw.settings,
        };
        callbacks.onHouseholdDoc(household, Array.isArray(raw.ownerLabels) ? raw.ownerLabels : []);
      },
      callbacks.onError
    )
  );

  const sub = <T,>(path: string, handler: (items: T[]) => void) => {
    unsubs.push(
      onSnapshot(
        collection(firestore, 'households', householdId, path),
        (snap) => {
          const items = snap.docs.map((d) => ({ ...(d.data() as T), id: (d.data() as { id?: string }).id ?? d.id }));
          handler(items);
        },
        callbacks.onError
      )
    );
  };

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

  sub<HouseholdInvite>('invites', callbacks.onInvites);
  sub<Loan>('loans', callbacks.onLoans);
  sub<LoanEvent>('loanEvents', callbacks.onLoanEvents);
  sub<InsurancePolicy>('policies', callbacks.onPolicies);
  sub<Investment>('investments', callbacks.onInvestments);
  sub<InvestmentSnapshot>('investmentSnapshots', callbacks.onSnapshots);
  sub<HouseholdDocument>('documents', callbacks.onDocuments);
  sub<Reminder>('reminders', callbacks.onReminders);
  sub<EmergencyContact>('contacts', callbacks.onContacts);

  return () => {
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
  }>
): Promise<void> {
  await updateDoc(doc(db(), 'households', householdId), {
    ...fields,
    updatedAt: serverTimestamp(),
  });
}

export async function saveLoanDoc(householdId: string, loan: Loan): Promise<void> {
  await setDoc(doc(db(), 'households', householdId, 'loans', loan.id), loan);
}

export async function saveLoanEventDoc(householdId: string, event: LoanEvent): Promise<void> {
  await setDoc(doc(db(), 'households', householdId, 'loanEvents', event.id), event);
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
  policy: InsurancePolicy
): Promise<void> {
  await setDoc(doc(db(), 'households', householdId, 'policies', policy.id), policy);
}

export async function deletePolicyDoc(householdId: string, policyId: string): Promise<void> {
  await deleteDoc(doc(db(), 'households', householdId, 'policies', policyId));
}

export async function saveInvestmentDoc(
  householdId: string,
  investment: Investment
): Promise<void> {
  await setDoc(
    doc(db(), 'households', householdId, 'investments', investment.id),
    investment
  );
}

export async function saveInvestmentSnapshotDoc(
  householdId: string,
  snapshot: InvestmentSnapshot
): Promise<void> {
  await setDoc(
    doc(db(), 'households', householdId, 'investmentSnapshots', snapshot.id),
    snapshot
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
  documentItem: HouseholdDocument
): Promise<void> {
  await setDoc(
    doc(db(), 'households', householdId, 'documents', documentItem.id),
    stripBlobUrl(documentItem)
  );
}

export async function deleteDocumentMeta(
  householdId: string,
  documentId: string
): Promise<void> {
  await deleteDoc(doc(db(), 'households', householdId, 'documents', documentId));
}

export async function saveReminderDoc(
  householdId: string,
  reminder: Reminder
): Promise<void> {
  await setDoc(doc(db(), 'households', householdId, 'reminders', reminder.id), reminder);
}

export async function deleteReminderDoc(
  householdId: string,
  reminderId: string
): Promise<void> {
  await deleteDoc(doc(db(), 'households', householdId, 'reminders', reminderId));
}

export async function saveContactDoc(
  householdId: string,
  contact: EmergencyContact
): Promise<void> {
  await setDoc(doc(db(), 'households', householdId, 'contacts', contact.id), contact);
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
