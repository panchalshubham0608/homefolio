import { useState, type ChangeEvent } from 'react';
import {
  ArrowUpRight,
  Download,
  Eye,
  FileText,
  HardDrive,
  Loader2,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { useHousehold } from '../../context/HouseholdContext';
import { DOCUMENT_CATEGORY_LABELS } from '../../data/labels';
import { isSafeDriveUrl } from '../../services/googleDriveService';
import { formatFinancialYearLabel } from '../loans/loanDocuments';
import type { AppRoute, HouseholdDocument } from '../../types/finance';
import { formatDate, formatFileSize } from '../../utils/format';
import { validateUploadFile } from '../../utils/validation';
import { Badge, OwnerChip } from '../../components/ui/Badge';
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
        title={liveDoc.title}
        subtitle={`${DOCUMENT_CATEGORY_LABELS[liveDoc.category]} · ${liveDoc.issuer}`}
        size="lg"
        footer={
          <div className="doc-modal-footer">
            <div className="doc-modal-footer-group is-manage">
              {canWrite ? (
                <>
                  <label
                    className={`doc-action-pill is-subtle ${
                      driveBusy ? 'is-disabled' : ''
                    }`.trim()}
                  >
                    <RefreshCw
                      size={14}
                      className={driveBusy ? 'doc-spin' : undefined}
                      aria-hidden="true"
                    />
                    <span>{driveBusy ? 'Uploading…' : 'Replace file'}</span>
                    <input
                      type="file"
                      accept=".pdf,.png,.jpg,.jpeg,.webp,application/pdf,image/png,image/jpeg,image/webp"
                      disabled={driveBusy}
                      onChange={(e) => void handleReplace(e)}
                    />
                  </label>
                  <button
                    type="button"
                    className="doc-action-pill is-danger"
                    disabled={driveBusy}
                    onClick={() => setDeleteOpen(true)}
                  >
                    <Trash2 size={14} aria-hidden="true" />
                    <span>Delete</span>
                  </button>
                </>
              ) : null}
            </div>

            <div className="doc-modal-footer-group is-primary">
              {hasSafeDriveLink ? (
                <a
                  href={liveDoc.driveWebViewLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="doc-action-pill is-drive"
                >
                  <GoogleDriveMark size={14} />
                  <span>Open in Drive</span>
                  <ArrowUpRight size={13} className="doc-action-ext" aria-hidden="true" />
                </a>
              ) : null}
              <button
                type="button"
                className="doc-action-pill is-brand"
                disabled={driveBusy}
                onClick={() => void handleDownload()}
              >
                {driveBusy ? (
                  <Loader2 size={14} className="doc-spin" aria-hidden="true" />
                ) : (
                  <Download size={14} aria-hidden="true" />
                )}
                <span>{driveBusy ? 'Loading…' : 'Download'}</span>
              </button>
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
                <span className="doc-preview-emblem" aria-hidden="true">
                  <GoogleDriveMark size={28} />
                </span>
                <div className="doc-preview-copy">
                  <strong className="doc-preview-filename">{liveDoc.fileName}</strong>
                  <p className="doc-preview-hint">
                    Stored unencrypted in your private Google Drive folder (
                    {formatFileSize(liveDoc.fileSizeBytes)}). Load an inline preview or
                    open directly in Drive.
                  </p>
                </div>
                <div className="doc-preview-actions">
                  <button
                    type="button"
                    className="doc-action-pill is-brand"
                    disabled={driveBusy}
                    onClick={() => void loadDriveDocumentPreview(liveDoc.id)}
                  >
                    {driveBusy ? (
                      <Loader2 size={14} className="doc-spin" aria-hidden="true" />
                    ) : (
                      <Eye size={14} aria-hidden="true" />
                    )}
                    <span>
                      {driveBusy
                        ? driveStatusMessage || 'Loading preview…'
                        : 'Load preview'}
                    </span>
                  </button>
                  {hasSafeDriveLink ? (
                    <a
                      href={liveDoc.driveWebViewLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="doc-action-pill is-drive"
                    >
                      <GoogleDriveMark size={14} />
                      <span>Open in Drive</span>
                      <ArrowUpRight size={13} className="doc-action-ext" aria-hidden="true" />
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
                {liveDoc.driveFolder}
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
                {formatDate(liveDoc.uploadedAt)} by {liveDoc.updatedBy || liveDoc.createdBy}
              </div>
            </div>
            <div>
              <div className="meta-item-label">File size &amp; format</div>
              <div className="meta-item-value tabular-nums">
                {formatFileSize(liveDoc.fileSizeBytes)} · {isPdf ? 'PDF' : 'Image'}
              </div>
            </div>
            {liveDoc.financialYear ? (
              <div>
                <div className="meta-item-label">Financial year</div>
                <div className="meta-item-value tabular-nums">
                  {formatFinancialYearLabel(liveDoc.financialYear)}
                </div>
              </div>
            ) : null}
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
