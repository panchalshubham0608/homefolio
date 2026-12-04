import type {
  HouseholdDocument,
  HouseholdInvite,
  HouseholdWorkspaceState,
  MemberRole,
} from '../types/finance';

/**
 * Clean persistence and integration boundaries designed so the current
 * in-memory UI preview can be wired directly to:
 *  - Firebase Authentication (Google Sign-In)
 *  - Cloud Firestore (household-scoped collections with security rules)
 *  - Google Drive API (private shared household folder using `drive.file` scope)
 *
 * TODO(security): When implementing live adapters:
 *  1. Never store OAuth/Firebase session tokens in localStorage or sessionStorage.
 *     Use Firebase Auth SDK managed persistence or HttpOnly/Secure/SameSite cookies
 *     via a Backend-for-Frontend (BFF) session endpoint.
 *  2. Enforce household membership and owner-only RBAC inside Firestore Security Rules
 *     and server-side Google Drive ACL sync — never rely on frontend guards alone.
 *  3. Validate uploaded files on the server/BFF (magic bytes, MIME allow-list, size
 *     limit, antivirus scan, and PDF CDR stripping) before saving to Google Drive.
 *  4. Use Google Drive least-privilege scope (`https://www.googleapis.com/auth/drive.file`)
 *     and never generate public "anyoneWithLink" sharing permissions.
 *  5. Configure Firebase App Check and enforce TLS 1.2+ with `Cache-Control: no-store`.
 */

export interface AuthAdapter {
  signInWithGoogle: () => Promise<{ uid: string; displayName: string; email: string }>;
  signOut: () => Promise<void>;
}

export interface FirestoreHouseholdRepository {
  loadWorkspace: (householdId: string) => Promise<HouseholdWorkspaceState | null>;
  saveWorkspace: (state: HouseholdWorkspaceState) => Promise<void>;
  sendFamilyInvite: (householdId: string, invite: HouseholdInvite) => Promise<void>;
  updateMemberRole: (householdId: string, uid: string, role: MemberRole) => Promise<void>;
  revokeMemberAccess: (householdId: string, uid: string) => Promise<void>;
}

export interface GoogleDriveVaultAdapter {
  ensureHouseholdFolder: (folderName: string) => Promise<{ folderId: string }>;
  uploadPrivateFile: (
    file: File,
    driveFolder: string
  ) => Promise<{ driveFileId: string; sanitizedName: string }>;
  syncFolderPermissions: (
    folderId: string,
    email: string,
    role: 'writer' | 'reader'
  ) => Promise<void>;
  revokeFolderPermission: (folderId: string, email: string) => Promise<void>;
  getAuthenticatedDownload: (doc: HouseholdDocument) => Promise<Blob>;
}

export const INTEGRATION_ARCHITECTURE_NOTES = {
  auth: {
    provider: 'Firebase Authentication (Google OAuth 2.0)',
    mode: 'In-memory session (pending Firebase Auth wiring)',
    securityControls: [
      'No passwords stored by Homefolio',
      'No tokens persisted in localStorage / sessionStorage',
      'Full client-state reset & redirect on sign out',
      'Requires invited Google email verification to join a household',
    ],
  },
  database: {
    provider: 'Cloud Firestore (Household-scoped collections)',
    mode: 'Local session state (pending Firestore wiring)',
    securityControls: [
      'Data scoped under households/{householdId}/*',
      'Audit fields (createdAt, createdBy, updatedAt, updatedBy) on every record',
      'Immutable history subcollections for loanEvents & investmentSnapshots',
      'Server-side Firestore Rules enforce RBAC (owner / member / viewer)',
    ],
  },
  storage: {
    provider: 'Google Drive (Private Household Folder)',
    mode: 'Local session blobs (pending Drive OAuth wiring)',
    securityControls: [
      'Least-privilege drive.file OAuth scope (app-created folder only)',
      'Zero public share links — restricted strictly to household Google accounts',
      'Allow-list: PDF, PNG, JPG, WEBP up to 10 MB per file',
      'Automatic permission revocation planned when removing a family member',
    ],
  },
} as const;
