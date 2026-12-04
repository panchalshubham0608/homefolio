import { useState, type FormEvent } from 'react';
import { useHousehold } from '../../context/HouseholdContext';
import { LOAN_EVENT_LABELS } from '../../data/labels';
import type { Loan, LoanEventType } from '../../types/finance';
import { formatINR, todayISO } from '../../utils/format';
import {
  isValidISODate,
  isValidInterestRate,
  parsePositiveOrZero,
} from '../../utils/validation';
import { Button } from '../../components/ui/Button';
import { SelectField, TextAreaField, TextField } from '../../components/ui/Field';
import { Modal } from '../../components/ui/Modal';
import { NoticeBanner } from '../../components/ui/NoticeBanner';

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
  const { addLoanEvent } = useHousehold();
  const [eventType, setEventType] = useState<LoanEventType>(defaultType);
  const [date, setDate] = useState(todayISO());
  const [amount, setAmount] = useState('');
  const [principalAfter, setPrincipalAfter] = useState(String(loan.outstandingPrincipal));
  const [rateAfter, setRateAfter] = useState(String(loan.interestRate));
  const [source, setSource] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setError('');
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

    addLoanEvent({
      loanId: loan.id,
      eventType,
      date,
      amount: parsedAmount,
      principalReduction:
        eventType === 'prepayment'
          ? Math.max(0, loan.outstandingPrincipal - parsedPrincipal) || parsedAmount
          : undefined,
      principalAfter: parsedPrincipal,
      interestRateAfter: parsedRate,
      source: source.trim(),
      notes: notes.trim() || undefined,
    });
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Update Loan Balance / Log Event"
      subtitle={`${loan.name} · Current: ${formatINR(loan.outstandingPrincipal)}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="loan-event-form">
            Save Entry
          </Button>
        </>
      }
    >
      <form id="loan-event-form" className="form-stack" onSubmit={handleSubmit} noValidate>
        <NoticeBanner tone="subtle">
          Previous balances are preserved in history. Recording a prepayment here logs
          your history only — it does not submit payment instructions to the lender.
        </NoticeBanner>

        <div className="form-grid-2">
          <SelectField
            id="lev-type"
            label="Entry type"
            value={eventType}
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
            placeholder="e.g. 200000"
            value={amount}
            onChange={(e) => {
              setAmount(e.target.value);
              const val = parsePositiveOrZero(e.target.value);
              if (eventType === 'prepayment' && val !== null) {
                setPrincipalAfter(String(Math.max(0, loan.outstandingPrincipal - val)));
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
          value={principalAfter}
          onChange={(e) => setPrincipalAfter(e.target.value)}
          help="Enter the exact figure shown on your lender statement."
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
            value={rateAfter}
            onChange={(e) => setRateAfter(e.target.value)}
          />
        ) : null}

        <TextField
          id="lev-source"
          label="Source / confirmation reference"
          required
          placeholder="e.g. SBI YONO statement — Dec 2026"
          value={source}
          onChange={(e) => setSource(e.target.value)}
        />

        <TextAreaField
          id="lev-notes"
          label="Notes (optional)"
          placeholder="e.g. Reduced tenure while keeping EMI unchanged"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />

        {error ? (
          <span className="field-error" role="alert">
            {error}
          </span>
        ) : null}
      </form>
    </Modal>
  );
}
