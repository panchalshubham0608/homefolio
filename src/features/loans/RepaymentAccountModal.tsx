import { useMemo, useState, type FormEvent } from 'react';
import { Check, Trash2 } from 'lucide-react';
import { useHousehold } from '../../context/HouseholdContext';
import { REPAYMENT_DEBIT_MODE_LABELS } from '../../data/labels';
import type {
  Loan,
  LoanRepaymentAccount,
  RepaymentDebitMode,
} from '../../types/finance';
import { getInitials } from '../../utils/format';
import { maskIdentifier } from '../../utils/mask';
import { containsSensitiveCredentialHint } from '../../utils/validation';
import { Button } from '../../components/ui/Button';
import { TextField } from '../../components/ui/Field';
import { InstitutionMark } from '../../components/ui/InstitutionBadge';
import { resolveInstitutionBrand } from '../../components/ui/institutionPalette';
import { Modal } from '../../components/ui/Modal';
import {
  formatRepaymentAccountSummary,
  getMemberColor,
  resolveLoanOwners,
} from './loanVisuals';
import './RepaymentAccountModal.css';

interface RepaymentAccountModalProps {
  open: boolean;
  onClose: () => void;
  loan: Loan;
}

const QUICK_BANKS: ReadonlyArray<{ name: string; short: string }> = [
  { name: 'State Bank of India', short: 'SBI' },
  { name: 'HDFC Bank', short: 'HDFC' },
  { name: 'ICICI Bank', short: 'ICICI' },
  { name: 'Axis Bank', short: 'Axis' },
  { name: 'Kotak Mahindra Bank', short: 'Kotak' },
  { name: 'Bank of Baroda', short: 'BoB' },
  { name: 'Punjab National Bank', short: 'PNB' },
  { name: 'IDFC FIRST Bank', short: 'IDFC' },
];

const ACCOUNT_TYPES = ['Savings', 'Joint Savings', 'Salary', 'Current'] as const;

const DEBIT_MODES: ReadonlyArray<RepaymentDebitMode> = [
  'nach_autodebit',
  'ecs',
  'standing_instruction',
  'manual',
];

const IFSC_REGEX = /^[A-Z]{4}0[A-Z0-9]{6}$/;

export function RepaymentAccountModal({
  open,
  onClose,
  loan,
}: RepaymentAccountModalProps) {
  const { workspace, updateLoan } = useHousehold();
  const existing = loan.repaymentAccount;

  const activeMembers = useMemo(() => {
    const active = workspace.members.filter((m) => m.status === 'active');
    return active.length > 0 ? active : workspace.members;
  }, [workspace.members]);

  const [bankName, setBankName] = useState(existing?.bankName ?? '');
  const [accountNumber, setAccountNumber] = useState(existing?.accountNumber ?? '');
  const [ifsc, setIfsc] = useState(existing?.ifsc ?? '');
  const [accountType, setAccountType] = useState(existing?.accountType ?? 'Savings');
  const [debitMode, setDebitMode] = useState<RepaymentDebitMode>(
    existing?.debitMode ?? 'nach_autodebit'
  );
  const [holderMemberUids, setHolderMemberUids] = useState<string[]>(() => {
    if (existing && existing.holderMemberUids.length > 0) {
      return existing.holderMemberUids;
    }
    return resolveLoanOwners(loan, workspace.members).map((m) => m.uid);
  });
  const [error, setError] = useState('');

  const trimmedBank = bankName.trim();
  const trimmedAcct = accountNumber.trim();
  const normalizedIfsc = ifsc.trim().toUpperCase();

  const toggleHolder = (uid: string) => {
    setHolderMemberUids((prev) =>
      prev.includes(uid) ? prev.filter((item) => item !== uid) : [...prev, uid]
    );
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setError('');

    if (!trimmedBank) {
      setError('Enter the bank name for your repayment account.');
      return;
    }
    if (!trimmedAcct) {
      setError('Enter the bank account number.');
      return;
    }
    if (normalizedIfsc && !IFSC_REGEX.test(normalizedIfsc)) {
      setError('IFSC code must be 11 characters (e.g. HDFC0001234).');
      return;
    }
    if (activeMembers.length > 0 && holderMemberUids.length === 0) {
      setError('Select at least one household member as account holder.');
      return;
    }

    const allowedUids = new Set(workspace.members.map((m) => m.uid));
    const validHolders = holderMemberUids.filter((uid) => allowedUids.has(uid));

    const nextAccount: LoanRepaymentAccount = {
      bankName: trimmedBank,
      accountNumber: trimmedAcct,
      ifsc: normalizedIfsc || undefined,
      accountType: accountType.trim() || undefined,
      holderMemberUids: validHolders,
      debitMode,
    };

    updateLoan(loan.id, {
      repaymentAccount: nextAccount,
      repaymentAccountNickname: formatRepaymentAccountSummary(nextAccount),
    });
    onClose();
  };

  const handleRemove = () => {
    updateLoan(loan.id, {
      repaymentAccount: undefined,
      repaymentAccountNickname: undefined,
    });
    onClose();
  };

  const hasExisting = Boolean(existing || loan.repaymentAccountNickname);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={existing ? 'Edit Repayment Account' : 'Add Repayment Account'}
      subtitle={`${loan.name} · Bank account used for monthly EMI debits`}
      footer={
        <div className="repay-modal-footer">
          <div>
            {hasExisting ? (
              <Button variant="danger-soft" size="sm" onClick={handleRemove}>
                <Trash2 size={14} /> Remove
              </Button>
            ) : null}
          </div>
          <div className="flex-row" style={{ gap: 8 }}>
            <Button variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button variant="primary" type="submit" form="repayment-account-form">
              {existing ? 'Save changes' : 'Save account'}
            </Button>
          </div>
        </div>
      }
    >
      <form
        id="repayment-account-form"
        className="form-stack"
        onSubmit={handleSubmit}
        noValidate
      >
        {/* Bank / Institution */}
        <div className="field">
          <div className="field-label">
            <label htmlFor="repay-bank">
              Bank / institution
              <span className="field-required" aria-hidden="true">
                *
              </span>
            </label>
          </div>
          <div className="repay-pill-row" aria-label="Popular Indian banks">
            {QUICK_BANKS.map((bank) => {
              const selected = trimmedBank.toLowerCase() === bank.name.toLowerCase();
              const inst = resolveInstitutionBrand(bank.name);
              return (
                <button
                  key={bank.name}
                  type="button"
                  className={`repay-bank-pill ${selected ? 'is-selected' : ''}`.trim()}
                  style={
                    selected
                      ? {
                          backgroundColor: inst.softBg,
                          borderColor: inst.brandColor,
                          color: inst.brandColor,
                        }
                      : undefined
                  }
                  onClick={() => setBankName(bank.name)}
                >
                  <InstitutionMark name={bank.name} size="xs" />
                  <span>{bank.short}</span>
                </button>
              );
            })}
          </div>
          <div className="repay-bank-input-wrap">
            <span className="repay-bank-input-mark" aria-hidden="true">
              <InstitutionMark name={trimmedBank || 'Bank'} size="sm" />
            </span>
            <input
              id="repay-bank"
              className="field-input repay-bank-input"
              required
              placeholder="e.g. HDFC Bank, State Bank of India"
              value={bankName}
              onChange={(e) => setBankName(e.target.value)}
            />
          </div>
        </div>

        {/* Account Holder(s) from Household */}
        {activeMembers.length > 0 ? (
          <div className="field">
            <div className="field-label">
              <span>
                Account holder(s)
                <span className="field-required" aria-hidden="true">
                  *
                </span>
              </span>
              {holderMemberUids.length > 0 ? (
                <span className="repay-live-tag">
                  {holderMemberUids.length === 1
                    ? '1 holder'
                    : `${holderMemberUids.length} joint holders`}
                </span>
              ) : null}
            </div>
            <div className="repay-pill-row" role="group" aria-label="Account holders">
              {activeMembers.map((member) => {
                const selected = holderMemberUids.includes(member.uid);
                const color = getMemberColor(member.uid, workspace.members);
                return (
                  <button
                    key={member.uid}
                    type="button"
                    aria-pressed={selected}
                    className={`repay-member-pill ${selected ? 'is-selected' : ''}`.trim()}
                    onClick={() => toggleHolder(member.uid)}
                  >
                    <span
                      className="repay-member-avatar"
                      style={{ backgroundColor: color }}
                      aria-hidden="true"
                    >
                      {getInitials(member.displayName)}
                    </span>
                    <span>{member.displayName}</span>
                    {selected ? (
                      <Check size={13} strokeWidth={2.6} className="repay-member-check" />
                    ) : null}
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}

        {/* Account Number + IFSC */}
        <div className="form-grid-2">
          <TextField
            id="repay-acct-no"
            label="Bank account number"
            required
            placeholder="e.g. 50100238491104"
            autoComplete="off"
            spellCheck={false}
            className="mono"
            value={accountNumber}
            onChange={(e) => setAccountNumber(e.target.value)}
            labelRight={
              trimmedAcct ? (
                <span className="repay-live-tag mono">
                  {maskIdentifier(trimmedAcct)}
                </span>
              ) : undefined
            }
            warning={
              containsSensitiveCredentialHint(accountNumber)
                ? 'Never enter netbanking passwords, PINs, or OTPs.'
                : undefined
            }
            help="Stored encrypted and masked by default."
          />

          <TextField
            id="repay-ifsc"
            label="IFSC code (optional)"
            placeholder="e.g. HDFC0001234"
            autoComplete="off"
            spellCheck={false}
            maxLength={11}
            className="mono"
            value={ifsc}
            onChange={(e) => setIfsc(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
            help="11-character branch IFSC for NEFT / mandate checks."
          />
        </div>

        {/* Account Type */}
        <div className="field">
          <span className="field-label">Account type</span>
          <div className="repay-pill-row" role="radiogroup" aria-label="Account type">
            {ACCOUNT_TYPES.map((typeOption) => {
              const selected = accountType === typeOption;
              return (
                <button
                  key={typeOption}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  className={`repay-choice-pill ${selected ? 'is-selected' : ''}`.trim()}
                  onClick={() => setAccountType(typeOption)}
                >
                  {typeOption}
                </button>
              );
            })}
          </div>
        </div>

        {/* Debit Mode */}
        <div className="field">
          <span className="field-label">EMI debit mode</span>
          <div className="repay-pill-row" role="radiogroup" aria-label="EMI debit mode">
            {DEBIT_MODES.map((mode) => {
              const selected = debitMode === mode;
              return (
                <button
                  key={mode}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  className={`repay-choice-pill ${selected ? 'is-selected' : ''}`.trim()}
                  onClick={() => setDebitMode(mode)}
                >
                  {REPAYMENT_DEBIT_MODE_LABELS[mode]}
                </button>
              );
            })}
          </div>
        </div>

        {error ? (
          <span className="field-error" role="alert">
            {error}
          </span>
        ) : null}
      </form>
    </Modal>
  );
}
