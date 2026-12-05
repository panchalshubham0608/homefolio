import { useState, type ChangeEvent, type DragEvent, type FormEvent } from 'react';
import {
  FileCheck2,
  Folder,
  Loader2,
  Lock,
  UploadCloud,
  X,
} from 'lucide-react';
import { useHousehold } from '../../context/HouseholdContext';
import { DOCUMENT_CATEGORY_LABELS, DRIVE_FOLDERS } from '../../data/labels';
import type { DocumentCategory, DocumentLink } from '../../types/finance';
import { formatFileSize } from '../../utils/format';
import { isValidISODate, validateUploadFile } from '../../utils/validation';
import { Button } from '../../components/ui/Button';
import { Drawer } from '../../components/ui/Drawer';
import { SelectField, TextAreaField, TextField } from '../../components/ui/Field';
import { GoogleDriveMark } from '../../components/ui/GoogleDriveMark';
import './UploadDocumentModal.css';

export interface UploadDocumentPreset {
  loanId?: string;
  loanName?: string;
  title?: string;
  category?: DocumentCategory;
  issuer?: string;
  driveFolder?: string;
  checklistKey?: string;
}

interface UploadDocumentModalProps {
  open: boolean;
  onClose: () => void;
  preset?: UploadDocumentPreset;
}

export function UploadDocumentModal({
  open,
  onClose,
  preset,
}: UploadDocumentModalProps) {
  const {
    workspace,
    isLiveFirestore,
    driveSessionActive,
    driveBusy,
    driveStatusMessage,
    driveError,
    clearDriveError,
    connectGoogleDrive,
    uploadDocumentWithDrive,
  } = useHousehold();

  const isLoanUpload = Boolean(preset?.loanId);
  const rootName = workspace.household.drive.rootFolderName.trim() || 'Homefolio Vault';

  // Non-loan uploads use general household Drive folders (loans always upload per loan account)
  const generalFolders = DRIVE_FOLDERS.filter(
    (folder) => !folder.endsWith('/Loans')
  ).map((folder) => {
    const leaf = folder.split('/').pop() ?? folder;
    return `/${rootName}/${leaf}`;
  });

  const [dragging, setDragging] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [sanitizedName, setSanitizedName] = useState('');
  const [fileError, setFileError] = useState('');

  const [title, setTitle] = useState(preset?.title ?? '');
  const [category, setCategory] = useState<DocumentCategory>(
    preset?.category ?? (isLoanUpload ? 'loan_statement' : 'policy_document')
  );
  const [issuer, setIssuer] = useState(preset?.issuer ?? '');
  const [driveFolder, setDriveFolder] = useState<string>(
    preset?.driveFolder ?? generalFolders[0] ?? `/${rootName}/Identity & General`
  );
  const [ownerLabelId, setOwnerLabelId] = useState(workspace.ownerLabels[0]?.id ?? '');
  const [effectiveDate, setEffectiveDate] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [links, setLinks] = useState<DocumentLink[]>(() =>
    preset?.loanId ? [{ entityType: 'loan', entityId: preset.loanId }] : []
  );
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');

  const targetLoan = preset?.loanId
    ? workspace.loans.find((l) => l.id === preset.loanId)
    : undefined;
  const resolvedLoanName = preset?.loanName ?? targetLoan?.name;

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

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    clearDriveError();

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

    const finalLinks: DocumentLink[] = preset?.loanId
      ? [{ entityType: 'loan', entityId: preset.loanId }]
      : links.filter((l) => l.entityType !== 'loan');

    const saved = await uploadDocumentWithDrive({
      file: selectedFile,
      fileName: sanitizedName,
      title: title.trim(),
      category,
      issuer: issuer.trim() || 'Household upload',
      driveFolder,
      ownerLabelId,
      links: finalLinks,
      loanId: preset?.loanId,
      checklistKey: preset?.checklistKey,
      effectiveDate: effectiveDate || undefined,
      expiryDate: expiryDate || undefined,
      notes: notes.trim() || undefined,
    });

    if (saved) {
      onClose();
    }
  };

  const activeError = error || driveError;
  const hasLinkableRecords =
    workspace.policies.length > 0 || workspace.investments.length > 0;

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={isLoanUpload ? 'Upload Loan Document' : 'Upload Document'}
      subtitle={
        resolvedLoanName
          ? `${resolvedLoanName} · Stored in dedicated Google Drive folder`
          : 'Stored in Google Drive · Metadata encrypted in Homefolio'
      }
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={driveBusy}>
            Cancel
          </Button>
          <Button
            variant="primary"
            type="submit"
            form="upload-doc-form"
            disabled={driveBusy}
          >
            {driveBusy ? (
              <>
                <Loader2 size={14} className="upload-spin" /> Uploading…
              </>
            ) : isLiveFirestore ? (
              <>
                <GoogleDriveMark size={14} /> Upload to Google Drive
              </>
            ) : (
              'Save Document'
            )}
          </Button>
        </>
      }
    >
      <form
        id="upload-doc-form"
        className="form-stack"
        onSubmit={(e) => void handleSubmit(e)}
        noValidate
      >
        {/* Dedicated Google Drive Destination & Storage Model Strip */}
        <div
          className={`upload-drive-dest ${driveSessionActive ? 'is-live' : ''}`.trim()}
        >
          <div className="upload-drive-dest-top">
            <span className="upload-drive-mark-box" aria-hidden="true">
              <GoogleDriveMark size={18} />
            </span>
            <div className="upload-drive-dest-copy">
              <div className="upload-drive-dest-status">
                <span
                  className={`upload-drive-dot ${driveSessionActive ? 'is-live' : ''}`.trim()}
                  aria-hidden="true"
                />
                <span>
                  {!isLiveFirestore
                    ? 'Local preview mode'
                    : driveSessionActive
                      ? 'Google Drive connected'
                      : 'Google Drive connects on upload'}
                </span>
              </div>
              <div className="upload-drive-dest-path" title={driveFolder}>
                <Folder size={12} aria-hidden="true" />
                <span>{driveFolder}</span>
              </div>
            </div>
            {isLiveFirestore && !driveSessionActive ? (
              <Button
                variant="secondary"
                size="sm"
                type="button"
                disabled={driveBusy}
                onClick={() => {
                  clearDriveError();
                  void connectGoogleDrive(
                    preset?.loanId ? { loanId: preset.loanId } : undefined
                  );
                }}
              >
                Connect now
              </Button>
            ) : null}
          </div>

          <div className="upload-drive-dest-foot">
            {driveBusy && driveStatusMessage ? (
              <span className="upload-drive-progress">
                <Loader2 size={12} className="upload-spin" /> {driveStatusMessage}
              </span>
            ) : (
              <span>
                <Lock size={11} aria-hidden="true" /> File uploads unencrypted to your
                private Drive folder (readable anytime in Drive); metadata is stored
                encrypted in Firestore.
              </span>
            )}
          </div>
        </div>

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
              disabled={driveBusy}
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
              disabled={driveBusy}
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
          placeholder={
            isLoanUpload
              ? 'e.g. Sanction Letter or Loan Statement — Dec 2026'
              : 'e.g. HDFC Ergo Policy Bond — FY26'
          }
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          disabled={driveBusy}
        />

        <div className="form-grid-2">
          <SelectField
            id="doc-category"
            label="Category"
            value={category}
            onChange={(e) => setCategory(e.target.value as DocumentCategory)}
            disabled={driveBusy}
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
            disabled={driveBusy}
          />
        </div>

        <div className={isLoanUpload ? undefined : 'form-grid-2'}>
          {!isLoanUpload ? (
            <SelectField
              id="doc-folder"
              label="Google Drive subfolder"
              value={driveFolder}
              onChange={(e) => setDriveFolder(e.target.value)}
              disabled={driveBusy}
            >
              {generalFolders.map((folder) => (
                <option key={folder} value={folder}>
                  {folder}
                </option>
              ))}
            </SelectField>
          ) : null}

          <SelectField
            id="doc-owner"
            label="Owner label"
            value={ownerLabelId}
            onChange={(e) => setOwnerLabelId(e.target.value)}
            disabled={driveBusy}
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
            disabled={driveBusy}
          />
          <TextField
            id="doc-exp"
            label="Expiry date (optional)"
            type="date"
            value={expiryDate}
            onChange={(e) => setExpiryDate(e.target.value)}
            disabled={driveBusy}
          />
        </div>

        {/* Non-loan uploads may optionally link to Insurance / Investments; loan docs always upload per loan account */}
        {!isLoanUpload && hasLinkableRecords ? (
          <div className="field">
            <span className="field-label">
              Link to insurance or investments ({links.length} selected)
            </span>
            <div className="multi-pick-list" style={{ maxHeight: 180 }}>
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
                        disabled={driveBusy}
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
                        disabled={driveBusy}
                      />
                      <span className="truncate">{i.name}</span>
                    </label>
                  ))}
                </>
              ) : null}
            </div>
            <span className="field-hint">
              To upload loan documents, open the specific loan account so files are stored
              in that loan’s dedicated Drive folder.
            </span>
          </div>
        ) : null}

        <TextAreaField
          id="doc-notes"
          label="Notes (optional)"
          placeholder="e.g. Signed sanction terms with 8.45% floating spread"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          disabled={driveBusy}
        />

        {activeError ? (
          <span className="field-error" role="alert">
            {activeError}
          </span>
        ) : null}
      </form>
    </Drawer>
  );
}
