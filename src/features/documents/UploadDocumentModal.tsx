import { useMemo, useState, type ChangeEvent, type DragEvent, type FormEvent } from 'react';
import {
  CalendarRange,
  FileCheck2,
  Folder,
  Loader2,
  Lock,
  RefreshCw,
  UploadCloud,
  X,
} from 'lucide-react';
import { useHousehold } from '../../context/HouseholdContext';
import { DOCUMENT_CATEGORY_LABELS, DRIVE_FOLDERS } from '../../data/labels';
import type {
  DocumentCategory,
  DocumentLink,
  HouseholdDocument,
} from '../../types/finance';
import { formatDate, formatFileSize } from '../../utils/format';
import { isValidISODate, validateUploadFile } from '../../utils/validation';
import {
  buildFinancialYearOptions,
  formatFinancialYearLabel,
  getIndianFinancialYearForDate,
  isFinancialYearTrackedCategory,
  resolveDocumentFinancialYear,
} from '../loans/loanDocuments';
import { Button } from '../../components/ui/Button';
import { Drawer } from '../../components/ui/Drawer';
import { SelectField, TextAreaField, TextField } from '../../components/ui/Field';
import { GoogleDriveMark } from '../../components/ui/GoogleDriveMark';
import './UploadDocumentModal.css';

export interface UploadDocumentPreset {
  loanId?: string;
  loanName?: string;
  loanStartDate?: string;
  policyId?: string;
  policyName?: string;
  policyStartDate?: string;
  title?: string;
  category?: DocumentCategory;
  issuer?: string;
  driveFolder?: string;
  checklistKey?: string;
  financialYear?: string;
  effectiveDate?: string;
  notes?: string;
}

interface UploadDocumentModalProps {
  open: boolean;
  onClose: () => void;
  preset?: UploadDocumentPreset;
  onUploaded?: (doc: HouseholdDocument) => void;
}

export function UploadDocumentModal({
  open,
  onClose,
  preset,
  onUploaded,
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
    replaceDocumentFileWithDrive,
  } = useHousehold();

  const isLoanUpload = Boolean(preset?.loanId);
  const isPolicyUpload = Boolean(preset?.policyId);
  const isScopedUpload = isLoanUpload || isPolicyUpload;
  const rootName = workspace.household.drive.rootFolderName.trim() || 'Homefolio Vault';
  const targetLoan = preset?.loanId
    ? workspace.loans.find((l) => l.id === preset.loanId)
    : undefined;
  const resolvedLoanName = preset?.loanName ?? targetLoan?.name;
  const targetPolicy = preset?.policyId
    ? workspace.policies.find((p) => p.id === preset.policyId)
    : undefined;
  const resolvedPolicyName = preset?.policyName ?? targetPolicy?.policyName;

  // Non-loan uploads use general household Drive folders (loans & policies upload per dedicated account folder)
  const generalFolders = DRIVE_FOLDERS.filter(
    (folder) => !folder.endsWith('/Loans')
  ).map((folder) => {
    const leaf = folder.split('/').pop() ?? folder;
    return `/${rootName}/${leaf}`;
  });

  const initialCategory: DocumentCategory =
    preset?.category ?? (isLoanUpload ? 'loan_statement' : 'policy_document');
  const initialFy = preset?.financialYear ?? getIndianFinancialYearForDate();

  const buildAutoFyTitle = (cat: DocumentCategory, fy: string) => {
    const label =
      cat === 'interest_certificate'
        ? 'Interest Certificate'
        : cat === 'premium_receipt'
          ? 'Premium Receipt'
          : 'Loan Statement';
    const subject = isPolicyUpload ? resolvedPolicyName : resolvedLoanName;
    return `${subject ? `${subject} — ` : ''}${label} (${formatFinancialYearLabel(fy)})`;
  };

  const [dragging, setDragging] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [sanitizedName, setSanitizedName] = useState('');
  const [fileError, setFileError] = useState('');

  const [title, setTitle] = useState(() =>
    isFinancialYearTrackedCategory(initialCategory) && !preset?.title
      ? buildAutoFyTitle(initialCategory, initialFy)
      : preset?.title ?? ''
  );
  const [titleManuallyEdited, setTitleManuallyEdited] = useState(false);
  const [category, setCategory] = useState<DocumentCategory>(initialCategory);
  const [financialYear, setFinancialYear] = useState<string>(initialFy);
  const [fyConflictMode, setFyConflictMode] = useState<'replace' | 'keep_both'>('replace');
  const [issuer, setIssuer] = useState(preset?.issuer ?? '');
  const [driveFolder, setDriveFolder] = useState<string>(
    preset?.driveFolder ?? generalFolders[0] ?? `/${rootName}/Identity & General`
  );
  const [ownerLabelId, setOwnerLabelId] = useState(workspace.ownerLabels[0]?.id ?? '');
  const [effectiveDate, setEffectiveDate] = useState(preset?.effectiveDate ?? '');
  const [expiryDate, setExpiryDate] = useState('');
  const [links, setLinks] = useState<DocumentLink[]>(() =>
    preset?.loanId
      ? [{ entityType: 'loan', entityId: preset.loanId }]
      : preset?.policyId
        ? [{ entityType: 'insurance', entityId: preset.policyId }]
        : []
  );
  const [notes, setNotes] = useState(preset?.notes ?? '');
  const [error, setError] = useState('');

  const isFyTrackedDoc = isFinancialYearTrackedCategory(category);

  const fyOptions = useMemo(() => {
    const base = buildFinancialYearOptions(
      targetLoan?.startDate ??
        preset?.loanStartDate ??
        targetPolicy?.startDate ??
        preset?.policyStartDate
    );
    return base.includes(financialYear) ? base : [financialYear, ...base];
  }, [
    targetLoan?.startDate,
    preset?.loanStartDate,
    targetPolicy?.startDate,
    preset?.policyStartDate,
    financialYear,
  ]);

  // Detect if this loan or policy already has a same-category document for the selected financial year
  const existingSameFyDoc = useMemo(() => {
    if (!isFyTrackedDoc || !financialYear) return null;
    if (preset?.loanId) {
      const expectedSlotKey =
        category === 'interest_certificate' ? 'interest_certificate' : 'latest_statement';
      const matches = workspace.documents
        .filter(
          (d) =>
            (d.category === category || d.checklistKey === expectedSlotKey) &&
            d.links.some((l) => l.entityType === 'loan' && l.entityId === preset.loanId) &&
            resolveDocumentFinancialYear(d) === financialYear
        )
        .sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt));
      return matches[0] ?? null;
    }
    if (preset?.policyId && category === 'premium_receipt') {
      const matches = workspace.documents
        .filter(
          (d) =>
            (d.category === 'premium_receipt' || d.checklistKey === 'premium_receipt') &&
            d.links.some(
              (l) => l.entityType === 'insurance' && l.entityId === preset.policyId
            ) &&
            resolveDocumentFinancialYear(d) === financialYear
        )
        .sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt));
      return matches[0] ?? null;
    }
    return null;
  }, [
    isFyTrackedDoc,
    category,
    preset?.loanId,
    preset?.policyId,
    financialYear,
    workspace.documents,
  ]);

  const willReplaceExistingFy = Boolean(existingSameFyDoc && fyConflictMode === 'replace');

  const handleCategoryChange = (nextCategory: DocumentCategory) => {
    setCategory(nextCategory);
    setFyConflictMode('replace');
    if (!titleManuallyEdited) {
      if (isFinancialYearTrackedCategory(nextCategory)) {
        setTitle(buildAutoFyTitle(nextCategory, financialYear));
      } else {
        setTitle('');
      }
    }
  };

  const handleFinancialYearChange = (nextFy: string) => {
    setFinancialYear(nextFy);
    setFyConflictMode('replace');
    if (isFyTrackedDoc && !titleManuallyEdited) {
      setTitle(buildAutoFyTitle(category, nextFy));
    }
  };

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
      : preset?.policyId
        ? [{ entityType: 'insurance', entityId: preset.policyId }]
        : links.filter((l) => l.entityType !== 'loan');

    const resolvedChecklistKey =
      category === 'interest_certificate'
        ? 'interest_certificate'
        : category === 'loan_statement'
          ? 'latest_statement'
          : category === 'premium_receipt'
            ? 'premium_receipt'
            : preset?.checklistKey;

    if (existingSameFyDoc && fyConflictMode === 'replace') {
      const replaced = await replaceDocumentFileWithDrive(
        existingSameFyDoc.id,
        selectedFile,
        sanitizedName,
        {
          title: title.trim(),
          category,
          issuer: issuer.trim() || 'Household upload',
          ownerLabelId,
          checklistKey: resolvedChecklistKey,
          financialYear: isFyTrackedDoc ? financialYear : undefined,
          effectiveDate: effectiveDate || undefined,
          expiryDate: expiryDate || undefined,
          notes: notes.trim() || undefined,
        }
      );
      if (replaced) {
        onUploaded?.(existingSameFyDoc);
        onClose();
      }
      return;
    }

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
      policyId: preset?.policyId,
      checklistKey: resolvedChecklistKey,
      financialYear: isFyTrackedDoc ? financialYear : undefined,
      effectiveDate: effectiveDate || undefined,
      expiryDate: expiryDate || undefined,
      notes: notes.trim() || undefined,
    });

    if (saved) {
      onUploaded?.(saved);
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
      title={
        isLoanUpload
          ? 'Upload Loan Document'
          : isPolicyUpload
            ? 'Upload Policy Document'
            : 'Upload Document'
      }
      subtitle={
        resolvedLoanName
          ? `${resolvedLoanName} · Stored in dedicated Google Drive folder`
          : resolvedPolicyName
            ? `${resolvedPolicyName} · Stored in dedicated Google Drive folder`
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
                <Loader2 size={14} className="upload-spin" />{' '}
                {willReplaceExistingFy ? 'Replacing…' : 'Uploading…'}
              </>
            ) : isLiveFirestore ? (
              <>
                <GoogleDriveMark size={14} />{' '}
                {willReplaceExistingFy
                  ? `Replace ${formatFinancialYearLabel(financialYear)}`
                  : 'Upload to Google Drive'}
              </>
            ) : willReplaceExistingFy ? (
              `Replace ${formatFinancialYearLabel(financialYear)}`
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
                    preset?.loanId
                      ? { loanId: preset.loanId }
                      : preset?.policyId
                        ? { policyId: preset.policyId }
                        : undefined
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
              ? 'e.g. Sanction Letter or Interest Certificate (FY 2026–27)'
              : isPolicyUpload
                ? 'e.g. Policy Bond PDF or Premium Receipt (FY 2026–27)'
                : 'e.g. HDFC Ergo Policy Bond — FY26'
          }
          value={title}
          onChange={(e) => {
            setTitle(e.target.value);
            setTitleManuallyEdited(true);
          }}
          disabled={driveBusy}
        />

        <div className="form-grid-2">
          <SelectField
            id="doc-category"
            label="Category"
            value={category}
            onChange={(e) => handleCategoryChange(e.target.value as DocumentCategory)}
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

        {isFyTrackedDoc ? (
          <div className="upload-fy-panel">
            <div className="upload-fy-head">
              <span className="upload-fy-eyebrow">
                <CalendarRange size={13} aria-hidden="true" /> Financial year (Apr–Mar)
              </span>
              <span className="text-muted" style={{ fontSize: '0.72rem' }}>
                {category === 'interest_certificate'
                  ? 'One certificate per FY · replace provisional with final anytime'
                  : category === 'premium_receipt'
                    ? 'One receipt per FY · handy for Section 80C / 80D tax filing'
                    : 'One statement per FY · replace with latest statement anytime'}
              </span>
            </div>

            <SelectField
              id="doc-fy"
              label="Financial year"
              value={financialYear}
              onChange={(e) => handleFinancialYearChange(e.target.value)}
              disabled={driveBusy}
            >
              {fyOptions.map((fy) => (
                <option key={fy} value={fy}>
                  {formatFinancialYearLabel(fy)}
                  {fy === getIndianFinancialYearForDate() ? ' (Current FY)' : ''}
                </option>
              ))}
            </SelectField>

            {existingSameFyDoc ? (
              <div className="upload-fy-conflict">
                <div className="upload-fy-conflict-info">
                  <RefreshCw size={13} aria-hidden="true" />
                  <span>
                    <strong>{formatFinancialYearLabel(financialYear)}</strong> already has{' '}
                    <span className="upload-fy-filename">{existingSameFyDoc.fileName}</span>{' '}
                    (uploaded {formatDate(existingSameFyDoc.uploadedAt)}).
                  </span>
                </div>
                <div
                  className="upload-fy-mode-row"
                  role="radiogroup"
                  aria-label="Action for existing financial year document"
                >
                  <button
                    type="button"
                    role="radio"
                    aria-checked={fyConflictMode === 'replace'}
                    className={`upload-fy-mode-btn ${
                      fyConflictMode === 'replace' ? 'is-selected' : ''
                    }`.trim()}
                    disabled={driveBusy}
                    onClick={() => setFyConflictMode('replace')}
                  >
                    Replace {formatFinancialYearLabel(financialYear)} copy
                  </button>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={fyConflictMode === 'keep_both'}
                    className={`upload-fy-mode-btn ${
                      fyConflictMode === 'keep_both' ? 'is-selected' : ''
                    }`.trim()}
                    disabled={driveBusy}
                    onClick={() => setFyConflictMode('keep_both')}
                  >
                    Keep both copies
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        ) : null}

        <div className={isScopedUpload ? undefined : 'form-grid-2'}>
          {!isScopedUpload ? (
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

        {/* General vault uploads may optionally link to Insurance / Investments; loan & policy pages upload straight to their dedicated folders */}
        {!isScopedUpload && hasLinkableRecords ? (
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
