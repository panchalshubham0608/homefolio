import { useMemo, useState, type ChangeEvent, type DragEvent, type FormEvent } from 'react';
import {
  FileCheck2,
  Link2,
  Loader2,
  Paperclip,
  Sparkles,
  UploadCloud,
  X,
} from 'lucide-react';
import { useHousehold } from '../../context/HouseholdContext';
import { LOAN_EVENT_LABELS } from '../../data/labels';
import type { Loan, LoanEventType } from '../../types/finance';
import {
  formatDate,
  formatFileSize,
  formatINR,
  formatPercent,
  todayISO,
} from '../../utils/format';
import { estimateCurrentLoanBalance } from '../../utils/loanEstimate';
import {
  isValidISODate,
  isValidInterestRate,
  parsePositiveOrZero,
  validateUploadFile,
} from '../../utils/validation';
import { buildLoanDriveFolderPath } from './loanDocuments';
import { Button } from '../../components/ui/Button';
import { SelectField, TextAreaField, TextField } from '../../components/ui/Field';
import { GoogleDriveMark } from '../../components/ui/GoogleDriveMark';
import { Modal } from '../../components/ui/Modal';
import { NoticeBanner } from '../../components/ui/NoticeBanner';
import './LoanEventModal.css';

interface QueuedProofFile {
  id: string;
  file: File;
  safeName: string;
}

interface LoanEventModalProps {
  open: boolean;
  onClose: () => void;
  loan: Loan;
  defaultType?: LoanEventType;
}

export function LoanEventModal({
  open,
  onClose,
  loan,
  defaultType = 'balance_update',
}: LoanEventModalProps) {
  const {
    workspace,
    isLiveFirestore,
    driveBusy,
    driveStatusMessage,
    driveError,
    clearDriveError,
    addLoanEvent,
    uploadDocumentWithDrive,
  } = useHousehold();

  const estimate = useMemo(
    () => estimateCurrentLoanBalance(loan, workspace.loanEvents),
    [loan, workspace.loanEvents]
  );
  const basePrincipal = estimate.estimatedPrincipal;

  const existingLoanDocs = useMemo(
    () =>
      workspace.documents
        .filter((d) =>
          d.links.some((lnk) => lnk.entityType === 'loan' && lnk.entityId === loan.id)
        )
        .sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt)),
    [workspace.documents, loan.id]
  );

  const loanDriveFolderPath = useMemo(
    () => buildLoanDriveFolderPath(workspace.household.drive.rootFolderName, loan),
    [workspace.household.drive.rootFolderName, loan]
  );

  const [eventType, setEventType] = useState<LoanEventType>(defaultType);
  const [date, setDate] = useState(todayISO());
  const [amount, setAmount] = useState('');
  const [principalAfter, setPrincipalAfter] = useState(String(basePrincipal));
  const [rateAfter, setRateAfter] = useState(String(estimate.effectiveRate));
  const [source, setSource] = useState('');
  const [notes, setNotes] = useState('');
  const [queuedFiles, setQueuedFiles] = useState<QueuedProofFile[]>([]);
  const [linkedDocIds, setLinkedDocIds] = useState<string[]>([]);
  const [dragging, setDragging] = useState(false);
  const [fileError, setFileError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const addProofFiles = (files: FileList | null) => {
    setFileError('');
    if (!files || files.length === 0) return;
    const nextValid: QueuedProofFile[] = [];
    const errors: string[] = [];

    for (const file of Array.from(files)) {
      const check = validateUploadFile(file);
      if (!check.valid) {
        errors.push(`${file.name}: ${check.error}`);
        continue;
      }
      nextValid.push({
        id: `${file.name}-${file.size}-${file.lastModified}-${Math.random().toString(36).slice(2, 6)}`,
        file,
        safeName: check.safeName,
      });
    }

    if (nextValid.length > 0) {
      setQueuedFiles((prev) => [...prev, ...nextValid]);
    }
    if (errors.length > 0) {
      setFileError(errors[0]);
    }
  };

  const onFileInput = (e: ChangeEvent<HTMLInputElement>) => {
    addProofFiles(e.target.files);
    e.target.value = '';
  };

  const onDrop = (e: DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    setDragging(false);
    addProofFiles(e.dataTransfer.files);
  };

  const removeQueuedFile = (id: string) => {
    setQueuedFiles((prev) => prev.filter((item) => item.id !== id));
  };

  const toggleLinkedDoc = (docId: string) => {
    setLinkedDocIds((prev) =>
      prev.includes(docId) ? prev.filter((id) => id !== docId) : [...prev, docId]
    );
  };

  const buildProofTitle = (
    parsedAmount: number,
    parsedRate: number | undefined,
    safeName: string,
    totalFiles: number
  ): string => {
    const dateLabel = formatDate(date);
    let base: string;
    if (eventType === 'rate_revision' && parsedRate !== undefined) {
      base = `${loan.name} — Rate change to ${formatPercent(parsedRate, 2)} (${dateLabel})`;
    } else if (eventType === 'prepayment' && parsedAmount > 0) {
      base = `${loan.name} — Prepayment proof ${formatINR(parsedAmount, true)} (${dateLabel})`;
    } else if (eventType === 'emi_recorded') {
      base = `${loan.name} — EMI receipt (${dateLabel})`;
    } else {
      base = `${loan.name} — Balance proof (${dateLabel})`;
    }
    if (totalFiles > 1) {
      const cleanStem = safeName.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ');
      return `${base} · ${cleanStem}`;
    }
    return base;
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setFileError('');
    clearDriveError();

    if (!isValidISODate(date)) {
      setError('Enter a valid update date.');
      return;
    }
    const parsedPrincipal = parsePositiveOrZero(principalAfter);
    if (parsedPrincipal === null) {
      setError('Outstanding principal must be 0 or greater.');
      return;
    }
    const parsedAmount = amount.trim() ? parsePositiveOrZero(amount) : 0;
    if (parsedAmount === null) {
      setError('Payment / prepayment amount must be 0 or greater.');
      return;
    }
    if ((eventType === 'prepayment' || eventType === 'emi_recorded') && parsedAmount <= 0) {
      setError('Enter the amount paid for this entry.');
      return;
    }
    let parsedRate: number | undefined;
    if (eventType === 'rate_revision') {
      const r = Number(rateAfter);
      if (!isValidInterestRate(r)) {
        setError('Enter a valid interest rate between 0% and 60%.');
        return;
      }
      parsedRate = r;
    }
    if (!source.trim()) {
      setError('Add a brief source note (e.g. "Bank statement Dec 2026" or "Manual check").');
      return;
    }

    const finalDocIds = [...linkedDocIds];
    if (queuedFiles.length > 0) {
      setSubmitting(true);
      try {
        const uploadedIds: string[] = [];
        const remainingQueue = [...queuedFiles];
        for (const item of queuedFiles) {
          const uploaded = await uploadDocumentWithDrive({
            file: item.file,
            fileName: item.safeName,
            title: buildProofTitle(
              parsedAmount,
              parsedRate,
              item.safeName,
              queuedFiles.length
            ),
            category: 'other',
            issuer: loan.lender,
            driveFolder: loanDriveFolderPath,
            ownerLabelId: loan.ownerLabelId || workspace.ownerLabels[0]?.id || '',
            links: [{ entityType: 'loan', entityId: loan.id }],
            loanId: loan.id,
            checklistKey: 'event_proof',
            effectiveDate: date,
            notes: notes.trim() || `Proof for ${LOAN_EVENT_LABELS[eventType]} (${source.trim()})`,
          });
          if (!uploaded) {
            // Preserve already-uploaded files as linked so retry never duplicates them
            if (uploadedIds.length > 0) {
              setLinkedDocIds((prev) => Array.from(new Set([...prev, ...uploadedIds])));
              setQueuedFiles(remainingQueue);
            }
            return;
          }
          uploadedIds.push(uploaded.id);
          remainingQueue.shift();
        }
        for (const id of uploadedIds) {
          if (!finalDocIds.includes(id)) {
            finalDocIds.push(id);
          }
        }
      } finally {
        setSubmitting(false);
      }
    }

    addLoanEvent({
      loanId: loan.id,
      eventType,
      date,
      amount: parsedAmount,
      principalReduction:
        eventType === 'prepayment'
          ? Math.max(0, basePrincipal - parsedPrincipal) || parsedAmount
          : undefined,
      principalAfter: parsedPrincipal,
      interestRateAfter: parsedRate,
      source: source.trim(),
      notes: notes.trim() || undefined,
      documentIds: finalDocIds.length > 0 ? finalDocIds : undefined,
    });
    onClose();
  };

  const isBusy = submitting || driveBusy;
  const activeError = error || driveError;

  const modalTitle =
    eventType === 'prepayment'
      ? 'Record Prepayment'
      : eventType === 'rate_revision'
        ? 'Log Interest Rate Change'
        : eventType === 'emi_recorded'
          ? 'Record EMI Payment'
          : 'Update Loan Balance';

  const modalSubtitle = estimate.isEstimated
    ? `${loan.name} · Est. ${formatINR(estimate.estimatedPrincipal)} (Verified ${formatINR(estimate.anchorPrincipal, true)} on ${formatDate(estimate.anchorDate)})`
    : `${loan.name} · Current: ${formatINR(loan.outstandingPrincipal)}`;

  const availableToLink = existingLoanDocs.filter((d) => !linkedDocIds.includes(d.id));
  const selectedExistingDocs = existingLoanDocs.filter((d) => linkedDocIds.includes(d.id));

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={modalTitle}
      subtitle={modalSubtitle}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={isBusy}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="loan-event-form" disabled={isBusy}>
            {isBusy ? (
              <>
                <Loader2 size={14} className="lev-spin" />
                {driveStatusMessage || 'Uploading proof…'}
              </>
            ) : queuedFiles.length > 0 ? (
              `Save & Upload Proof (${queuedFiles.length})`
            ) : (
              'Save Entry'
            )}
          </Button>
        </>
      }
    >
      <form
        id="loan-event-form"
        className="form-stack"
        onSubmit={(e) => void handleSubmit(e)}
        noValidate
      >
        <NoticeBanner tone="subtle">
          Previous balances are preserved in history. Recording a prepayment here logs
          your history only — it does not submit payment instructions to the lender.
        </NoticeBanner>

        <div className="form-grid-2">
          <SelectField
            id="lev-type"
            label="Entry type"
            value={eventType}
            disabled={isBusy}
            onChange={(e) => setEventType(e.target.value as LoanEventType)}
          >
            {(Object.keys(LOAN_EVENT_LABELS) as LoanEventType[]).map((key) => (
              <option key={key} value={key}>
                {LOAN_EVENT_LABELS[key]}
              </option>
            ))}
          </SelectField>

          <TextField
            id="lev-date"
            label="Date"
            type="date"
            required
            disabled={isBusy}
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </div>

        {eventType === 'prepayment' || eventType === 'emi_recorded' ? (
          <TextField
            id="lev-amount"
            label={eventType === 'prepayment' ? 'Prepayment amount (INR)' : 'EMI amount paid (INR)'}
            type="number"
            min={0}
            required
            disabled={isBusy}
            placeholder="e.g. 200000"
            value={amount}
            onChange={(e) => {
              setAmount(e.target.value);
              const val = parsePositiveOrZero(e.target.value);
              if (eventType === 'prepayment' && val !== null) {
                setPrincipalAfter(String(Math.max(0, basePrincipal - val)));
              }
            }}
          />
        ) : null}

        <TextField
          id="lev-principal-after"
          label="New outstanding principal (INR)"
          type="number"
          min={0}
          required
          disabled={isBusy}
          value={principalAfter}
          onChange={(e) => setPrincipalAfter(e.target.value)}
          labelRight={
            estimate.isEstimated && Number(principalAfter) !== estimate.estimatedPrincipal ? (
              <button
                type="button"
                className="loan-inline-action"
                disabled={isBusy}
                onClick={() => setPrincipalAfter(String(estimate.estimatedPrincipal))}
              >
                <Sparkles size={12} /> Use est. {formatINR(estimate.estimatedPrincipal, true)}
              </button>
            ) : undefined
          }
          help={
            estimate.isEstimated
              ? `Pre-filled with your estimated balance after ${estimate.emisElapsed} ${estimate.emisElapsed === 1 ? 'EMI' : 'EMIs'}. Adjust to match your bank statement.`
              : 'Enter the exact figure shown on your lender statement.'
          }
        />

        {eventType === 'rate_revision' ? (
          <TextField
            id="lev-rate"
            label="New interest rate (% p.a.)"
            type="number"
            step="0.05"
            min={0}
            max={60}
            required
            disabled={isBusy}
            value={rateAfter}
            onChange={(e) => setRateAfter(e.target.value)}
          />
        ) : null}

        <TextField
          id="lev-source"
          label="Source / confirmation reference"
          required
          disabled={isBusy}
          placeholder={
            eventType === 'rate_revision'
              ? 'e.g. Bank rate revision email — Dec 2026'
              : eventType === 'prepayment'
                ? 'e.g. NEFT receipt / YONO prepayment confirmation'
                : 'e.g. SBI YONO statement — Dec 2026'
          }
          value={source}
          onChange={(e) => setSource(e.target.value)}
        />

        <TextAreaField
          id="lev-notes"
          label="Notes (optional)"
          disabled={isBusy}
          placeholder="e.g. Reduced tenure while keeping EMI unchanged"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />

        {/* Proof Documents Section */}
        <div className="lev-proof-section">
          <div className="lev-proof-head">
            <span className="lev-proof-title">
              <Paperclip size={13} aria-hidden="true" /> Proof documents (optional)
            </span>
            {isLiveFirestore ? (
              <span className="lev-proof-drive-note" title={loanDriveFolderPath}>
                <GoogleDriveMark size={12} /> Saved in loan Drive folder
              </span>
            ) : null}
          </div>

          <label
            className={`lev-proof-dropzone ${dragging ? 'dragging' : ''} ${
              isBusy ? 'is-disabled' : ''
            }`.trim()}
            onDragOver={(e) => {
              e.preventDefault();
              if (!isBusy) setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
          >
            <input
              type="file"
              multiple
              accept=".pdf,.png,.jpg,.jpeg,.webp,application/pdf,image/png,image/jpeg,image/webp"
              disabled={isBusy}
              onChange={onFileInput}
            />
            <UploadCloud size={18} className="text-positive" aria-hidden="true" />
            <div className="lev-proof-drop-copy">
              <strong>Attach email PDF, bank receipt, or statement</strong>
              <span>PDF, PNG, JPG, or WEBP · Max 10 MB per file</span>
            </div>
          </label>

          {fileError ? (
            <span className="field-error" role="alert">
              {fileError}
            </span>
          ) : null}

          {queuedFiles.length > 0 || selectedExistingDocs.length > 0 ? (
            <div className="lev-proof-list">
              {queuedFiles.map((item) => (
                <div key={item.id} className="lev-proof-item">
                  <div className="lev-proof-item-left">
                    <FileCheck2 size={15} className="text-positive" aria-hidden="true" />
                    <div className="lev-proof-item-copy">
                      <span className="truncate">{item.safeName}</span>
                      <small>
                        {formatFileSize(item.file.size)} · Uploads to Google Drive on save
                      </small>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="lev-proof-remove"
                    aria-label={`Remove ${item.safeName}`}
                    disabled={isBusy}
                    onClick={() => removeQueuedFile(item.id)}
                  >
                    <X size={14} />
                  </button>
                </div>
              ))}

              {selectedExistingDocs.map((doc) => (
                <div key={doc.id} className="lev-proof-item is-linked">
                  <div className="lev-proof-item-left">
                    <Link2 size={14} className="text-positive" aria-hidden="true" />
                    <div className="lev-proof-item-copy">
                      <span className="truncate">{doc.title}</span>
                      <small>
                        Linked existing file · {doc.fileName}
                      </small>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="lev-proof-remove"
                    aria-label={`Unlink ${doc.title}`}
                    disabled={isBusy}
                    onClick={() => toggleLinkedDoc(doc.id)}
                  >
                    <X size={14} />
                  </button>
                </div>
              ))}
            </div>
          ) : null}

          {availableToLink.length > 0 ? (
            <div className="lev-proof-existing-row">
              <label htmlFor="lev-link-existing" className="sr-only">
                Link an existing loan document
              </label>
              <select
                id="lev-link-existing"
                className="field-input lev-proof-existing-select"
                value=""
                disabled={isBusy}
                onChange={(e) => {
                  if (e.target.value) {
                    toggleLinkedDoc(e.target.value);
                  }
                }}
              >
                <option value="">+ Link an already uploaded loan document…</option>
                {availableToLink.map((doc) => (
                  <option key={doc.id} value={doc.id}>
                    {doc.title} ({doc.fileName})
                  </option>
                ))}
              </select>
            </div>
          ) : null}
        </div>

        {activeError ? (
          <span className="field-error" role="alert">
            {activeError}
          </span>
        ) : null}
      </form>
    </Modal>
  );
}
