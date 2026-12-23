/**
 * Least-Privilege Google Drive API v3 Client (`https://www.googleapis.com/auth/drive.file`).
 *
 * Security invariants:
 * - Requests ONLY `drive.file` scope: Homefolio can access exclusively the
 *   household folder and files that Homefolio itself creates — never the rest of Drive.
 * - OAuth access tokens are returned to caller for strictly in-memory storage
 *   (NEVER persisted to localStorage, sessionStorage, or IndexedDB, and never logged).
 * - Never creates public (`type: 'anyone'`) sharing permissions.
 */

import {
  GoogleAuthProvider,
  reauthenticateWithPopup,
  type User,
} from 'firebase/auth';

const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_BASE = 'https://www.googleapis.com/upload/drive/v3';
const DRIVE_FILE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
const FOLDER_MIME = 'application/vnd.google-apps.folder';

export interface DriveAccessSession {
  accessToken: string;
  expiresAtMs: number;
}

export interface DriveFolderRef {
  id: string;
  name: string;
  webViewLink: string;
}

export interface DriveUploadedFile {
  id: string;
  name: string;
  webViewLink: string;
}

function escapeDriveQueryLiteral(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

export function buildSafeDriveFolderUrl(folderId: string): string {
  const cleanId = encodeURIComponent(folderId.trim());
  return `https://drive.google.com/drive/folders/${cleanId}`;
}

export function isSafeDriveUrl(url?: string): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' && parsed.hostname === 'drive.google.com';
  } catch {
    return false;
  }
}

async function driveJsonFetch<T>(
  url: string,
  accessToken: string,
  init: RequestInit = {}
): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${accessToken}`);
  const res = await fetch(url, { ...init, headers });
  if (!res.ok) {
    let detail = `Google Drive request failed (${res.status}).`;
    try {
      const errJson = (await res.json()) as {
        error?: { message?: string; status?: string };
      };
      const apiMsg = errJson?.error?.message;
      if (res.status === 401) {
        detail = 'Google Drive session expired. Please reconnect Google Drive.';
      } else if (res.status === 403 && apiMsg?.toLowerCase().includes('api has not been used')) {
        const projectNum = apiMsg.match(/project\s+(\d+)/i)?.[1];
        detail = projectNum
          ? `Google Drive API (drive.googleapis.com) is not enabled on Google Cloud project #${projectNum} yet, or is still propagating. Confirm Google Drive API is enabled on project #${projectNum} in Google Cloud Console, wait 2–5 minutes, and retry.`
          : 'Google Drive API (drive.googleapis.com) is not enabled on your Firebase/Google Cloud project yet, or is still propagating. Enable it in Google Cloud Console, wait 2–5 minutes, and retry.';
      } else if (apiMsg) {
        detail = apiMsg;
      }
    } catch {
      // Fallback to HTTP status message
    }
    throw new Error(detail);
  }
  return (await res.json()) as T;
}

function toUserFacingDriveAuthError(err: unknown): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code ?? '')
      : '';
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return 'Google Drive sign-in was cancelled. Click Connect Google Drive whenever you are ready.';
  }
  if (code === 'auth/popup-blocked') {
    return 'Your browser blocked the Google Drive sign-in popup. Allow popups for Homefolio and try again.';
  }
  if (code === 'auth/network-request-failed') {
    return 'Network error while connecting to Google Drive. Check your connection and try again.';
  }
  if (code === 'auth/unauthorized-domain') {
    return 'This domain is not authorized for Google Sign-In in Firebase Authentication settings.';
  }
  if (err instanceof Error && err.message) {
    return err.message;
  }
  return 'Could not connect Google Drive. Please try again.';
}

/**
 * Prompts the signed-in Google user for least-privilege `drive.file` consent
 * and returns a short-lived in-memory access token (~50 min TTL).
 */
export async function requestGoogleDriveAccess(
  firebaseUser: User
): Promise<DriveAccessSession> {
  const provider = new GoogleAuthProvider();
  provider.addScope(DRIVE_FILE_SCOPE);
  provider.setCustomParameters({
    ...(firebaseUser.email ? { login_hint: firebaseUser.email } : {}),
    include_granted_scopes: 'true',
  });

  let result;
  try {
    result = await reauthenticateWithPopup(firebaseUser, provider);
  } catch (err: unknown) {
    throw new Error(toUserFacingDriveAuthError(err));
  }

  const credential = GoogleAuthProvider.credentialFromResult(result);
  const accessToken = credential?.accessToken;
  if (!accessToken) {
    throw new Error(
      'Google did not return a Drive access token. Please allow Google Drive file access and try again.'
    );
  }

  return {
    accessToken,
    expiresAtMs: Date.now() + 50 * 60 * 1000,
  };
}

async function checkFolderExists(
  accessToken: string,
  folderId: string
): Promise<DriveFolderRef | null> {
  try {
    const data = await driveJsonFetch<{
      id?: string;
      name?: string;
      trashed?: boolean;
      webViewLink?: string;
    }>(
      `${DRIVE_API_BASE}/files/${encodeURIComponent(folderId)}?fields=id,name,trashed,webViewLink`,
      accessToken
    );
    if (!data.id || data.trashed) return null;
    return {
      id: data.id,
      name: data.name ?? '',
      webViewLink: data.webViewLink || buildSafeDriveFolderUrl(data.id),
    };
  } catch {
    return null;
  }
}

/**
 * Finds or creates a subfolder inside `parentFolderId` (defaults to `'root'`).
 */
export async function ensureDriveFolder(
  accessToken: string,
  folderName: string,
  parentFolderId = 'root'
): Promise<DriveFolderRef> {
  const cleanName = folderName.trim() || 'Homefolio Vault';
  const q = [
    `mimeType='${FOLDER_MIME}'`,
    `name='${escapeDriveQueryLiteral(cleanName)}'`,
    `'${escapeDriveQueryLiteral(parentFolderId)}' in parents`,
    'trashed=false',
  ].join(' and ');

  const searchUrl = `${DRIVE_API_BASE}/files?q=${encodeURIComponent(q)}&spaces=drive&fields=files(id,name,webViewLink)&pageSize=1`;
  const existing = await driveJsonFetch<{
    files?: Array<{ id: string; name: string; webViewLink?: string }>;
  }>(searchUrl, accessToken);

  const first = existing.files?.[0];
  if (first?.id) {
    return {
      id: first.id,
      name: first.name,
      webViewLink: first.webViewLink || buildSafeDriveFolderUrl(first.id),
    };
  }

  const created = await driveJsonFetch<{
    id: string;
    name: string;
    webViewLink?: string;
  }>(`${DRIVE_API_BASE}/files?fields=id,name,webViewLink`, accessToken, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: cleanName,
      mimeType: FOLDER_MIME,
      parents: [parentFolderId],
    }),
  });

  return {
    id: created.id,
    name: created.name,
    webViewLink: created.webViewLink || buildSafeDriveFolderUrl(created.id),
  };
}

/**
 * Ensures the household's core Drive folder and its `Loans` subfolder exist.
 */
export async function ensureHouseholdDriveFolders(
  accessToken: string,
  params: {
    rootFolderName: string;
    existingRootFolderId?: string;
    existingLoansFolderId?: string;
  }
): Promise<{ rootFolderId: string; loansFolderId: string }> {
  let rootRef: DriveFolderRef | null = null;
  if (params.existingRootFolderId) {
    rootRef = await checkFolderExists(accessToken, params.existingRootFolderId);
  }
  if (!rootRef) {
    rootRef = await ensureDriveFolder(accessToken, params.rootFolderName, 'root');
  }

  let loansRef: DriveFolderRef | null = null;
  if (params.existingLoansFolderId) {
    loansRef = await checkFolderExists(accessToken, params.existingLoansFolderId);
  }
  if (!loansRef) {
    loansRef = await ensureDriveFolder(accessToken, 'Loans', rootRef.id);
  }

  return {
    rootFolderId: rootRef.id,
    loansFolderId: loansRef.id,
  };
}

/**
 * Ensures an individual loan's dedicated subfolder exists inside
 * `<Household Root Folder>/Loans/<Loan Folder Name>`.
 */
export async function ensureLoanDedicatedDriveFolder(
  accessToken: string,
  params: {
    rootFolderName: string;
    existingRootFolderId?: string;
    existingLoansFolderId?: string;
    existingLoanFolderId?: string;
    loanFolderName: string;
  }
): Promise<{
  rootFolderId: string;
  loansFolderId: string;
  loanFolderId: string;
  loanFolderUrl: string;
}> {
  const { rootFolderId, loansFolderId } = await ensureHouseholdDriveFolders(
    accessToken,
    {
      rootFolderName: params.rootFolderName,
      existingRootFolderId: params.existingRootFolderId,
      existingLoansFolderId: params.existingLoansFolderId,
    }
  );

  let loanRef: DriveFolderRef | null = null;
  if (params.existingLoanFolderId) {
    loanRef = await checkFolderExists(accessToken, params.existingLoanFolderId);
  }
  if (!loanRef) {
    loanRef = await ensureDriveFolder(accessToken, params.loanFolderName, loansFolderId);
  }

  return {
    rootFolderId,
    loansFolderId,
    loanFolderId: loanRef.id,
    loanFolderUrl: loanRef.webViewLink,
  };
}

/**
 * Ensures an individual insurance policy's dedicated subfolder exists inside
 * `<Household Root Folder>/Insurance/<Policy Folder Name>`.
 */
export async function ensurePolicyDedicatedDriveFolder(
  accessToken: string,
  params: {
    rootFolderName: string;
    existingRootFolderId?: string;
    existingInsuranceFolderId?: string;
    existingPolicyFolderId?: string;
    policyFolderName: string;
  }
): Promise<{
  rootFolderId: string;
  insuranceFolderId: string;
  policyFolderId: string;
  policyFolderUrl: string;
}> {
  let rootRef: DriveFolderRef | null = null;
  if (params.existingRootFolderId) {
    rootRef = await checkFolderExists(accessToken, params.existingRootFolderId);
  }
  if (!rootRef) {
    rootRef = await ensureDriveFolder(accessToken, params.rootFolderName, 'root');
  }

  let insuranceRef: DriveFolderRef | null = null;
  if (params.existingInsuranceFolderId) {
    insuranceRef = await checkFolderExists(
      accessToken,
      params.existingInsuranceFolderId
    );
  }
  if (!insuranceRef) {
    insuranceRef = await ensureDriveFolder(accessToken, 'Insurance', rootRef.id);
  }

  let policyRef: DriveFolderRef | null = null;
  if (params.existingPolicyFolderId) {
    policyRef = await checkFolderExists(accessToken, params.existingPolicyFolderId);
  }
  if (!policyRef) {
    policyRef = await ensureDriveFolder(
      accessToken,
      params.policyFolderName,
      insuranceRef.id
    );
  }

  return {
    rootFolderId: rootRef.id,
    insuranceFolderId: insuranceRef.id,
    policyFolderId: policyRef.id,
    policyFolderUrl: policyRef.webViewLink,
  };
}

/**
 * Ensures a nested slash-delimited subfolder path (e.g. `/Homefolio Vault/Insurance`)
 * exists inside the household root folder and returns the leaf folder ID.
 */
export async function ensureSubfolderPathInDrive(
  accessToken: string,
  params: {
    rootFolderName: string;
    existingRootFolderId?: string;
    folderPath: string;
  }
): Promise<{ rootFolderId: string; targetFolderId: string }> {
  let rootRef: DriveFolderRef | null = null;
  if (params.existingRootFolderId) {
    rootRef = await checkFolderExists(accessToken, params.existingRootFolderId);
  }
  if (!rootRef) {
    rootRef = await ensureDriveFolder(accessToken, params.rootFolderName, 'root');
  }

  const segments = params.folderPath
    .split('/')
    .map((s) => s.trim())
    .filter(Boolean);

  // Skip leading segment if it matches the household root folder name
  const startIdx =
    segments.length > 0 &&
    segments[0].toLowerCase() === params.rootFolderName.trim().toLowerCase()
      ? 1
      : 0;

  let parentId = rootRef.id;
  for (let i = startIdx; i < segments.length; i += 1) {
    const child = await ensureDriveFolder(accessToken, segments[i], parentId);
    parentId = child.id;
  }

  return {
    rootFolderId: rootRef.id,
    targetFolderId: parentId,
  };
}

/**
 * Uploads a validated PDF or image file into a specific private Google Drive folder.
 */
export async function uploadFileToDriveFolder(
  accessToken: string,
  params: {
    file: File;
    fileName: string;
    parentFolderId: string;
    description?: string;
  }
): Promise<DriveUploadedFile> {
  const metadata = {
    name: params.fileName,
    parents: [params.parentFolderId],
    ...(params.description ? { description: params.description } : {}),
  };

  const form = new FormData();
  form.append(
    'metadata',
    new Blob([JSON.stringify(metadata)], { type: 'application/json' })
  );
  form.append('file', params.file, params.fileName);

  const created = await driveJsonFetch<{
    id: string;
    name: string;
    webViewLink?: string;
  }>(
    `${DRIVE_UPLOAD_BASE}/files?uploadType=multipart&fields=id,name,webViewLink`,
    accessToken,
    {
      method: 'POST',
      body: form,
    }
  );

  return {
    id: created.id,
    name: created.name,
    webViewLink:
      created.webViewLink ||
      `https://drive.google.com/file/d/${encodeURIComponent(created.id)}/view`,
  };
}

/**
 * Downloads an authenticated file from Google Drive as an in-memory Blob.
 */
export async function downloadDriveFileBlob(
  accessToken: string,
  driveFileId: string
): Promise<Blob> {
  const res = await fetch(
    `${DRIVE_API_BASE}/files/${encodeURIComponent(driveFileId)}?alt=media`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  );
  if (!res.ok) {
    if (res.status === 401) {
      throw new Error('Google Drive session expired. Please reconnect Google Drive.');
    }
    throw new Error(`Could not download file from Google Drive (${res.status}).`);
  }
  return res.blob();
}

/**
 * Soft-deletes (trashes) a Homefolio-managed file in Google Drive.
 */
export async function trashDriveFile(
  accessToken: string,
  driveFileId: string
): Promise<void> {
  await driveJsonFetch(
    `${DRIVE_API_BASE}/files/${encodeURIComponent(driveFileId)}`,
    accessToken,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ trashed: true }),
    }
  );
}

/**
 * Privately shares the household root folder with a specific invited family member email.
 * Never creates public (`anyone`) links.
 */
export async function shareDriveFolderPrivately(
  accessToken: string,
  folderId: string,
  email: string,
  role: 'writer' | 'reader'
): Promise<void> {
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail) return;
  await driveJsonFetch(
    `${DRIVE_API_BASE}/files/${encodeURIComponent(folderId)}/permissions?sendNotificationEmail=false`,
    accessToken,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'user',
        role,
        emailAddress: cleanEmail,
      }),
    }
  );
}
