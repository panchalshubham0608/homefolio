import { useMemo, useRef, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronUp,
  Edit3,
  Eye,
  Sparkles,
  Target,
} from 'lucide-react';
import { useHousehold } from '../../context/HouseholdContext';
import { LOAN_TYPE_LABELS, RATE_TYPE_LABELS } from '../../data/labels';
import type { HouseholdMember, Loan, LoanType, RateType } from '../../types/finance';
import {
  formatDate,
  formatINR,
  formatMonthYear,
  formatOrdinalDay,
  formatPercent,
  formatTenure,
  getInitials,
  parseISODate,
  todayISO,
} from '../../utils/format';
import { maskIdentifier } from '../../utils/mask';
import {
  containsSensitiveCredentialHint,
  isValidDueDay,
  isValidISODate,
  isValidInterestRate,
  parsePositiveOrZero,
} from '../../utils/validation';
import { Badge, MemberOwnersChip } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Drawer } from '../../components/ui/Drawer';
import { TextField } from '../../components/ui/Field';
import {
  InstitutionMark,
  InstitutionPill,
} from '../../components/ui/InstitutionBadge';
import { resolveInstitutionBrand } from '../../components/ui/institutionPalette';
import {
  LOAN_VISUAL_META,
  getMemberColor,
  getNextEmiSchedule,
  resolveLoanOwners,
} from './loanVisuals';
import './LoanFormDrawer.css';

interface LoanFormDrawerProps {
  open: boolean;
  onClose: () => void;
  editingLoan?: Loan;
  onSaved?: (loanId: string) => void;
}

type StepIndex = 0 | 1 | 2 | 3;

const WIZARD_STEPS: ReadonlyArray<{
  index: StepIndex;
  short: string;
  title: string;
  desc: string;
}> = [
  {
    index: 0,
    short: 'Basics',
    title: 'Loan basics & ownership',
    desc: 'Identify the loan type, lender, borrower, and optional asset.',
  },
  {
    index: 1,
    short: 'Details',
    title: 'Account number, principal & rate',
    desc: 'Enter and confirm your full loan account number, balances, and interest rate.',
  },
  {
    index: 2,
    short: 'EMI',
    title: 'EMI & repayment timeline',
    desc: 'Set monthly outflow, contractual end date, and any early payoff goal.',
  },
  {
    index: 3,
    short: 'Review',
    title: 'Review & confirm',
    desc: 'Double-check your full loan account number, principal, and EMI schedule before saving.',
  },
];

const LOAN_TYPE_KEYS: ReadonlyArray<LoanType> = [
  'home',
  'top_up',
  'vehicle',
  'education',
  'personal',
  'gold',
  'other',
];

const QUICK_LENDERS = [
  'State Bank of India',
  'HDFC Bank',
  'ICICI Bank',
  'Axis Bank',
  'Kotak Mahindra Bank',
  'LIC Housing Finance',
  'Bajaj Housing Finance',
  'Bank of Baroda',
] as const;

const LENDER_SHORT_NAMES: Record<string, string> = {
  'state bank of india': 'SBI',
  'hdfc bank': 'HDFC',
  'icici bank': 'ICICI',
  'axis bank': 'Axis',
  'kotak mahindra bank': 'Kotak',
  'lic housing finance': 'LIC HFL',
  'bajaj housing finance': 'Bajaj',
  'bank of baroda': 'BoB',
};

const RATE_TICKS = [7, 8.5, 10, 12, 15] as const;
const DUE_DAY_PRESETS = [1, 5, 7, 10, 15, 20] as const;

const RATE_TYPE_HINTS: Record<RateType, string> = {
  floating: 'Floating loans can track RBI/bank rate revisions in the event log.',
  fixed: 'Fixed rate stays unchanged through the contractual tenure.',
  hybrid: 'Fixed for an introductory window, then converts to floating.',
};

function monthsBetweenISO(fromIso: string, toIso: string): number | null {
  const from = parseISODate(fromIso);
  const to = parseISODate(toIso);
  if (!from || !to) return null;
  return (to.getFullYear() - from.getFullYear()) * 12 + (to.getMonth() - from.getMonth());
}

function computeRemainingTenureMonths(
  loanStartDate: string,
  loanEndDate: string
): number | null {
  if (!isValidISODate(loanStartDate) || !isValidISODate(loanEndDate)) {
    return null;
  }
  const today = todayISO();
  const effectiveStart = loanStartDate > today ? loanStartDate : today;
  const computed = monthsBetweenISO(effectiveStart, loanEndDate);
  if (computed === null) return null;
  return Math.max(0, computed);
}

function estimateReducingBalanceEMI(
  principal: number,
  annualRatePercent: number,
  months: number
): number {
  if (!Number.isFinite(principal) || principal <= 0 || !Number.isFinite(months) || months <= 0) {
    return 0;
  }
  const monthlyRate = annualRatePercent / 12 / 100;
  if (monthlyRate <= 0) {
    return Math.round(principal / months);
  }
  const factor = Math.pow(1 + monthlyRate, months);
  return Math.round((principal * monthlyRate * factor) / (factor - 1));
}

function buildSuggestedLoanName(
  lender: string,
  type: LoanType,
  assetAssociation: string
): string {
  const trimmedLender = lender.trim();
  const shortLender =
    LENDER_SHORT_NAMES[trimmedLender.toLowerCase()] ??
    (trimmedLender ? trimmedLender.split(/\s+/)[0] : '');
  const baseLabel = LOAN_TYPE_LABELS[type];
  const prefix = shortLender ? `${shortLender} ${baseLabel}` : baseLabel;
  const asset = assetAssociation.trim();
  return asset ? `${prefix} — ${asset}` : prefix;
}

export function LoanFormDrawer({
  open,
  onClose,
  editingLoan,
  onSaved,
}: LoanFormDrawerProps) {
  const { workspace, currentMember, createLoan, updateLoan } = useHousehold();
  const isEdit = Boolean(editingLoan);
  const scrollPaneRef = useRef<HTMLDivElement | null>(null);

  const activeMembers = useMemo(() => {
    const active = workspace.members.filter((m) => m.status === 'active');
    return active.length > 0 ? active : workspace.members;
  }, [workspace.members]);

  const [step, setStep] = useState<StepIndex>(0);
  const [highestVisited, setHighestVisited] = useState<StepIndex>(isEdit ? 3 : 0);
  const [mobilePreviewOpen, setMobilePreviewOpen] = useState(false);

  // TEMP: Pre-filled defaults for reviewing the loan creation journey (revert before shipping)
  // Step 1 — Basics
  const [type, setType] = useState<LoanType>(editingLoan?.type ?? 'home');
  const [lender, setLender] = useState(editingLoan?.lender ?? 'State Bank of India');
  const [name, setName] = useState(
    editingLoan?.name ?? 'SBI Home Loan — Indiranagar 3BHK'
  );
  const [ownerMemberUids, setOwnerMemberUids] = useState<string[]>(() => {
    if (editingLoan) {
      return resolveLoanOwners(editingLoan, workspace.members).map((m) => m.uid);
    }
    const defaultUid =
      activeMembers.find((m) => m.uid === currentMember.uid)?.uid ??
      activeMembers[0]?.uid;
    return defaultUid ? [defaultUid] : [];
  });
  const [assetAssociation, setAssetAssociation] = useState(
    editingLoan?.assetAssociation ?? 'Indiranagar Apartment (3BHK)'
  );

  // Step 2 — Account Number, Principal & Rate
  const [accountRef, setAccountRef] = useState(
    editingLoan?.accountRef ?? 'SBIN003849204821'
  );
  const [accountRefConfirm, setAccountRefConfirm] = useState(
    editingLoan?.accountRef ?? 'SBIN003849204821'
  );
  const [principalOriginal, setPrincipalOriginal] = useState(
    editingLoan ? String(editingLoan.principalOriginal) : '5800000'
  );
  const [outstandingPrincipal, setOutstandingPrincipal] = useState(
    editingLoan ? String(editingLoan.outstandingPrincipal) : '4260000'
  );
  const [interestRate, setInterestRate] = useState(
    editingLoan ? String(editingLoan.interestRate) : '8.55'
  );
  const [rateType, setRateType] = useState<RateType>(editingLoan?.rateType ?? 'floating');

  // Step 3 — EMI & Timeline
  const [emi, setEmi] = useState(editingLoan ? String(editingLoan.emi) : '49800');
  const [emiEstimateHint, setEmiEstimateHint] = useState('');
  const [dueDay, setDueDay] = useState(editingLoan ? String(editingLoan.dueDay) : '5');
  const [customDueDayOpen, setCustomDueDayOpen] = useState(() => {
    if (!editingLoan) return false;
    return !(DUE_DAY_PRESETS as readonly number[]).includes(editingLoan.dueDay);
  });
  const [startDate, setStartDate] = useState(editingLoan?.startDate ?? '2022-04-05');
  const [contractualEndDate, setContractualEndDate] = useState(
    editingLoan?.contractualEndDate ?? '2042-04-05'
  );
  const [remainingTenureMonths, setRemainingTenureMonths] = useState(() => {
    if (editingLoan) return String(editingLoan.remainingTenureMonths);
    const computed = computeRemainingTenureMonths('2022-04-05', '2042-04-05');
    return computed !== null ? String(computed) : '';
  });
  const [tenureManuallyEdited, setTenureManuallyEdited] = useState(isEdit);
  const [tenureAutoFilled, setTenureAutoFilled] = useState(!isEdit);
  const [targetClosureDate, setTargetClosureDate] = useState(
    editingLoan?.targetClosureDate ?? '2037-04-05'
  );
  const [error, setError] = useState('');

  // Derived numeric values for live UI & preview
  const origNum = parsePositiveOrZero(principalOriginal);
  const outNum = parsePositiveOrZero(outstandingPrincipal);
  const emiNum = parsePositiveOrZero(emi);
  const rateNum = interestRate.trim() === '' ? NaN : Number(interestRate);
  const dayNum = dueDay.trim() === '' ? NaN : Number(dueDay);
  const tenureNum = parsePositiveOrZero(remainingTenureMonths);

  const paidAmount =
    origNum !== null && outNum !== null ? Math.max(0, origNum - outNum) : 0;
  const paidPct =
    origNum !== null && origNum > 0 && outNum !== null
      ? Math.max(0, Math.min(100, ((origNum - outNum) / origNum) * 100))
      : 0;
  const exceedsOriginal =
    origNum !== null && outNum !== null && origNum > 0 && outNum > origNum;

  const earlyClosureMonths = useMemo(() => {
    if (!targetClosureDate || !contractualEndDate) return null;
    return monthsBetweenISO(targetClosureDate, contractualEndDate);
  }, [targetClosureDate, contractualEndDate]);

  const selectedOwners = useMemo(() => {
    const byUid = new Map(workspace.members.map((m) => [m.uid, m]));
    return ownerMemberUids
      .map((uid) => byUid.get(uid))
      .filter((m): m is HouseholdMember => Boolean(m));
  }, [ownerMemberUids, workspace.members]);
  const compactIndianNumbers = workspace.household.settings.compactIndianNumbers;

  const illustrativeRemainingOutflow = useMemo(() => {
    if (emiNum === null || emiNum <= 0 || tenureNum === null || tenureNum <= 0) {
      return null;
    }
    const totalOutflow = Math.round(emiNum * Math.round(tenureNum));
    const estInterest =
      outNum !== null ? Math.max(0, totalOutflow - outNum) : null;
    return { totalOutflow, estInterest };
  }, [emiNum, tenureNum, outNum]);

  const validateStep = (targetStep: StepIndex): string => {
    if (targetStep === 0) {
      if (!lender.trim() || !name.trim()) {
        return 'Lender and loan name are required to continue.';
      }
      if (activeMembers.length > 0 && ownerMemberUids.length === 0) {
        return 'Select at least one household member as loan owner.';
      }
      return '';
    }
    if (targetStep === 1) {
      const trimmedRef = accountRef.trim();
      const trimmedConfirm = accountRefConfirm.trim();
      if (!trimmedRef) {
        return 'Loan account number is required.';
      }
      if (!trimmedConfirm) {
        return 'Please re-enter the loan account number to confirm.';
      }
      if (trimmedRef !== trimmedConfirm) {
        return 'Loan account numbers do not match. Please re-confirm the account number.';
      }
      if (origNum === null || origNum <= 0) {
        return 'Original principal must be a positive INR amount.';
      }
      if (outNum === null) {
        return 'Current outstanding principal must be ₹0 or greater.';
      }
      if (!isValidInterestRate(rateNum)) {
        return 'Interest rate must be between 0% and 60%.';
      }
      return '';
    }
    if (targetStep === 2) {
      if (emiNum === null) {
        return 'Monthly EMI amount must be ₹0 or greater.';
      }
      if (!isValidDueDay(dayNum)) {
        return 'EMI due day must be a whole day between 1 and 31.';
      }
      if (!isValidISODate(startDate) || !isValidISODate(contractualEndDate)) {
        return 'Start date and contractual end date are required.';
      }
      if (targetClosureDate && !isValidISODate(targetClosureDate)) {
        return 'Target closure date must be a valid date.';
      }
      return '';
    }
    return '';
  };

  const step0Ready = validateStep(0) === '';
  const step1Ready = validateStep(1) === '';
  const step2Ready = validateStep(2) === '';
  const stepReadyFlags: Record<StepIndex, boolean> = {
    0: step0Ready,
    1: step1Ready,
    2: step2Ready,
    3: step0Ready && step1Ready && step2Ready,
  };

  const scrollFormTop = () => {
    scrollPaneRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    scrollPaneRef.current
      ?.closest('.drawer-body')
      ?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const goToStep = (nextStep: StepIndex) => {
    if (nextStep === step) return;
    if (!isEdit && nextStep > step) {
      for (let i = step; i < nextStep; i += 1) {
        const msg = validateStep(i as StepIndex);
        if (msg) {
          setError(msg);
          return;
        }
      }
    }
    setError('');
    setStep(nextStep);
    if (nextStep > highestVisited) {
      setHighestVisited(nextStep);
    }
    scrollFormTop();
  };

  const handleNext = () => {
    const msg = validateStep(step);
    if (msg) {
      setError(msg);
      return;
    }
    setError('');
    const next = Math.min(3, step + 1) as StepIndex;
    setStep(next);
    if (next > highestVisited) {
      setHighestVisited(next);
    }
    scrollFormTop();
  };

  const handleBack = () => {
    if (step === 0) return;
    setError('');
    setStep((step - 1) as StepIndex);
    scrollFormTop();
  };

  const saveLoan = () => {
    for (const s of [0, 1, 2, 3] as StepIndex[]) {
      const msg = validateStep(s);
      if (msg) {
        setStep(s);
        setError(msg);
        scrollFormTop();
        return;
      }
    }

    const finalOrig = origNum ?? 0;
    const finalOut = outNum ?? 0;
    const finalEmi = emiNum ?? 0;
    const finalTenure = Math.round(tenureNum ?? 0);

    const allowedUids = new Set(workspace.members.map((m) => m.uid));
    const validOwnerUids = ownerMemberUids.filter((uid) => allowedUids.has(uid));
    const firstOwnerMember = workspace.members.find((m) => m.uid === validOwnerUids[0]);
    const legacyOwnerLabelId =
      firstOwnerMember?.ownerLabelId ??
      editingLoan?.ownerLabelId ??
      workspace.ownerLabels[0]?.id ??
      '';

    const payload = {
      name: name.trim(),
      lender: lender.trim(),
      type,
      accountRef: accountRef.trim(),
      ownerLabelId: legacyOwnerLabelId,
      ownerMemberUids: validOwnerUids,
      assetAssociation: assetAssociation.trim() || undefined,
      principalOriginal: finalOrig,
      outstandingPrincipal: finalOut,
      interestRate: rateNum,
      rateType,
      emi: finalEmi,
      dueDay: dayNum,
      startDate,
      contractualEndDate,
      remainingTenureMonths: finalTenure,
      targetClosureDate: targetClosureDate || undefined,
      repaymentAccountNickname: editingLoan?.repaymentAccountNickname,
      repaymentAccount: editingLoan?.repaymentAccount,
      driveFolderId: editingLoan?.driveFolderId,
      driveFolderName: editingLoan?.driveFolderName,
      linkedPolicyIds: editingLoan?.linkedPolicyIds ?? [],
      lastBalanceUpdateDate: editingLoan?.lastBalanceUpdateDate ?? todayISO(),
      lastBalanceSource: editingLoan?.lastBalanceSource ?? 'Manual entry',
      notes: editingLoan?.notes,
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

  const handleFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (step < 3) {
      handleNext();
      return;
    }
    saveLoan();
  };

  const syncTenureFromDates = (nextStart: string, nextEnd: string) => {
    if (tenureManuallyEdited) return;
    const computed = computeRemainingTenureMonths(nextStart, nextEnd);
    if (computed !== null) {
      setRemainingTenureMonths(String(computed));
      setTenureAutoFilled(true);
    } else if (tenureAutoFilled) {
      setRemainingTenureMonths('');
      setTenureAutoFilled(false);
    }
  };

  const handleStartDateChange = (nextStartDate: string) => {
    setStartDate(nextStartDate);
    syncTenureFromDates(nextStartDate, contractualEndDate);
  };

  const handleContractualEndChange = (nextEndDate: string) => {
    setContractualEndDate(nextEndDate);
    syncTenureFromDates(startDate, nextEndDate);
  };

  const handleEstimateEmi = () => {
    const basePrincipal =
      outNum !== null && outNum > 0
        ? outNum
        : origNum !== null && origNum > 0
          ? origNum
          : 0;
    if (basePrincipal <= 0 || !isValidInterestRate(rateNum)) {
      setError('Enter principal and interest rate in Step 2 to estimate EMI.');
      return;
    }
    const dateDerived = computeRemainingTenureMonths(startDate, contractualEndDate);
    const derivedMonths =
      tenureNum !== null && tenureNum > 0
        ? Math.round(tenureNum)
        : dateDerived !== null && dateDerived > 0
          ? dateDerived
          : 120;

    const est = estimateReducingBalanceEMI(basePrincipal, rateNum, derivedMonths);
    if (est > 0) {
      setError('');
      setEmi(String(est));
      setEmiEstimateHint(
        `Estimated from ${formatINR(basePrincipal, true)} @ ${rateNum}% over ${formatTenure(derivedMonths)} — adjust to match your bank statement.`
      );
    }
  };

  const toggleMemberOwner = (uid: string) => {
    setOwnerMemberUids((prev) =>
      prev.includes(uid) ? prev.filter((item) => item !== uid) : [...prev, uid]
    );
  };

  const sliderRateValue = Number.isFinite(rateNum)
    ? Math.min(18, Math.max(5, rateNum))
    : 5;

  const trimmedAccountRef = accountRef.trim();
  const trimmedAccountConfirm = accountRefConfirm.trim();
  const accountRefMatched =
    trimmedAccountRef.length > 0 && trimmedAccountRef === trimmedAccountConfirm;
  const accountRefMismatch =
    (trimmedAccountConfirm.length > 0 && trimmedAccountRef !== trimmedAccountConfirm) ||
    (trimmedAccountRef.length > 0 && trimmedAccountConfirm.length === 0 && isEdit);

  const progressPct = ((step + 1) / WIZARD_STEPS.length) * 100;
  const activeStepMeta = WIZARD_STEPS[step];
  const selectedVisual = LOAN_VISUAL_META[type];
  const SelectedTypeIcon = selectedVisual.Icon;
  const previewEmiSchedule =
    isValidDueDay(dayNum) && emiNum !== null && emiNum > 0
      ? getNextEmiSchedule(dayNum)
      : null;

  const headerStepper = (
    <div className="loan-wizard-stepper">
      <div className="loan-wizard-progress-row">
        <div className="loan-wizard-progress-track" aria-hidden="true">
          <div
            className="loan-wizard-progress-fill"
            style={{ width: `${progressPct}%` }}
          />
        </div>
        <span className="loan-wizard-step-pill tabular-nums">
          Step {step + 1} of {WIZARD_STEPS.length}
        </span>
      </div>
      <div className="loan-wizard-tabs" role="tablist" aria-label="Loan setup steps">
        {WIZARD_STEPS.map((s) => {
          const isCurrent = s.index === step;
          const isComplete =
            s.index < step ||
            (s.index <= highestVisited && !isCurrent && stepReadyFlags[s.index]);
          const canJump = isEdit || s.index <= highestVisited;

          return (
            <button
              key={s.index}
              type="button"
              role="tab"
              aria-selected={isCurrent}
              disabled={!canJump}
              className={`loan-step-tab ${isCurrent ? 'is-current' : ''} ${
                isComplete ? 'is-complete' : ''
              }`.trim()}
              onClick={() => goToStep(s.index)}
            >
              <span className="loan-step-dot" aria-hidden="true">
                {isComplete ? <Check size={12} strokeWidth={2.6} /> : s.index + 1}
              </span>
              <span className="loan-step-label">{s.short}</span>
            </button>
          );
        })}
      </div>
    </div>
  );

  const previewCard = (
    <div className="loan-preview-card">
      <div className="loan-preview-top">
        <div className="loan-preview-identity-row">
          <span
            className="loan-preview-medallion"
            style={{
              backgroundColor: selectedVisual.softBg,
              color: selectedVisual.accent,
              borderColor: selectedVisual.border,
            }}
            aria-hidden="true"
          >
            <SelectedTypeIcon size={18} />
          </span>
          <div className="loan-preview-identity">
            <h3 className="loan-preview-name">
              {name.trim() || buildSuggestedLoanName(lender, type, assetAssociation)}
            </h3>
            <div className="loan-preview-sub">
              {lender.trim() ? (
                <InstitutionPill name={lender.trim()} size="xs" />
              ) : (
                <span>Lender not set</span>
              )}
              {accountRef.trim() ? (
                <span className="mono">{maskIdentifier(accountRef)}</span>
              ) : null}
              {assetAssociation.trim() ? <span>· {assetAssociation.trim()}</span> : null}
            </div>
          </div>
        </div>

        <div className="loan-preview-amount">
          <div className="loan-preview-balance tabular-nums">
            {outNum !== null ? formatINR(outNum, compactIndianNumbers) : '₹0'}
          </div>
          <div className="loan-preview-orig tabular-nums">
            {origNum !== null && origNum > 0
              ? `of ${formatINR(origNum, true)} · ${formatPercent(paidPct, 0)} repaid`
              : 'Sanctioned principal pending'}
          </div>
        </div>
      </div>

      <div className="flex-row flex-wrap" style={{ gap: 6 }}>
        <Badge tone="neutral">{LOAN_TYPE_LABELS[type]}</Badge>
        <MemberOwnersChip owners={selectedOwners} allMembers={workspace.members} />
        {previewEmiSchedule ? (
          <span className="loan-preview-emi-chip">
            EMI {formatOrdinalDay(dayNum)} · {previewEmiSchedule.countdownLabel}
          </span>
        ) : null}
        {targetClosureDate && isValidISODate(targetClosureDate) ? (
          <Badge tone="goal">
            <Target size={11} /> Goal: {formatMonthYear(targetClosureDate)}
          </Badge>
        ) : null}
      </div>

      <div className="loan-preview-progress-wrap">
        <div className="progress-track" aria-hidden="true">
          <div
            className="progress-fill"
            style={{ width: `${paidPct}%`, backgroundColor: selectedVisual.accent }}
          />
        </div>
      </div>

      <div className="loan-preview-metrics">
        <div>
          <div className="loan-preview-metric-label">Monthly EMI</div>
          <div className="loan-preview-metric-val">
            {emiNum !== null ? formatINR(emiNum) : '—'}
          </div>
        </div>
        <div>
          <div className="loan-preview-metric-label">Interest rate</div>
          <div className="loan-preview-metric-val">
            {isValidInterestRate(rateNum)
              ? `${rateNum}% (${RATE_TYPE_LABELS[rateType]})`
              : '—'}
          </div>
        </div>
        <div>
          <div className="loan-preview-metric-label">Contractual end</div>
          <div className="loan-preview-metric-val">
            {isValidISODate(contractualEndDate)
              ? formatMonthYear(contractualEndDate)
              : 'Not set'}
          </div>
        </div>
        <div>
          <div className="loan-preview-metric-label">Remaining tenure</div>
          <div className="loan-preview-metric-val">
            {tenureNum !== null && tenureNum > 0
              ? formatTenure(Math.round(tenureNum))
              : '—'}
          </div>
        </div>
      </div>

      <div className="loan-preview-footer">
        <span>
          {isValidISODate(startDate) ? `Started ${formatMonthYear(startDate)}` : 'Start date pending'}
        </span>
        <span>
          {isValidDueDay(dayNum) ? `EMI due ${formatOrdinalDay(dayNum)}` : 'EMI day pending'}
        </span>
      </div>
    </div>
  );

  const footerContent = (
    <div className="loan-wizard-footer-bar">
      <div className="loan-wizard-footer-left">
        {step === 0 ? (
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
        ) : (
          <Button variant="secondary" onClick={handleBack}>
            <ArrowLeft size={15} /> Back
          </Button>
        )}
      </div>

      <div className="loan-wizard-footer-right">
        {isEdit && step < 3 ? (
          <Button variant="soft" onClick={saveLoan}>
            <Check size={15} />
            <span>
              Save<span className="loan-btn-step-suffix"> Changes</span>
            </span>
          </Button>
        ) : null}

        {step < 3 ? (
          <Button variant="primary" type="submit" form="loan-wizard-form">
            <span>
              Continue
              <span className="loan-btn-step-suffix">
                {' '}
                to {WIZARD_STEPS[step + 1].short}
              </span>
            </span>
            <ArrowRight size={15} />
          </Button>
        ) : (
          <Button variant="primary" type="submit" form="loan-wizard-form">
            <Check size={15} /> {isEdit ? 'Save Changes' : 'Create Loan'}
          </Button>
        )}
      </div>
    </div>
  );

  return (
    <Drawer
      open={open}
      onClose={onClose}
      size="wide"
      headerTone="hero"
      bodyFlush
      title={isEdit ? 'Edit Loan' : 'Add a New Loan'}
      subtitle={
        isEdit
          ? 'Jump to any step to update details · All amounts in INR (₹)'
          : 'Guided 4-step setup · Balances stay grounded in your bank statements'
      }
      headerExtra={headerStepper}
      footer={footerContent}
    >
      <div className="loan-wizard-split">
        {/* Left: Step Form */}
        <div className="loan-wizard-form-pane" ref={scrollPaneRef}>
          {/* Compact mobile preview toggle (hidden on desktop where right column is always visible) */}
          {step < 3 ? (
            <div className="loan-mobile-preview-bar">
              <button
                type="button"
                className="loan-mobile-preview-toggle"
                onClick={() => setMobilePreviewOpen((prev) => !prev)}
                aria-expanded={mobilePreviewOpen}
              >
                <span className="flex-row" style={{ gap: 6 }}>
                  <Eye size={14} />
                  <span>
                    Live preview:{' '}
                    <strong>
                      {outNum !== null ? formatINR(outNum, true) : 'Draft loan'}
                    </strong>
                  </span>
                </span>
                {mobilePreviewOpen ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
              </button>
              {mobilePreviewOpen ? (
                <div className="loan-mobile-preview-body">{previewCard}</div>
              ) : null}
            </div>
          ) : null}

          <div className="loan-step-heading">
            <h3 className="loan-step-heading-title">{activeStepMeta.title}</h3>
            <p className="loan-step-heading-desc">{activeStepMeta.desc}</p>
          </div>

          <form
            id="loan-wizard-form"
            className="loan-wizard-form"
            onSubmit={handleFormSubmit}
            noValidate
          >
            {/* STEP 1: BASICS */}
            {step === 0 ? (
              <div className="loan-step-content" key="step-0">
                <div className="field">
                  <span className="field-label">Loan type</span>
                  <div
                    className="loan-type-grid"
                    role="radiogroup"
                    aria-label="Loan type"
                  >
                    {LOAN_TYPE_KEYS.map((key) => {
                      const meta = LOAN_VISUAL_META[key];
                      const Icon = meta.Icon;
                      const selected = type === key;
                      return (
                        <button
                          key={key}
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          className={`loan-choice-card ${selected ? 'is-selected' : ''}`.trim()}
                          style={
                            selected
                              ? {
                                  borderColor: meta.accent,
                                  backgroundColor: meta.softBg,
                                  color: meta.accent,
                                }
                              : undefined
                          }
                          onClick={() => setType(key)}
                        >
                          <span
                            className="loan-choice-icon"
                            style={
                              selected
                                ? { backgroundColor: meta.accent, color: '#ffffff' }
                                : { backgroundColor: meta.softBg, color: meta.accent }
                            }
                            aria-hidden="true"
                          >
                            <Icon size={16} />
                          </span>
                          <span className="loan-choice-label">{meta.short}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="field">
                  <div className="field-label">
                    <label htmlFor="loan-lender">
                      Lender / bank
                      <span className="field-required" aria-hidden="true">
                        *
                      </span>
                    </label>
                  </div>
                  <div className="loan-pill-row" aria-label="Popular Indian lenders">
                    {QUICK_LENDERS.map((bank) => {
                      const isSelected =
                        lender.trim().toLowerCase() === bank.toLowerCase();
                      const inst = resolveInstitutionBrand(bank);
                      return (
                        <button
                          key={bank}
                          type="button"
                          className={`loan-bank-pill ${isSelected ? 'is-selected' : ''}`.trim()}
                          style={
                            isSelected
                              ? {
                                  backgroundColor: inst.softBg,
                                  borderColor: inst.brandColor,
                                  color: inst.brandColor,
                                }
                              : undefined
                          }
                          onClick={() => setLender(bank)}
                        >
                          <InstitutionMark name={bank} size="xs" />
                          <span>{LENDER_SHORT_NAMES[bank.toLowerCase()] ?? bank}</span>
                        </button>
                      );
                    })}
                  </div>
                  <div className="loan-lender-input-wrap">
                    <span className="loan-lender-input-mark">
                      <InstitutionMark name={lender.trim() || 'Bank'} size="sm" />
                    </span>
                    <input
                      id="loan-lender"
                      className="field-input loan-lender-input"
                      required
                      placeholder="e.g. State Bank of India, HDFC Bank, Bajaj Housing"
                      value={lender}
                      onChange={(e) => setLender(e.target.value)}
                    />
                  </div>
                </div>

                <TextField
                  id="loan-name"
                  label="Loan display name"
                  required
                  placeholder="e.g. SBI Home Loan — Primary Residence"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  labelRight={
                    <button
                      type="button"
                      className="loan-inline-action"
                      onClick={() =>
                        setName(buildSuggestedLoanName(lender, type, assetAssociation))
                      }
                    >
                      <Sparkles size={12} /> Auto-suggest
                    </button>
                  }
                />

                {activeMembers.length > 0 ? (
                  <div className="field">
                    <div className="field-label">
                      <span>
                        Loan ownership (household members)
                        <span className="field-required" aria-hidden="true">
                          *
                        </span>
                      </span>
                      {ownerMemberUids.length > 0 ? (
                        <span className="loan-live-readout">
                          {ownerMemberUids.length === 1
                            ? '1 member'
                            : `${ownerMemberUids.length} co-borrowers`}
                        </span>
                      ) : null}
                    </div>
                    <div
                      className="loan-owner-row"
                      role="group"
                      aria-label="Select household members who own this loan"
                    >
                      {activeMembers.map((member) => {
                        const selected = ownerMemberUids.includes(member.uid);
                        const avatarColor = getMemberColor(member.uid, workspace.members);
                        return (
                          <button
                            key={member.uid}
                            type="button"
                            aria-pressed={selected}
                            className={`loan-owner-pill ${selected ? 'is-selected' : ''}`.trim()}
                            onClick={() => toggleMemberOwner(member.uid)}
                            title={`${member.displayName} (${member.relationship})`}
                          >
                            <span
                              className="loan-member-avatar"
                              style={{ backgroundColor: avatarColor }}
                              aria-hidden="true"
                            >
                              {getInitials(member.displayName)}
                            </span>
                            <span>{member.displayName}</span>
                            {member.relationship ? (
                              <span className="loan-owner-rel">({member.relationship})</span>
                            ) : null}
                            {selected ? (
                              <Check size={13} strokeWidth={2.6} className="loan-member-check" />
                            ) : null}
                          </button>
                        );
                      })}
                    </div>
                    <span className="field-help">
                      {activeMembers.length === 1
                        ? 'Select one or more household members. Invite family members in Settings to assign co-borrowers.'
                        : 'Select one or more household members (e.g. joint co-borrowers).'}
                    </span>
                  </div>
                ) : null}

                <TextField
                  id="loan-asset"
                  label="Property / asset association (optional)"
                  placeholder="e.g. Indiranagar Apartment (3BHK) or Hyundai Creta"
                  value={assetAssociation}
                  onChange={(e) => setAssetAssociation(e.target.value)}
                />
              </div>
            ) : null}

            {/* STEP 2: ACCOUNT NUMBER, PRINCIPAL & RATE */}
            {step === 1 ? (
              <div className="loan-step-content" key="step-1">
                <div className="loan-account-panel">
                  <div className="form-grid-2">
                    <TextField
                      id="loan-ref"
                      label="Loan account number"
                      required
                      placeholder="e.g. SBIN003849204821"
                      autoComplete="off"
                      spellCheck={false}
                      value={accountRef}
                      onChange={(e) => setAccountRef(e.target.value)}
                      labelRight={
                        trimmedAccountRef ? (
                          <span className="loan-live-readout mono">
                            {maskIdentifier(trimmedAccountRef)}
                          </span>
                        ) : undefined
                      }
                      warning={
                        containsSensitiveCredentialHint(accountRef)
                          ? 'Never store passwords, PINs, or login credentials.'
                          : undefined
                      }
                      help="Stored masked in lists and revealable on demand. Never enter passwords or PINs."
                    />
                    <TextField
                      id="loan-ref-confirm"
                      label="Confirm loan account number"
                      required
                      placeholder="Re-enter loan account number"
                      autoComplete="off"
                      spellCheck={false}
                      value={accountRefConfirm}
                      onChange={(e) => setAccountRefConfirm(e.target.value)}
                      labelRight={
                        accountRefMatched ? (
                          <span className="loan-match-pill is-match">
                            <Check size={11} strokeWidth={2.7} /> Matches
                          </span>
                        ) : undefined
                      }
                      error={
                        accountRefMismatch
                          ? 'Account numbers do not match.'
                          : undefined
                      }
                      help={
                        trimmedAccountRef && !trimmedAccountConfirm
                          ? 'Re-enter the full loan account number to prevent typos.'
                          : undefined
                      }
                    />
                  </div>
                </div>
                <div className="field">
                  <div className="field-label">
                    <label htmlFor="loan-orig">
                      Original sanctioned principal (INR)
                      <span className="field-required" aria-hidden="true">
                        *
                      </span>
                    </label>
                    {origNum !== null && origNum > 0 ? (
                      <span className="loan-live-readout tabular-nums">
                        {formatINR(origNum, true)}
                      </span>
                    ) : null}
                  </div>
                  <div className="loan-currency-wrap">
                    <span className="loan-currency-prefix" aria-hidden="true">
                      ₹
                    </span>
                    <input
                      id="loan-orig"
                      className="field-input loan-currency-input tabular-nums"
                      type="number"
                      min={0}
                      required
                      placeholder="58,00,000"
                      value={principalOriginal}
                      onChange={(e) => setPrincipalOriginal(e.target.value)}
                    />
                  </div>
                </div>

                <div className="field">
                  <div className="field-label">
                    <label htmlFor="loan-out">
                      Current outstanding principal (INR)
                      <span className="field-required" aria-hidden="true">
                        *
                      </span>
                    </label>
                    <div className="flex-row" style={{ gap: 8 }}>
                      {origNum !== null &&
                      origNum > 0 &&
                      outNum !== origNum ? (
                        <button
                          type="button"
                          className="loan-inline-action"
                          onClick={() => setOutstandingPrincipal(String(origNum))}
                        >
                          Same as original
                        </button>
                      ) : null}
                      {outNum !== null ? (
                        <span className="loan-live-readout tabular-nums">
                          {formatINR(outNum, true)}
                        </span>
                      ) : null}
                    </div>
                  </div>
                  <div className="loan-currency-wrap">
                    <span className="loan-currency-prefix" aria-hidden="true">
                      ₹
                    </span>
                    <input
                      id="loan-out"
                      className="field-input loan-currency-input tabular-nums"
                      type="number"
                      min={0}
                      required
                      placeholder="42,60,000"
                      value={outstandingPrincipal}
                      onChange={(e) => setOutstandingPrincipal(e.target.value)}
                    />
                  </div>
                </div>

                {/* Live Repayment Progress Meter */}
                <div className="loan-repayment-meter">
                  <div className="flex-between">
                    <span className="loan-meter-title">Principal repaid so far</span>
                    <span className="loan-meter-value tabular-nums">
                      {origNum !== null && origNum > 0 && outNum !== null
                        ? `${formatINR(paidAmount, true)} (${formatPercent(paidPct, 1)})`
                        : 'Enter amounts to preview'}
                    </span>
                  </div>
                  <div className="progress-track" aria-hidden="true">
                    <div
                      className="progress-fill"
                      style={{ width: `${paidPct}%` }}
                    />
                  </div>
                  {exceedsOriginal ? (
                    <p className="loan-meter-note">
                      Outstanding is higher than original principal (common with
                      moratorium or capitalized interest).
                    </p>
                  ) : null}
                </div>

                <div className="loan-rate-panel">
                  <div className="form-grid-2">
                    <div className="field">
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
                        labelRight={
                          isValidInterestRate(rateNum) ? (
                            <span className="loan-live-readout tabular-nums">
                              {rateNum}% p.a.
                            </span>
                          ) : undefined
                        }
                      />
                      <input
                        type="range"
                        className={`loan-rate-slider ${
                          !Number.isFinite(rateNum) ? 'is-unset' : ''
                        }`.trim()}
                        min={5}
                        max={18}
                        step={0.05}
                        value={sliderRateValue}
                        aria-label="Adjust interest rate"
                        onChange={(e) => setInterestRate(e.target.value)}
                      />
                      <div className="loan-rate-ticks">
                        {RATE_TICKS.map((tick) => (
                          <button
                            key={tick}
                            type="button"
                            className={`loan-tick-btn ${
                              Math.abs(rateNum - tick) < 0.01 ? 'is-selected' : ''
                            }`.trim()}
                            onClick={() => setInterestRate(String(tick))}
                          >
                            {tick}%
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="field">
                      <span className="field-label">Rate type</span>
                      <div
                        className="loan-segmented"
                        role="radiogroup"
                        aria-label="Interest rate type"
                      >
                        {(Object.keys(RATE_TYPE_LABELS) as RateType[]).map((key) => {
                          const selected = rateType === key;
                          return (
                            <button
                              key={key}
                              type="button"
                              role="radio"
                              aria-checked={selected}
                              className={`loan-seg-btn ${selected ? 'is-selected' : ''}`.trim()}
                              onClick={() => setRateType(key)}
                            >
                              {RATE_TYPE_LABELS[key]}
                            </button>
                          );
                        })}
                      </div>
                      <span className="field-help">{RATE_TYPE_HINTS[rateType]}</span>
                    </div>
                  </div>
                </div>
              </div>
            ) : null}

            {/* STEP 3: EMI & TIMELINE */}
            {step === 2 ? (
              <div className="loan-step-content" key="step-2">
                <div className="field">
                  <div className="field-label">
                    <label htmlFor="loan-emi">
                      Monthly EMI (INR)
                      <span className="field-required" aria-hidden="true">
                        *
                      </span>
                    </label>
                    <button
                      type="button"
                      className="loan-inline-action"
                      onClick={handleEstimateEmi}
                    >
                      <Sparkles size={12} /> Estimate EMI
                    </button>
                  </div>
                  <div className="loan-currency-wrap">
                    <span className="loan-currency-prefix" aria-hidden="true">
                      ₹
                    </span>
                    <input
                      id="loan-emi"
                      className="field-input loan-currency-input tabular-nums"
                      type="number"
                      min={0}
                      required
                      placeholder="49,800"
                      value={emi}
                      onChange={(e) => {
                        setEmi(e.target.value);
                        setEmiEstimateHint('');
                      }}
                    />
                  </div>
                  <span className="field-help">
                    {emiEstimateHint ||
                      (emiNum !== null && emiNum > 0
                        ? `${formatINR(emiNum)} per month · Statement EMI stays authoritative.`
                        : 'Enter your current ECS/standing-instruction EMI amount.')}
                  </span>
                </div>

                <div className="field">
                  <div className="field-label">
                    <label htmlFor={customDueDayOpen ? 'loan-due-day' : undefined}>
                      EMI due day of month
                      <span className="field-required" aria-hidden="true">
                        *
                      </span>
                    </label>
                    {isValidDueDay(dayNum) ? (
                      <span className="loan-live-readout">
                        {formatOrdinalDay(dayNum)} of every month
                      </span>
                    ) : null}
                  </div>
                  <div className="loan-pill-row" role="group" aria-label="EMI due day options">
                    {DUE_DAY_PRESETS.map((day) => {
                      const selected = !customDueDayOpen && dayNum === day;
                      return (
                        <button
                          key={day}
                          type="button"
                          aria-pressed={selected}
                          className={`loan-quick-pill ${selected ? 'is-selected' : ''}`.trim()}
                          onClick={() => {
                            setDueDay(String(day));
                            setCustomDueDayOpen(false);
                          }}
                        >
                          {formatOrdinalDay(day)}
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      aria-pressed={customDueDayOpen}
                      className={`loan-quick-pill ${customDueDayOpen ? 'is-selected' : ''}`.trim()}
                      onClick={() => {
                        if (!customDueDayOpen) {
                          if ((DUE_DAY_PRESETS as readonly number[]).includes(dayNum)) {
                            setDueDay('');
                          }
                          setCustomDueDayOpen(true);
                        }
                      }}
                    >
                      Other
                    </button>
                  </div>
                  {customDueDayOpen ? (
                    <input
                      id="loan-due-day"
                      className="field-input loan-due-day-custom-input tabular-nums"
                      type="number"
                      inputMode="numeric"
                      min={1}
                      max={31}
                      required
                      placeholder="Enter day of month (1–31)"
                      aria-label="Custom EMI due day of month"
                      value={dueDay}
                      onChange={(e) => setDueDay(e.target.value)}
                      autoFocus
                    />
                  ) : null}
                </div>

                <div className="form-grid-2">
                  <TextField
                    id="loan-start"
                    label="Loan start date"
                    type="date"
                    required
                    value={startDate}
                    onChange={(e) => handleStartDateChange(e.target.value)}
                  />
                  <TextField
                    id="loan-end"
                    label="Contractual end date"
                    type="date"
                    required
                    value={contractualEndDate}
                    onChange={(e) => handleContractualEndChange(e.target.value)}
                  />
                </div>

                <TextField
                  id="loan-tenure"
                  label="Remaining tenure (months)"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  placeholder="Pre-filled from start & end dates"
                  value={remainingTenureMonths}
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    setRemainingTenureMonths(nextVal);
                    setTenureManuallyEdited(nextVal.trim() !== '');
                    setTenureAutoFilled(false);
                  }}
                  labelRight={
                    tenureNum !== null && tenureNum > 0 ? (
                      <span className="loan-live-readout tabular-nums">
                        {formatTenure(Math.round(tenureNum))}
                      </span>
                    ) : undefined
                  }
                  help={
                    tenureAutoFilled
                      ? 'Pre-filled from your start and contractual end dates — adjust if your statement shows a different tenure.'
                      : undefined
                  }
                />

                {/* Distinct Household Goal Card */}
                <div className="loan-goal-card">
                  <div className="loan-goal-header">
                    <div className="loan-goal-title">
                      <Target size={15} />
                      <span>Household goal: Target early closure (optional)</span>
                    </div>
                    {earlyClosureMonths !== null && earlyClosureMonths > 0 ? (
                      <span className="loan-goal-savings-pill">
                        {formatTenure(earlyClosureMonths)} ahead of lender schedule
                      </span>
                    ) : null}
                  </div>
                  <div className="loan-goal-controls">
                    <input
                      id="loan-target"
                      type="date"
                      className="field-input loan-goal-date"
                      aria-label="Target closure goal date"
                      value={targetClosureDate}
                      onChange={(e) => setTargetClosureDate(e.target.value)}
                    />
                    {targetClosureDate ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setTargetClosureDate('')}
                      >
                        Clear
                      </Button>
                    ) : null}
                  </div>
                  <p className="loan-goal-help">
                    Kept visually separate from your lender&apos;s contractual end date.
                  </p>
                </div>
              </div>
            ) : null}

            {/* STEP 4: REVIEW & CONFIRM */}
            {step === 3 ? (
              <div className="loan-step-content" key="step-3">
                {/* Complete Account Number Verification Box */}
                <div className="loan-review-account-card">
                  <div className="loan-review-section-head">
                    <div className="flex-row" style={{ gap: 8 }}>
                      <span className="loan-review-kicker">Loan account number</span>
                      {accountRefMatched ? (
                        <span className="loan-match-pill is-match">
                          <Check size={11} strokeWidth={2.7} /> Confirmed
                        </span>
                      ) : null}
                    </div>
                    <button
                      type="button"
                      className="loan-inline-action"
                      onClick={() => goToStep(1)}
                    >
                      <Edit3 size={12} /> Edit
                    </button>
                  </div>
                  <code className="loan-review-account-code">
                    {trimmedAccountRef || 'Not entered'}
                  </code>
                  <p className="loan-review-account-note">
                    Verify every digit carefully. It will be stored encrypted and shown masked in lists.
                  </p>
                </div>

                {/* Section 1: Basics */}
                <div className="loan-review-card">
                  <div className="loan-review-section-head">
                    <span className="loan-review-kicker">Basics</span>
                    <button
                      type="button"
                      className="loan-inline-action"
                      onClick={() => goToStep(0)}
                    >
                      <Edit3 size={12} /> Edit
                    </button>
                  </div>
                  <dl className="loan-review-list">
                    <div className="loan-review-row">
                      <dt>Loan name</dt>
                      <dd className="loan-review-strong">{name.trim() || '—'}</dd>
                    </div>
                    <div className="loan-review-row">
                      <dt>Loan type</dt>
                      <dd>
                        <Badge tone="neutral">{LOAN_TYPE_LABELS[type]}</Badge>
                      </dd>
                    </div>
                    <div className="loan-review-row">
                      <dt>Lender / bank</dt>
                      <dd>
                        {lender.trim() ? (
                          <InstitutionPill name={lender.trim()} size="xs" />
                        ) : (
                          '—'
                        )}
                      </dd>
                    </div>
                    <div className="loan-review-row">
                      <dt>Ownership</dt>
                      <dd>
                        <MemberOwnersChip
                          owners={selectedOwners}
                          allMembers={workspace.members}
                        />
                      </dd>
                    </div>
                    {assetAssociation.trim() ? (
                      <div className="loan-review-row">
                        <dt>Property / asset</dt>
                        <dd>{assetAssociation.trim()}</dd>
                      </div>
                    ) : null}
                  </dl>
                </div>

                {/* Section 2: Principal & Rate */}
                <div className="loan-review-card">
                  <div className="loan-review-section-head">
                    <span className="loan-review-kicker">Principal &amp; interest rate</span>
                    <button
                      type="button"
                      className="loan-inline-action"
                      onClick={() => goToStep(1)}
                    >
                      <Edit3 size={12} /> Edit
                    </button>
                  </div>
                  <dl className="loan-review-list">
                    <div className="loan-review-row">
                      <dt>Original principal</dt>
                      <dd className="tabular-nums loan-review-strong">
                        {origNum !== null ? formatINR(origNum) : '—'}
                      </dd>
                    </div>
                    <div className="loan-review-row">
                      <dt>Current outstanding</dt>
                      <dd className="tabular-nums loan-review-strong">
                        {outNum !== null ? formatINR(outNum) : '—'}
                        {origNum !== null && origNum > 0 && outNum !== null ? (
                          <span className="loan-review-sub">
                            ({formatPercent(paidPct, 1)} repaid)
                          </span>
                        ) : null}
                      </dd>
                    </div>
                    <div className="loan-review-row">
                      <dt>Interest rate</dt>
                      <dd className="tabular-nums">
                        {isValidInterestRate(rateNum)
                          ? `${rateNum}% p.a. · ${RATE_TYPE_LABELS[rateType]}`
                          : '—'}
                      </dd>
                    </div>
                  </dl>
                </div>

                {/* Section 3: EMI & Timeline */}
                <div className="loan-review-card">
                  <div className="loan-review-section-head">
                    <span className="loan-review-kicker">EMI &amp; timeline</span>
                    <button
                      type="button"
                      className="loan-inline-action"
                      onClick={() => goToStep(2)}
                    >
                      <Edit3 size={12} /> Edit
                    </button>
                  </div>
                  <dl className="loan-review-list">
                    <div className="loan-review-row">
                      <dt>Monthly EMI</dt>
                      <dd className="tabular-nums loan-review-strong">
                        {emiNum !== null ? formatINR(emiNum) : '—'}
                      </dd>
                    </div>
                    <div className="loan-review-row">
                      <dt>EMI due day</dt>
                      <dd>
                        {isValidDueDay(dayNum)
                          ? `${formatOrdinalDay(dayNum)} of every month`
                          : '—'}
                      </dd>
                    </div>
                    <div className="loan-review-row">
                      <dt>Loan start date</dt>
                      <dd>{isValidISODate(startDate) ? formatDate(startDate) : '—'}</dd>
                    </div>
                    <div className="loan-review-row">
                      <dt>Contractual end date</dt>
                      <dd>
                        {isValidISODate(contractualEndDate)
                          ? formatDate(contractualEndDate)
                          : '—'}
                      </dd>
                    </div>
                    <div className="loan-review-row">
                      <dt>Remaining tenure</dt>
                      <dd className="tabular-nums">
                        {tenureNum !== null && tenureNum > 0
                          ? `${Math.round(tenureNum)} months (${formatTenure(Math.round(tenureNum))})`
                          : '—'}
                      </dd>
                    </div>
                    {targetClosureDate && isValidISODate(targetClosureDate) ? (
                      <div className="loan-review-row">
                        <dt>Target early closure</dt>
                        <dd>
                          <Badge tone="goal">
                            <Target size={11} /> {formatDate(targetClosureDate)}
                          </Badge>
                        </dd>
                      </div>
                    ) : null}
                  </dl>
                </div>
              </div>
            ) : null}

            {error ? (
              <div className="loan-wizard-error" role="alert">
                {error}
              </div>
            ) : null}
          </form>
        </div>

        {/* Right: Sticky Live Loan Card Preview (Desktop >= 860px) */}
        <aside className="loan-wizard-preview-pane" aria-label="Live loan card preview">
          <div className="loan-preview-pane-header">
            <span className="loan-preview-eyebrow">Live Loan Card Preview</span>
            <span className="loan-preview-live-tag">Updates live</span>
          </div>

          {previewCard}

          {/* Illustrative Outflow Snapshot */}
          {illustrativeRemainingOutflow ? (
            <div className="loan-insight-card">
              <div className="loan-insight-title">Remaining outflow snapshot</div>
              <div className="loan-insight-grid">
                <div>
                  <div className="loan-preview-metric-label">Scheduled EMIs</div>
                  <div className="loan-insight-val tabular-nums">
                    {formatINR(illustrativeRemainingOutflow.totalOutflow, true)}
                  </div>
                </div>
                {illustrativeRemainingOutflow.estInterest !== null ? (
                  <div>
                    <div className="loan-preview-metric-label">Est. interest share</div>
                    <div className="loan-insight-val tabular-nums">
                      {formatINR(illustrativeRemainingOutflow.estInterest, true)}
                    </div>
                  </div>
                ) : null}
              </div>
              <p className="loan-insight-foot">
                Illustrative estimate (EMI × remaining months). Bank statements
                remain authoritative.
              </p>
            </div>
          ) : null}

          {/* Step Readiness Checklist */}
          <div className="loan-checklist-card">
            <div className="loan-insight-title">Setup checklist</div>
            <div className="loan-checklist-rows">
              {WIZARD_STEPS.map((s) => {
                const ready = stepReadyFlags[s.index];
                const canClick = isEdit || s.index <= highestVisited;
                return (
                  <button
                    key={s.index}
                    type="button"
                    disabled={!canClick}
                    className={`loan-checklist-row ${s.index === step ? 'is-current' : ''}`.trim()}
                    onClick={() => goToStep(s.index)}
                  >
                    <span
                      className={`loan-check-badge ${ready ? 'is-ready' : ''}`.trim()}
                      aria-hidden="true"
                    >
                      {ready ? <Check size={11} strokeWidth={2.7} /> : s.index + 1}
                    </span>
                    <span className="loan-checklist-name">{s.title}</span>
                    <span className="loan-checklist-state">
                      {ready ? 'Ready' : s.index === step ? 'In progress' : 'Pending'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </aside>
      </div>
    </Drawer>
  );
}
