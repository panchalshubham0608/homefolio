import { useState, type ChangeEvent } from 'react';
import {
  Download,
  ExternalLink,
  FileText,
  HardDrive,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { useHousehold } from '../../context/HouseholdContext';
import { DOCUMENT_CATEGORY_LABELS } from '../../data/labels';
import { isSafeDriveUrl } from '../../services/googleDriveService';
import type { AppRoute, HouseholdDocument } from '../../types/finance';
import { formatDate, formatFileSize } from '../../utils/format';
import { validateUploadFile } from '../../utils/validation';
import { Badge, OwnerChip } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { GoogleDriveMark } from '../../components/ui/GoogleDriveMark';
import { Modal } from '../../components/ui/Modal';
import './DocumentPreviewModal.css';

interface DocumentPreviewModalProps {
  document: HouseholdDocument | null;
  onClose: () => void;
  onNavigate: (route: AppRoute) => void;
}

export function DocumentPreviewModal({
  document: doc,
  onClose,
  onNavigate,
}: DocumentPreviewModalProps) {
  const {
    workspace,
    canWrite,
    driveBusy,
    driveStatusMessage,
    driveError,
    getOwnerLabel,
    replaceDocumentFileWithDrive,
    deleteDocument,
    loadDriveDocumentPreview,
  } = useHousehold();
  const [replaceError, setReplaceError] = useState('');
  const [downloadNote, setDownloadNote] = useState('');
  const [deleteOpen, setDeleteOpen] = useState(false);

  if (!doc) return null;

  const liveDoc = workspace.documents.find((d) => d.id === doc.id) ?? doc;
  const owner = getOwnerLabel(liveDoc.ownerLabelId);
  const isImage = liveDoc.mimeType.startsWith('image/');
  const isPdf = liveDoc.mimeType === 'application/pdf';
  const isDriveSynced = liveDoc.syncStatus === 'drive_synced';
  const hasSafeDriveLink = isSafeDriveUrl(liveDoc.driveWebViewLink);

  const handleReplace = async (e: ChangeEvent<HTMLInputElement>) => {
    setReplaceError('');
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const validation = validateUploadFile(file);
    if (!validation.valid) {
      setReplaceError(validation.error);
      return;
    }
    await replaceDocumentFileWithDrive(doc.id, file, validation.safeName);
  };

  const handleDownload = async () => {
    setDownloadNote('');
    let url = liveDoc.localPreviewUrl;
    if (!url && isDriveSynced) {
      url = (await loadDriveDocumentPreview(liveDoc.id)) ?? undefined;
    }
    if (url) {
      const a = window.document.createElement('a');
      a.href = url;
      a.setAttribute('download', liveDoc.fileName);
      a.rel = 'noopener noreferrer';
      window.document.body.appendChild(a);
      a.click();
      window.document.body.removeChild(a);
      return;
    }
    setDownloadNote(
      isDriveSynced
        ? 'Connect Google Drive to download this private file.'
        : 'Illustrative or local session document — upload a file with Google Drive sync enabled for multi-device downloads.'
    );
  };

  const resolveLinkLabel = (entityType: string, entityId: string): string => {
    if (entityType === 'loan') {
      return workspace.loans.find((l) => l.id === entityId)?.name ?? 'Loan';
    }
    if (entityType === 'insurance') {
      return workspace.policies.find((p) => p.id === entityId)?.policyName ?? 'Policy';
    }
    return workspace.investments.find((i) => i.id === entityId)?.name ?? 'Investment';
  };

  return (
    <>
      <Modal
        open={Boolean(doc)}
        onClose={() => {
          setDownloadNote('');
          setReplaceError('');
          onClose();
        }}
        title={doc.title}
        subtitle={`${DOCUMENT_CATEGORY_LABELS[doc.category]} · ${doc.issuer}`}
        size="lg"
        footer={
          <div className="flex-between flex-wrap" style={{ width: '100%' }}>
            <div className="flex-row flex-wrap">
              {canWrite ? (
                <>
                  <label className="doc-replace-label">
                    <RefreshCw size={13} /> {driveBusy ? 'Uploading…' : 'Replace file'}
                    <input
                      type="file"
                      accept=".pdf,.png,.jpg,.jpeg,.webp,application/pdf,image/png,image/jpeg,image/webp"
                      disabled={driveBusy}
                      onChange={(e) => void handleReplace(e)}
                    />
                  </label>
                  <Button
                    variant="danger-soft"
                    size="sm"
                    onClick={() => setDeleteOpen(true)}
                  >
                    <Trash2 size={13} /> Delete
                  </Button>
                </>
              ) : null}
            </div>
            <div className="flex-row">
              {hasSafeDriveLink ? (
                <a
                  href={liveDoc.driveWebViewLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-secondary btn-sm"
                >
                  <ExternalLink size={13} /> Open in Drive
                </a>
              ) : null}
              <Button variant="secondary" size="sm" onClick={onClose}>
                Close
              </Button>
              <Button
                variant="primary"
                size="sm"
                disabled={driveBusy}
                onClick={() => void handleDownload()}
              >
                <Download size={14} /> {driveBusy ? 'Loading…' : 'Download'}
              </Button>
            </div>
          </div>
        }
      >
        <div className="stack-md">
          <div className="doc-preview-frame">
            {liveDoc.localPreviewUrl && isImage ? (
              <img
                src={liveDoc.localPreviewUrl}
                alt={liveDoc.title}
                className="doc-preview-img"
              />
            ) : liveDoc.localPreviewUrl && isPdf ? (
              <iframe
                src={liveDoc.localPreviewUrl}
                title={liveDoc.title}
                className="doc-preview-pdf"
              />
            ) : isDriveSynced ? (
              <>
                <GoogleDriveMark size={34} />
                <strong style={{ fontSize: '0.94rem' }}>{liveDoc.fileName}</strong>
                <p className="text-muted" style={{ fontSize: '0.8rem', maxWidth: 420 }}>
                  Stored unencrypted in your private Google Drive folder (
                  {formatFileSize(liveDoc.fileSizeBytes)}). Load it here or open directly
                  in Google Drive.
                </p>
                <div className="flex-row flex-wrap" style={{ justifyContent: 'center' }}>
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={driveBusy}
                    onClick={() => void loadDriveDocumentPreview(liveDoc.id)}
                  >
                    {driveBusy
                      ? driveStatusMessage || 'Loading from Drive…'
                      : 'Load preview from Drive'}
                  </Button>
                  {hasSafeDriveLink ? (
                    <a
                      href={liveDoc.driveWebViewLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn btn-secondary btn-sm"
                    >
                      <ExternalLink size={13} /> Open in Google Drive
                    </a>
                  ) : null}
                </div>
              </>
            ) : (
              <>
                <FileText size={38} className="text-muted" />
                <strong style={{ fontSize: '0.94rem' }}>{liveDoc.fileName}</strong>
                <p className="text-muted" style={{ fontSize: '0.8rem', maxWidth: 420 }}>
                  Catalog metadata entry ({formatFileSize(liveDoc.fileSizeBytes)}).
                  Upload a real PDF or image using “Upload” or “Replace file” to preview
                  or sync to Google Drive.
                </p>
                <Badge tone="active">
                  <HardDrive size={11} /> Drive Ref: {liveDoc.driveFileId}
                </Badge>
              </>
            )}
          </div>

          {replaceError || driveError ? (
            <span className="field-error" role="alert">
              {replaceError || driveError}
            </span>
          ) : null}

          {downloadNote ? (
            <p className="text-secondary" style={{ fontSize: '0.8rem', background: 'var(--bg-canvas)', padding: '9px 12px', borderRadius: 8, border: '1px solid var(--border-subtle)' }}>
              {downloadNote}
            </p>
          ) : null}

          <div className="meta-grid">
            <div>
              <div className="meta-item-label">Google Drive folder</div>
              <div className="meta-item-value" style={{ fontSize: '0.83rem' }}>
                {doc.driveFolder}
              </div>
            </div>
            <div>
              <div className="meta-item-label">Owner</div>
              <div style={{ marginTop: 2 }}>
                <OwnerChip owner={owner} />
              </div>
            </div>
            <div>
              <div className="meta-item-label">Uploaded</div>
              <div className="meta-item-value">
                {formatDate(doc.uploadedAt)} by {doc.createdBy}
              </div>
            </div>
            <div>
              <div className="meta-item-label">File size &amp; format</div>
              <div className="meta-item-value tabular-nums">
                {formatFileSize(doc.fileSizeBytes)} · {isPdf ? 'PDF' : 'Image'}
              </div>
            </div>
            {doc.effectiveDate ? (
              <div>
                <div className="meta-item-label">Effective date</div>
                <div className="meta-item-value">{formatDate(doc.effectiveDate)}</div>
              </div>
            ) : null}
            {doc.expiryDate ? (
              <div>
                <div className="meta-item-label">Expiry date</div>
                <div className="meta-item-value">{formatDate(doc.expiryDate)}</div>
              </div>
            ) : null}
          </div>

          {doc.links.length > 0 ? (
            <div>
              <div className="meta-item-label" style={{ marginBottom: 6 }}>
                Linked records
              </div>
              <div className="flex-row flex-wrap">
                {doc.links.map((lnk) => (
                  <button
                    key={`${lnk.entityType}-${lnk.entityId}`}
                    type="button"
                    className="link-chip"
                    onClick={() => {
                      onClose();
                      onNavigate({
                        page:
                          lnk.entityType === 'loan'
                            ? 'loans'
                            : lnk.entityType === 'insurance'
                              ? 'insurance'
                              : 'investments',
                        id: lnk.entityId,
                      });
                    }}
                  >
                    {resolveLinkLabel(lnk.entityType, lnk.entityId)}
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          {doc.notes ? (
            <div>
              <div className="meta-item-label">Notes</div>
              <p className="text-secondary" style={{ fontSize: '0.85rem' }}>
                {doc.notes}
              </p>
            </div>
          ) : null}
        </div>
      </Modal>

      <ConfirmDialog
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        onConfirm={() => {
          deleteDocument(doc.id);
          onClose();
        }}
        title={`Delete "${doc.title}"?`}
        description="This removes the document link from Homefolio (and moves the private file to trash in Google Drive once live sync is enabled)."
        confirmLabel="Delete document"
      />
    </>
  );
}
