import { useState, type ChangeEvent } from 'react';
import {
  Download,
  FileText,
  HardDrive,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { useHousehold } from '../../context/HouseholdContext';
import { DOCUMENT_CATEGORY_LABELS } from '../../data/labels';
import type { AppRoute, HouseholdDocument } from '../../types/finance';
import { formatDate, formatFileSize } from '../../utils/format';
import { generateSecureId, validateUploadFile } from '../../utils/validation';
import { Badge, OwnerChip } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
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
  const { workspace, canWrite, getOwnerLabel, replaceDocumentFile, deleteDocument } =
    useHousehold();
  const [replaceError, setReplaceError] = useState('');
  const [downloadNote, setDownloadNote] = useState('');
  const [deleteOpen, setDeleteOpen] = useState(false);

  if (!doc) return null;

  const owner = getOwnerLabel(doc.ownerLabelId);
  const isImage = doc.mimeType.startsWith('image/');
  const isPdf = doc.mimeType === 'application/pdf';

  const handleReplace = (e: ChangeEvent<HTMLInputElement>) => {
    setReplaceError('');
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const validation = validateUploadFile(file);
    if (!validation.valid) {
      setReplaceError(validation.error);
      return;
    }
    const url = URL.createObjectURL(file);
    replaceDocumentFile(doc.id, {
      fileName: validation.safeName,
      driveFileId: generateSecureId('drv'),
      mimeType: file.type,
      fileSizeBytes: file.size,
      localPreviewUrl: url,
    });
  };

  const handleDownload = () => {
    if (doc.localPreviewUrl) {
      const a = window.document.createElement('a');
      a.href = doc.localPreviewUrl;
      a.setAttribute('download', doc.fileName);
      a.rel = 'noopener noreferrer';
      window.document.body.appendChild(a);
      a.click();
      window.document.body.removeChild(a);
      return;
    }
    setDownloadNote(
      'Illustrative sample document — live authenticated downloads will stream directly from your private Google Drive folder once connected.'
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
                    <RefreshCw size={13} /> Replace file
                    <input
                      type="file"
                      accept=".pdf,.png,.jpg,.jpeg,.webp,application/pdf,image/png,image/jpeg,image/webp"
                      onChange={handleReplace}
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
              <Button variant="secondary" size="sm" onClick={onClose}>
                Close
              </Button>
              <Button variant="primary" size="sm" onClick={handleDownload}>
                <Download size={14} /> Download
              </Button>
            </div>
          </div>
        }
      >
        <div className="stack-md">
          <div className="doc-preview-frame">
            {doc.localPreviewUrl && isImage ? (
              <img
                src={doc.localPreviewUrl}
                alt={doc.title}
                className="doc-preview-img"
              />
            ) : doc.localPreviewUrl && isPdf ? (
              <iframe
                src={doc.localPreviewUrl}
                title={doc.title}
                className="doc-preview-pdf"
              />
            ) : (
              <>
                <FileText size={38} className="text-muted" />
                <strong style={{ fontSize: '0.94rem' }}>{doc.fileName}</strong>
                <p className="text-muted" style={{ fontSize: '0.8rem', maxWidth: 420 }}>
                  Sample Drive vault metadata entry ({formatFileSize(doc.fileSizeBytes)}).
                  Upload a real PDF or image using “Upload” or “Replace file” to test
                  the in-app viewer right away.
                </p>
                <Badge tone="active">
                  <HardDrive size={11} /> Private Drive Ref: {doc.driveFileId}
                </Badge>
              </>
            )}
          </div>

          {replaceError ? (
            <span className="field-error" role="alert">
              {replaceError}
            </span>
          ) : null}

          {downloadNote ? (
            <p className="text-secondary" style={{ fontSize: '0.8rem', background: '#faf9f5', padding: '9px 12px', borderRadius: 8, border: '1px solid var(--border-subtle)' }}>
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
