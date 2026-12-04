import { useState, type ChangeEvent, type DragEvent, type FormEvent } from 'react';
import { FileCheck2, HardDrive, UploadCloud, X } from 'lucide-react';
import { useHousehold } from '../../context/HouseholdContext';
import { DOCUMENT_CATEGORY_LABELS, DRIVE_FOLDERS } from '../../data/labels';
import type { DocumentCategory, DocumentLink } from '../../types/finance';
import { formatFileSize } from '../../utils/format';
import {
  generateSecureId,
  isValidISODate,
  validateUploadFile,
} from '../../utils/validation';
import { Button } from '../../components/ui/Button';
import { Drawer } from '../../components/ui/Drawer';
import { SelectField, TextAreaField, TextField } from '../../components/ui/Field';
import { NoticeBanner } from '../../components/ui/NoticeBanner';
import './UploadDocumentModal.css';

interface UploadDocumentModalProps {
  open: boolean;
  onClose: () => void;
}

export function UploadDocumentModal({ open, onClose }: UploadDocumentModalProps) {
  const { workspace, addDocument } = useHousehold();
  const [dragging, setDragging] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [sanitizedName, setSanitizedName] = useState('');
  const [fileError, setFileError] = useState('');

  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<DocumentCategory>('policy_document');
  const [issuer, setIssuer] = useState('');
  const [driveFolder, setDriveFolder] = useState<string>(DRIVE_FOLDERS[0]);
  const [ownerLabelId, setOwnerLabelId] = useState(workspace.ownerLabels[0]?.id ?? '');
  const [effectiveDate, setEffectiveDate] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [links, setLinks] = useState<DocumentLink[]>([]);
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');

  const handleFile = (file: File | undefined) => {
    setFileError('');
    if (!file) return;
    const result = validateUploadFile(file);
    if (!result.valid) {
      setSelectedFile(null);
      setSanitizedName('');
      setFileError(result.error);
      return;
    }
    setSelectedFile(file);
    setSanitizedName(result.safeName);
    if (!title.trim()) {
      setTitle(result.safeName.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' '));
    }
  };

  const onFileInput = (e: ChangeEvent<HTMLInputElement>) => {
    handleFile(e.target.files?.[0]);
    e.target.value = '';
  };

  const onDrop = (e: DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    setDragging(false);
    handleFile(e.dataTransfer.files?.[0]);
  };

  const toggleLink = (target: DocumentLink) => {
    setLinks((prev) => {
      const exists = prev.some(
        (l) => l.entityType === target.entityType && l.entityId === target.entityId
      );
      if (exists) {
        return prev.filter(
          (l) => !(l.entityType === target.entityType && l.entityId === target.entityId)
        );
      }
      return [...prev, target];
    });
  };

  const isLinked = (entityType: DocumentLink['entityType'], entityId: string) =>
    links.some((l) => l.entityType === entityType && l.entityId === entityId);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (!selectedFile) {
      setError('Select a PDF or image file (max 10 MB) to upload.');
      return;
    }
    if (!title.trim()) {
      setError('Enter a descriptive document title.');
      return;
    }
    if (effectiveDate && !isValidISODate(effectiveDate)) {
      setError('Enter a valid effective date.');
      return;
    }
    if (expiryDate && !isValidISODate(expiryDate)) {
      setError('Enter a valid expiry date.');
      return;
    }

    const previewUrl = URL.createObjectURL(selectedFile);
    addDocument({
      title: title.trim(),
      category,
      issuer: issuer.trim() || 'Household upload',
      fileName: sanitizedName,
      driveFileId: generateSecureId('drv'),
      driveFolder,
      mimeType: selectedFile.type,
      fileSizeBytes: selectedFile.size,
      ownerLabelId,
      links,
      effectiveDate: effectiveDate || undefined,
      expiryDate: expiryDate || undefined,
      notes: notes.trim() || undefined,
      syncStatus: 'local_session',
      localPreviewUrl: previewUrl,
    });

    setSelectedFile(null);
    setSanitizedName('');
    setTitle('');
    setIssuer('');
    setEffectiveDate('');
    setExpiryDate('');
    setLinks([]);
    setNotes('');
    onClose();
  };

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title="Upload Document to Google Drive"
      subtitle="Private household folder · Allowed: PDF, PNG, JPG, WEBP up to 10 MB"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="upload-doc-form">
            Save to Vault
          </Button>
        </>
      }
    >
      <form id="upload-doc-form" className="form-stack" onSubmit={handleSubmit} noValidate>
        <NoticeBanner tone="info" icon={<HardDrive size={16} />}>
          Files stay in local session memory until Google Drive sync is connected.
          Filenames are sanitized and assigned a random unpredictable Drive reference ID.
        </NoticeBanner>

        {!selectedFile ? (
          <label
            className={`upload-dropzone ${dragging ? 'dragging' : ''}`.trim()}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
          >
            <input
              type="file"
              accept=".pdf,.png,.jpg,.jpeg,.webp,application/pdf,image/png,image/jpeg,image/webp"
              onChange={onFileInput}
            />
            <UploadCloud size={26} className="text-positive" />
            <strong style={{ fontSize: '0.9rem' }}>
              Tap to choose a file or drag &amp; drop here
            </strong>
            <span className="text-muted" style={{ fontSize: '0.76rem' }}>
              PDF, PNG, JPG, or WEBP · Max 10 MB
            </span>
          </label>
        ) : (
          <div className="upload-selected-file">
            <div className="flex-row" style={{ minWidth: 0 }}>
              <FileCheck2 size={18} className="text-positive" style={{ flexShrink: 0 }} />
              <div style={{ minWidth: 0 }}>
                <div className="truncate" style={{ fontWeight: 600 }}>
                  {sanitizedName}
                </div>
                <div className="text-muted" style={{ fontSize: '0.73rem' }}>
                  {formatFileSize(selectedFile.size)} · {selectedFile.type}
                </div>
              </div>
            </div>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Remove selected file"
              onClick={() => {
                setSelectedFile(null);
                setSanitizedName('');
              }}
            >
              <X size={15} />
            </Button>
          </div>
        )}

        {fileError ? (
          <span className="field-error" role="alert">
            {fileError}
          </span>
        ) : null}

        <TextField
          id="doc-title"
          label="Document title"
          required
          placeholder="e.g. SBI Home Loan Statement — Dec 2026"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />

        <div className="form-grid-2">
          <SelectField
            id="doc-category"
            label="Category"
            value={category}
            onChange={(e) => setCategory(e.target.value as DocumentCategory)}
          >
            {(Object.keys(DOCUMENT_CATEGORY_LABELS) as DocumentCategory[]).map((key) => (
              <option key={key} value={key}>
                {DOCUMENT_CATEGORY_LABELS[key]}
              </option>
            ))}
          </SelectField>

          <TextField
            id="doc-issuer"
            label="Issuer / institution"
            placeholder="e.g. HDFC Bank, SBI Life, CAMS"
            value={issuer}
            onChange={(e) => setIssuer(e.target.value)}
          />
        </div>

        <div className="form-grid-2">
          <SelectField
            id="doc-folder"
            label="Google Drive subfolder"
            value={driveFolder}
            onChange={(e) => setDriveFolder(e.target.value)}
          >
            {DRIVE_FOLDERS.map((folder) => (
              <option key={folder} value={folder}>
                {folder}
              </option>
            ))}
          </SelectField>

          <SelectField
            id="doc-owner"
            label="Owner label"
            value={ownerLabelId}
            onChange={(e) => setOwnerLabelId(e.target.value)}
          >
            {workspace.ownerLabels.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name} ({o.relationship})
              </option>
            ))}
          </SelectField>
        </div>

        <div className="form-grid-2">
          <TextField
            id="doc-eff"
            label="Effective / statement date (optional)"
            type="date"
            value={effectiveDate}
            onChange={(e) => setEffectiveDate(e.target.value)}
          />
          <TextField
            id="doc-exp"
            label="Expiry date (optional)"
            type="date"
            value={expiryDate}
            onChange={(e) => setExpiryDate(e.target.value)}
          />
        </div>

        {/* Multi-link to financial records */}
        <div className="field">
          <span className="field-label">
            Link to financial records ({links.length} selected)
          </span>
          <div className="multi-pick-list" style={{ maxHeight: 200 }}>
            {workspace.loans.length > 0 ? (
              <>
                <div className="upload-link-group-label">Loans</div>
                {workspace.loans.map((l) => (
                  <label key={l.id} className="multi-pick-item">
                    <input
                      type="checkbox"
                      checked={isLinked('loan', l.id)}
                      onChange={() => toggleLink({ entityType: 'loan', entityId: l.id })}
                    />
                    <span className="truncate">{l.name}</span>
                  </label>
                ))}
              </>
            ) : null}
            {workspace.policies.length > 0 ? (
              <>
                <div className="upload-link-group-label">Insurance</div>
                {workspace.policies.map((p) => (
                  <label key={p.id} className="multi-pick-item">
                    <input
                      type="checkbox"
                      checked={isLinked('insurance', p.id)}
                      onChange={() =>
                        toggleLink({ entityType: 'insurance', entityId: p.id })
                      }
                    />
                    <span className="truncate">{p.policyName}</span>
                  </label>
                ))}
              </>
            ) : null}
            {workspace.investments.length > 0 ? (
              <>
                <div className="upload-link-group-label">Investments</div>
                {workspace.investments.map((i) => (
                  <label key={i.id} className="multi-pick-item">
                    <input
                      type="checkbox"
                      checked={isLinked('investment', i.id)}
                      onChange={() =>
                        toggleLink({ entityType: 'investment', entityId: i.id })
                      }
                    />
                    <span className="truncate">{i.name}</span>
                  </label>
                ))}
              </>
            ) : null}
          </div>
        </div>

        <TextAreaField
          id="doc-notes"
          label="Notes (optional)"
          placeholder="e.g. Contains signed reducing sum-assured schedule on page 4"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />

        {error ? (
          <span className="field-error" role="alert">
            {error}
          </span>
        ) : null}
      </form>
    </Drawer>
  );
}
