import { useState, type FormEvent } from 'react';
import {
  Check,
  ChevronRight,
  Edit3,
  ExternalLink,
  FileText,
  Folder,
  FolderPlus,
  Loader2,
  Lock,
  RefreshCw,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { useHousehold } from '../../context/HouseholdContext';
import { buildSafeDriveFolderUrl } from '../../services/googleDriveService';
import type { InsurancePolicy, Loan } from '../../types/finance';
import { buildPolicyDriveFolderName } from '../insurance/policyDocuments';
import { buildLoanDriveFolderName } from '../loans/loanDocuments';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { GoogleDriveMark } from '../../components/ui/GoogleDriveMark';
import { formatDate } from '../../utils/format';
import './DriveConnectCard.css';

interface DriveConnectCardProps {
  variant: 'loan' | 'policy' | 'banner' | 'settings';
  loan?: Pick<Loan, 'id' | 'name' | 'driveFolderId' | 'driveFolderName'>;
  policy?: Pick<
    InsurancePolicy,
    'id' | 'policyName' | 'driveFolderId' | 'driveFolderName'
  >;
  onOpenShare?: () => void;
  onOpenSettings?: () => void;
}

export function DriveConnectCard({
  variant,
  loan,
  policy,
  onOpenShare,
  onOpenSettings,
}: DriveConnectCardProps) {
  const {
    workspace,
    authUser,
    isLiveFirestore,
    canWrite,
    canManageHousehold,
    driveSessionActive,
    driveBusy,
    driveStatusMessage,
    driveError,
    clearDriveError,
    connectGoogleDrive,
    updateHouseholdMeta,
  } = useHousehold();

  const { drive } = workspace.household;
  const rootName = drive.rootFolderName.trim() || 'Homefolio Vault';
  const rootFolderUrl = drive.rootFolderId
    ? buildSafeDriveFolderUrl(drive.rootFolderId)
    : null;
  const loanFolderName = loan ? buildLoanDriveFolderName(loan) : '';
  const loanFolderUrl = loan?.driveFolderId
    ? buildSafeDriveFolderUrl(loan.driveFolderId)
    : null;
  const policyFolderName = policy ? buildPolicyDriveFolderName(policy) : '';
  const policyFolderUrl = policy?.driveFolderId
    ? buildSafeDriveFolderUrl(policy.driveFolderId)
    : null;
  const sharedCount = workspace.members.filter((m) => m.driveAccessGranted).length;

  const [editingFolder, setEditingFolder] = useState(false);
  const [folderDraft, setFolderDraft] = useState(rootName);

  const handleSaveRootFolderName = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = folderDraft.trim().replace(/[\\/:*?"<>|]+/g, ' ');
    if (cleaned) {
      updateHouseholdMeta({ driveFolderName: cleaned });
    }
    setEditingFolder(false);
  };

  if (variant === 'loan' && loan) {
    const isFolderReady = Boolean(loan.driveFolderId);
    const statusLabel = isFolderReady
      ? driveSessionActive
        ? 'Drive live'
        : 'Folder connected'
      : driveSessionActive
        ? 'Ready to create folder'
        : drive.connected
          ? 'Reconnect to create folder'
          : 'Google Drive not connected';
    const statusTone = isFolderReady
      ? 'active'
      : driveSessionActive
        ? 'goal'
        : 'muted';

    return (
      <div className={`drive-loan-card ${isFolderReady ? 'is-ready' : ''}`.trim()}>
        <div className="drive-loan-top">
          <div className="drive-loan-id">
            <span className="drive-brand-tile" aria-hidden="true">
              <GoogleDriveMark size={18} />
            </span>
            <div className="drive-loan-meta">
              <div className="drive-loan-status-row">
                <span className={`drive-status-dot is-${statusTone}`} aria-hidden="true" />
                <span className="drive-loan-status-text">{statusLabel}</span>
              </div>
              <div
                className="drive-breadcrumb"
                title={`/${rootName}/Loans/${loanFolderName}`}
              >
                <span className="drive-crumb-muted">{rootName}</span>
                <ChevronRight size={11} className="drive-crumb-sep" aria-hidden="true" />
                <span className="drive-crumb-muted">Loans</span>
                <ChevronRight size={11} className="drive-crumb-sep" aria-hidden="true" />
                <span className="drive-crumb-leaf">{loanFolderName}</span>
              </div>
            </div>
          </div>

          <div className="drive-loan-actions">
            {loanFolderUrl ? (
              <a
                href={loanFolderUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-secondary btn-sm"
              >
                <ExternalLink size={13} /> Open in Drive
              </a>
            ) : isLiveFirestore && canWrite ? (
              <Button
                variant={driveSessionActive ? 'soft' : 'primary'}
                size="sm"
                disabled={driveBusy}
                onClick={() => {
                  clearDriveError();
                  void connectGoogleDrive({ loanId: loan.id });
                }}
              >
                {driveBusy ? (
                  <>
                    <Loader2 size={13} className="drive-spin" /> Setting up…
                  </>
                ) : driveSessionActive || drive.connected ? (
                  <>
                    <FolderPlus size={13} /> Create loan folder
                  </>
                ) : (
                  <>
                    <GoogleDriveMark size={13} /> Connect Google Drive
                  </>
                )}
              </Button>
            ) : null}
          </div>
        </div>

        <div className="drive-loan-foot">
          {driveBusy && driveStatusMessage ? (
            <span className="drive-live-progress">
              <Loader2 size={12} className="drive-spin" /> {driveStatusMessage}
            </span>
          ) : (
            <span>
              Files are stored unencrypted in this Drive folder · Details &amp; links stay
              encrypted in Homefolio.
            </span>
          )}
        </div>

        {driveError ? (
          <div className="drive-inline-error" role="alert">
            <span>{driveError}</span>
            <button
              type="button"
              className="drive-inline-error-close"
              aria-label="Dismiss error"
              onClick={clearDriveError}
            >
              <X size={13} />
            </button>
          </div>
        ) : null}
      </div>
    );
  }

  if (variant === 'policy' && policy) {
    const isFolderReady = Boolean(policy.driveFolderId);
    const statusLabel = isFolderReady
      ? driveSessionActive
        ? 'Drive live'
        : 'Folder connected'
      : driveSessionActive
        ? 'Ready to create folder'
        : drive.connected
          ? 'Reconnect to create folder'
          : 'Google Drive not connected';
    const statusTone = isFolderReady
      ? 'active'
      : driveSessionActive
        ? 'goal'
        : 'muted';

    return (
      <div className={`drive-loan-card ${isFolderReady ? 'is-ready' : ''}`.trim()}>
        <div className="drive-loan-top">
          <div className="drive-loan-id">
            <span className="drive-brand-tile" aria-hidden="true">
              <GoogleDriveMark size={18} />
            </span>
            <div className="drive-loan-meta">
              <div className="drive-loan-status-row">
                <span className={`drive-status-dot is-${statusTone}`} aria-hidden="true" />
                <span className="drive-loan-status-text">{statusLabel}</span>
              </div>
              <div
                className="drive-breadcrumb"
                title={`/${rootName}/Insurance/${policyFolderName}`}
              >
                <span className="drive-crumb-muted">{rootName}</span>
                <ChevronRight size={11} className="drive-crumb-sep" aria-hidden="true" />
                <span className="drive-crumb-muted">Insurance</span>
                <ChevronRight size={11} className="drive-crumb-sep" aria-hidden="true" />
                <span className="drive-crumb-leaf">{policyFolderName}</span>
              </div>
            </div>
          </div>

          <div className="drive-loan-actions">
            {policyFolderUrl ? (
              <a
                href={policyFolderUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-secondary btn-sm"
              >
                <ExternalLink size={13} /> Open in Drive
              </a>
            ) : isLiveFirestore && canWrite ? (
              <Button
                variant={driveSessionActive ? 'soft' : 'primary'}
                size="sm"
                disabled={driveBusy}
                onClick={() => {
                  clearDriveError();
                  void connectGoogleDrive({ policyId: policy.id });
                }}
              >
                {driveBusy ? (
                  <>
                    <Loader2 size={13} className="drive-spin" /> Setting up…
                  </>
                ) : driveSessionActive || drive.connected ? (
                  <>
                    <FolderPlus size={13} /> Create policy folder
                  </>
                ) : (
                  <>
                    <GoogleDriveMark size={13} /> Connect Google Drive
                  </>
                )}
              </Button>
            ) : null}
          </div>
        </div>

        <div className="drive-loan-foot">
          {driveBusy && driveStatusMessage ? (
            <span className="drive-live-progress">
              <Loader2 size={12} className="drive-spin" /> {driveStatusMessage}
            </span>
          ) : (
            <span>
              Files are stored unencrypted in this Drive folder · Details &amp; links stay
              encrypted in Homefolio.
            </span>
          )}
        </div>

        {driveError ? (
          <div className="drive-inline-error" role="alert">
            <span>{driveError}</span>
            <button
              type="button"
              className="drive-inline-error-close"
              aria-label="Dismiss error"
              onClick={clearDriveError}
            >
              <X size={13} />
            </button>
          </div>
        ) : null}
      </div>
    );
  }

  if (variant === 'banner') {
    return (
      <div className="drive-vault-banner">
        <div className="drive-vault-banner-top">
          <div className="drive-vault-banner-left">
            <span className="drive-brand-tile is-lg" aria-hidden="true">
              <GoogleDriveMark size={22} />
            </span>
            <div className="drive-vault-banner-copy">
              <div className="flex-row flex-wrap" style={{ gap: 7 }}>
                <strong className="drive-vault-title">
                  Google Drive · /{rootName}
                </strong>
                <Badge
                  tone={driveSessionActive ? 'active' : drive.connected ? 'goal' : 'warn'}
                >
                  <span
                    className={`drive-status-dot is-${
                      driveSessionActive ? 'active' : drive.connected ? 'goal' : 'warn'
                    }`}
                    aria-hidden="true"
                  />
                  {driveSessionActive
                    ? 'Drive live'
                    : drive.connected
                      ? 'Connected · Reconnect to upload'
                      : 'Not connected'}
                </Badge>
              </div>
              <p className="drive-vault-desc">
                {driveBusy && driveStatusMessage ? (
                  <span className="drive-live-progress">
                    <Loader2 size={12} className="drive-spin" /> {driveStatusMessage}
                  </span>
                ) : (
                  <>
                    Files upload unencrypted to Drive so you can view them anytime; metadata
                    is encrypted in Firestore. Shared strictly with {sharedCount} family{' '}
                    {sharedCount === 1 ? 'member' : 'members'} via least-privilege{' '}
                    <code>drive.file</code> scope.
                  </>
                )}
              </p>
            </div>
          </div>

          <div className="flex-row flex-wrap" style={{ gap: 8 }}>
            {isLiveFirestore && canWrite && !driveSessionActive ? (
              <Button
                variant={drive.connected ? 'secondary' : 'primary'}
                size="sm"
                disabled={driveBusy}
                onClick={() => {
                  clearDriveError();
                  void connectGoogleDrive();
                }}
              >
                {driveBusy ? (
                  <>
                    <Loader2 size={13} className="drive-spin" /> Connecting…
                  </>
                ) : drive.connected ? (
                  <>
                    <RefreshCw size={13} /> Reconnect Drive
                  </>
                ) : (
                  <>
                    <GoogleDriveMark size={13} /> Connect Google Drive
                  </>
                )}
              </Button>
            ) : null}
            {rootFolderUrl ? (
              <a
                href={rootFolderUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-secondary btn-sm"
              >
                <ExternalLink size={13} /> Open Drive folder
              </a>
            ) : null}
            {onOpenShare ? (
              <Button variant="secondary" size="sm" onClick={onOpenShare}>
                <Users size={13} /> Sharing
              </Button>
            ) : null}
            {onOpenSettings ? (
              <Button variant="ghost" size="sm" onClick={onOpenSettings}>
                Settings
              </Button>
            ) : null}
          </div>
        </div>

        {driveError ? (
          <div className="drive-inline-error" role="alert">
            <span>{driveError}</span>
            <button
              type="button"
              className="drive-inline-error-close"
              aria-label="Dismiss error"
              onClick={clearDriveError}
            >
              <X size={13} />
            </button>
          </div>
        ) : null}
      </div>
    );
  }

  // variant === 'settings'
  return (
    <Card className="drive-settings-card">
      <div className="drive-settings-head">
        <div className="drive-settings-id">
          <span className="drive-brand-tile is-lg" aria-hidden="true">
            <GoogleDriveMark size={22} />
          </span>
          <div className="drive-settings-title-wrap">
            <div className="flex-row flex-wrap" style={{ gap: 8 }}>
              <h2 className="card-title">Google Drive</h2>
              <Badge
                tone={driveSessionActive ? 'active' : drive.connected ? 'goal' : 'neutral'}
              >
                {driveSessionActive
                  ? 'Session active'
                  : drive.connected
                    ? 'Connected'
                    : 'Not connected'}
              </Badge>
            </div>
            <p className="card-subtitle">
              {authUser ? authUser.email : 'Google account'}
              {drive.connected && drive.lastSyncedAt
                ? ` · Last synced ${formatDate(drive.lastSyncedAt)}`
                : ' · Connect once to create your household document folders'}
            </p>
          </div>
        </div>

        <div className="flex-row flex-wrap" style={{ gap: 8 }}>
          {rootFolderUrl ? (
            <a
              href={rootFolderUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-secondary btn-sm"
            >
              <ExternalLink size={13} /> Open folder
            </a>
          ) : null}
          {isLiveFirestore && canWrite ? (
            <Button
              variant={driveSessionActive ? 'secondary' : 'primary'}
              size="sm"
              disabled={driveBusy}
              onClick={() => {
                clearDriveError();
                void connectGoogleDrive();
              }}
            >
              {driveBusy ? (
                <>
                  <Loader2 size={13} className="drive-spin" /> Connecting…
                </>
              ) : driveSessionActive ? (
                <>
                  <Check size={13} /> Refresh Drive sync
                </>
              ) : drive.connected ? (
                <>
                  <RefreshCw size={13} /> Reconnect Drive
                </>
              ) : (
                <>
                  <GoogleDriveMark size={13} /> Connect Google Drive
                </>
              )}
            </Button>
          ) : null}
        </div>
      </div>

      {driveBusy && driveStatusMessage ? (
        <div className="drive-settings-progress">
          <Loader2 size={14} className="drive-spin" />
          <span>{driveStatusMessage}</span>
        </div>
      ) : null}

      {driveError ? (
        <div className="drive-inline-error" role="alert">
          <span>{driveError}</span>
          <button
            type="button"
            className="drive-inline-error-close"
            aria-label="Dismiss error"
            onClick={clearDriveError}
          >
            <X size={13} />
          </button>
        </div>
      ) : null}

      {/* Core Household Folder & Layout Preview */}
      <div className="drive-folder-preview">
        <div className="drive-folder-preview-head">
          <div className="flex-row" style={{ gap: 7, minWidth: 0 }}>
            <Folder size={15} className="text-positive" style={{ flexShrink: 0 }} />
            <span className="drive-folder-preview-label">Core household folder</span>
          </div>
          {canManageHousehold && !drive.rootFolderId && !editingFolder ? (
            <button
              type="button"
              className="drive-text-action"
              onClick={() => {
                setFolderDraft(rootName);
                setEditingFolder(true);
              }}
            >
              <Edit3 size={12} /> Rename
            </button>
          ) : null}
        </div>

        {editingFolder ? (
          <form className="drive-folder-edit-form" onSubmit={handleSaveRootFolderName}>
            <input
              type="text"
              className="field-input"
              value={folderDraft}
              onChange={(e) => setFolderDraft(e.target.value)}
              maxLength={60}
              aria-label="Core Google Drive folder name"
              autoFocus
            />
            <Button variant="primary" size="sm" type="submit">
              Save
            </Button>
            <Button
              variant="ghost"
              size="sm"
              type="button"
              onClick={() => setEditingFolder(false)}
            >
              Cancel
            </Button>
          </form>
        ) : (
          <div className="drive-tree">
            <div className="drive-tree-root">/{rootName}</div>
            <div className="drive-tree-children">
              <div className="drive-tree-branch">
                <span className="drive-tree-node">Loans /</span>
                <span className="drive-tree-hint">Dedicated subfolder per loan account</span>
              </div>
              <div className="drive-tree-branch">
                <span className="drive-tree-node">Insurance /</span>
                <span className="drive-tree-hint">Dedicated subfolder per insurance policy</span>
              </div>
              <div className="drive-tree-branch">
                <span className="drive-tree-node">Investments /</span>
                <span className="drive-tree-hint">CAS statements &amp; holding proofs</span>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Clear 3-Pillar Storage & Privacy Architecture */}
      <div className="drive-pillars-grid">
        <div className="drive-pillar">
          <FileText size={15} className="drive-pillar-icon" aria-hidden="true" />
          <div>
            <strong>Files stored unencrypted in Drive</strong>
            <p>
              PDFs and images open natively in Google Drive anytime — even outside
              Homefolio.
            </p>
          </div>
        </div>
        <div className="drive-pillar">
          <Lock size={15} className="drive-pillar-icon" aria-hidden="true" />
          <div>
            <strong>Metadata encrypted in Firestore</strong>
            <p>
              Document titles, categories, notes, and Drive links are AES-256-GCM
              encrypted with your household vault key.
            </p>
          </div>
        </div>
        <div className="drive-pillar">
          <ShieldCheck size={15} className="drive-pillar-icon" aria-hidden="true" />
          <div>
            <strong>Least-privilege drive.file access</strong>
            <p>
              Homefolio only accesses folders it creates and never generates public links.
            </p>
          </div>
        </div>
      </div>
    </Card>
  );
}
