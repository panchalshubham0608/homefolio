import { useState, type FormEvent } from 'react';
import { useHousehold } from '../../context/HouseholdContext';
import { LOAN_TYPE_LABELS, RATE_TYPE_LABELS } from '../../data/labels';
import type { Loan, LoanType, RateType } from '../../types/finance';
import { todayISO } from '../../utils/format';
import {
  containsSensitiveCredentialHint,
  isValidDueDay,
  isValidISODate,
  isValidInterestRate,
  parsePositiveOrZero,
} from '../../utils/validation';
import { Button } from '../../components/ui/Button';
import { Drawer } from '../../components/ui/Drawer';
import { SelectField, TextAreaField, TextField } from '../../components/ui/Field';

interface LoanFormDrawerProps {
  open: boolean;
  onClose: () => void;
  editingLoan?: Loan;
  onSaved?: (loanId: string) => void;
}

export function LoanFormDrawer({
  open,
  onClose,
  editingLoan,
  onSaved,
}: LoanFormDrawerProps) {
  const { workspace, createLoan, updateLoan } = useHousehold();
  const isEdit = Boolean(editingLoan);

  const [name, setName] = useState(editingLoan?.name ?? '');
  const [lender, setLender] = useState(editingLoan?.lender ?? '');
  const [type, setType] = useState<LoanType>(editingLoan?.type ?? 'home');
  const [accountRef, setAccountRef] = useState(editingLoan?.accountRef ?? '');
  const [ownerLabelId, setOwnerLabelId] = useState(
    editingLoan?.ownerLabelId ?? workspace.ownerLabels[0]?.id ?? ''
  );
  const [assetAssociation, setAssetAssociation] = useState(
    editingLoan?.assetAssociation ?? ''
  );
  const [principalOriginal, setPrincipalOriginal] = useState(
    editingLoan ? String(editingLoan.principalOriginal) : ''
  );
  const [outstandingPrincipal, setOutstandingPrincipal] = useState(
    editingLoan ? String(editingLoan.outstandingPrincipal) : ''
  );
  const [interestRate, setInterestRate] = useState(
    editingLoan ? String(editingLoan.interestRate) : ''
  );
  const [rateType, setRateType] = useState<RateType>(editingLoan?.rateType ?? 'floating');
  const [emi, setEmi] = useState(editingLoan ? String(editingLoan.emi) : '');
  const [dueDay, setDueDay] = useState(editingLoan ? String(editingLoan.dueDay) : '5');
  const [startDate, setStartDate] = useState(editingLoan?.startDate ?? todayISO());
  const [contractualEndDate, setContractualEndDate] = useState(
    editingLoan?.contractualEndDate ?? ''
  );
  const [remainingTenureMonths, setRemainingTenureMonths] = useState(
    editingLoan ? String(editingLoan.remainingTenureMonths) : ''
  );
  const [targetClosureDate, setTargetClosureDate] = useState(
    editingLoan?.targetClosureDate ?? ''
  );
  const [repaymentAccountNickname, setRepaymentAccountNickname] = useState(
    editingLoan?.repaymentAccountNickname ?? ''
  );
  const [lastBalanceUpdateDate, setLastBalanceUpdateDate] = useState(
    editingLoan?.lastBalanceUpdateDate ?? todayISO()
  );
  const [lastBalanceSource, setLastBalanceSource] = useState(
    editingLoan?.lastBalanceSource ?? 'Manual entry'
  );
  const [linkedPolicyIds, setLinkedPolicyIds] = useState<string[]>(
    editingLoan?.linkedPolicyIds ?? []
  );
  const [notes, setNotes] = useState(editingLoan?.notes ?? '');
  const [error, setError] = useState('');

  const togglePolicy = (id: string) => {
    setLinkedPolicyIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setError('');

    if (!name.trim() || !lender.trim()) {
      setError('Loan name and lender are required.');
      return;
    }
    const orig = parsePositiveOrZero(principalOriginal);
    const out = parsePositiveOrZero(outstandingPrincipal);
    const emiNum = parsePositiveOrZero(emi);
    const rateNum = Number(interestRate);
    const dayNum = Number(dueDay);
    const tenureNum = parsePositiveOrZero(remainingTenureMonths) ?? 0;

    if (orig === null || orig <= 0) {
      setError('Original principal must be a positive INR amount.');
      return;
    }
    if (out === null) {
      setError('Outstanding principal must be 0 or greater.');
      return;
    }
    if (emiNum === null) {
      setError('EMI amount must be 0 or greater.');
      return;
    }
    if (!isValidInterestRate(rateNum)) {
      setError('Interest rate must be between 0% and 60%.');
      return;
    }
    if (!isValidDueDay(dayNum)) {
      setError('EMI due day must be a whole day between 1 and 31.');
      return;
    }
    if (!isValidISODate(startDate) || !isValidISODate(contractualEndDate)) {
      setError('Start date and contractual end date are required.');
      return;
    }
    if (targetClosureDate && !isValidISODate(targetClosureDate)) {
      setError('Target closure date must be a valid date.');
      return;
    }

    const payload = {
      name: name.trim(),
      lender: lender.trim(),
      type,
      accountRef: accountRef.trim(),
      ownerLabelId,
      assetAssociation: assetAssociation.trim() || undefined,
      principalOriginal: orig,
      outstandingPrincipal: out,
      interestRate: rateNum,
      rateType,
      emi: emiNum,
      dueDay: dayNum,
      startDate,
      contractualEndDate,
      remainingTenureMonths: Math.round(tenureNum),
      targetClosureDate: targetClosureDate || undefined,
      repaymentAccountNickname: repaymentAccountNickname.trim() || undefined,
      linkedPolicyIds,
      lastBalanceUpdateDate: isValidISODate(lastBalanceUpdateDate)
        ? lastBalanceUpdateDate
        : todayISO(),
      lastBalanceSource: lastBalanceSource.trim() || 'Manual entry',
      notes: notes.trim() || undefined,
    };

    if (editingLoan) {
      updateLoan(editingLoan.id, payload);
      onSaved?.(editingLoan.id);
    } else {
      const created = createLoan(payload);
      onSaved?.(created.id);
    }
    onClose();
  };

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={isEdit ? 'Edit Loan' : 'Add Loan'}
      subtitle="All amounts in INR (₹) · Balances are updated manually from statements"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="loan-form">
            {isEdit ? 'Save Changes' : 'Create Loan'}
          </Button>
        </>
      }
    >
      <form id="loan-form" className="form-stack" onSubmit={handleSubmit} noValidate>
        <TextField
          id="loan-name"
          label="Loan name"
          required
          placeholder="e.g. SBI Home Loan — Primary Residence"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />

        <div className="form-grid-2">
          <TextField
            id="loan-lender"
            label="Lender / bank"
            required
            placeholder="e.g. State Bank of India"
            value={lender}
            onChange={(e) => setLender(e.target.value)}
          />
          <SelectField
            id="loan-type"
            label="Loan type"
            value={type}
            onChange={(e) => setType(e.target.value as LoanType)}
          >
            {(Object.keys(LOAN_TYPE_LABELS) as LoanType[]).map((key) => (
              <option key={key} value={key}>
                {LOAN_TYPE_LABELS[key]}
              </option>
            ))}
          </SelectField>
        </div>

        <div className="form-grid-2">
          <TextField
            id="loan-ref"
            label="Account reference (partial/masked)"
            placeholder="e.g. •••• 4821 or last 4–6 digits"
            value={accountRef}
            onChange={(e) => setAccountRef(e.target.value)}
            help="Displayed masked in lists. Never store passwords or login IDs."
          />
          <SelectField
            id="loan-owner"
            label="Borrower / owner label"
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

        <TextField
          id="loan-asset"
          label="Property / asset association (optional)"
          placeholder="e.g. Indiranagar Apartment (3BHK)"
          value={assetAssociation}
          onChange={(e) => setAssetAssociation(e.target.value)}
        />

        <div className="form-grid-2">
          <TextField
            id="loan-orig"
            label="Original principal (INR)"
            type="number"
            min={0}
            required
            placeholder="5800000"
            value={principalOriginal}
            onChange={(e) => setPrincipalOriginal(e.target.value)}
          />
          <TextField
            id="loan-out"
            label="Current outstanding principal (INR)"
            type="number"
            min={0}
            required
            placeholder="4260000"
            value={outstandingPrincipal}
            onChange={(e) => setOutstandingPrincipal(e.target.value)}
          />
        </div>

        <div className="form-grid-2">
          <TextField
            id="loan-rate"
            label="Interest rate (% p.a.)"
            type="number"
            step="0.05"
            min={0}
            max={60}
            required
            placeholder="8.55"
            value={interestRate}
            onChange={(e) => setInterestRate(e.target.value)}
          />
          <SelectField
            id="loan-rate-type"
            label="Rate type"
            value={rateType}
            onChange={(e) => setRateType(e.target.value as RateType)}
          >
            {(Object.keys(RATE_TYPE_LABELS) as RateType[]).map((key) => (
              <option key={key} value={key}>
                {RATE_TYPE_LABELS[key]}
              </option>
            ))}
          </SelectField>
        </div>

        <div className="form-grid-2">
          <TextField
            id="loan-emi"
            label="Monthly EMI (INR)"
            type="number"
            min={0}
            required
            placeholder="49800"
            value={emi}
            onChange={(e) => setEmi(e.target.value)}
          />
          <TextField
            id="loan-due-day"
            label="EMI due day of month"
            type="number"
            min={1}
            max={31}
            required
            value={dueDay}
            onChange={(e) => setDueDay(e.target.value)}
          />
        </div>

        <div className="form-grid-2">
          <TextField
            id="loan-start"
            label="Loan start date"
            type="date"
            required
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
          />
          <TextField
            id="loan-end"
            label="Contractual end date"
            type="date"
            required
            value={contractualEndDate}
            onChange={(e) => setContractualEndDate(e.target.value)}
          />
        </div>

        <div className="form-grid-2">
          <TextField
            id="loan-tenure"
            label="Remaining tenure (months)"
            type="number"
            min={0}
            placeholder="176"
            value={remainingTenureMonths}
            onChange={(e) => setRemainingTenureMonths(e.target.value)}
          />
          <TextField
            id="loan-target"
            label="Target closure goal (optional)"
            type="date"
            value={targetClosureDate}
            onChange={(e) => setTargetClosureDate(e.target.value)}
            help="Household goal — kept distinct from lender end date."
          />
        </div>

        <TextField
          id="loan-repay-acct"
          label="Repayment account nickname (optional)"
          placeholder="e.g. SBI Joint Savings •••• 1104 (ECS)"
          value={repaymentAccountNickname}
          onChange={(e) => setRepaymentAccountNickname(e.target.value)}
          warning={
            containsSensitiveCredentialHint(repaymentAccountNickname)
              ? 'Never enter passwords, PINs, OTPs, or internet banking credentials.'
              : undefined
          }
          help="Nickname only — never store netbanking credentials or passwords."
        />

        <div className="form-grid-2">
          <TextField
            id="loan-bal-date"
            label="Balance as-of date"
            type="date"
            value={lastBalanceUpdateDate}
            onChange={(e) => setLastBalanceUpdateDate(e.target.value)}
          />
          <TextField
            id="loan-bal-source"
            label="Balance source"
            placeholder="e.g. Monthly lender statement PDF"
            value={lastBalanceSource}
            onChange={(e) => setLastBalanceSource(e.target.value)}
          />
        </div>

        {workspace.policies.length > 0 ? (
          <div className="field">
            <span className="field-label">Linked loan-protection / insurance policies</span>
            <div className="multi-pick-list">
              {workspace.policies.map((pol) => (
                <label key={pol.id} className="multi-pick-item">
                  <input
                    type="checkbox"
                    checked={linkedPolicyIds.includes(pol.id)}
                    onChange={() => togglePolicy(pol.id)}
                  />
                  <span className="truncate">
                    {pol.policyName} <span className="text-muted">({pol.provider})</span>
                  </span>
                </label>
              ))}
            </div>
          </div>
        ) : null}

        <TextAreaField
          id="loan-notes"
          label="Notes (optional)"
          placeholder="Prepayment plan, branch notes, or rate reset schedule..."
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          warning={
            containsSensitiveCredentialHint(notes)
              ? 'Avoid storing passwords, PINs, CVVs, or OTPs in notes.'
              : undefined
          }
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
