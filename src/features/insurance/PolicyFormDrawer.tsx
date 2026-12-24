import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Building2,
  Check,
  ChevronDown,
  ChevronUp,
  Edit3,
  HeartHandshake,
  Landmark,
  Plus,
  RotateCcw,
  Shield,
  Sparkles,
  Trash2,
  Users,
} from 'lucide-react';
import { useHousehold } from '../../context/HouseholdContext';
import {
  COVER_STRUCTURE_LABELS,
  INSURANCE_TYPE_LABELS,
  LIFE_RIDER_OPTIONS,
  LIFE_SUBTYPE_LABELS,
  NOMINEE_RELATIONSHIP_OPTIONS,
  PREMIUM_FREQUENCY_LABELS,
} from '../../data/labels';
import type {
  CoverStructure,
  HouseholdMember,
  InsurancePolicy,
  InsuranceType,
  LifePlanSubType,
  PolicyContact,
  PolicyLoanCoverage,
  PolicyNominee,
  PremiumFrequency,
} from '../../types/finance';
import { formatDate, formatINR, todayISO } from '../../utils/format';
import {
  containsSensitiveCredentialHint,
  isValidISODate,
  parsePositiveOrZero,
  splitCommaList,
} from '../../utils/validation';
import { Button } from '../../components/ui/Button';
import { Drawer } from '../../components/ui/Drawer';
import { SelectField, TextAreaField, TextField } from '../../components/ui/Field';
import { InstitutionPill } from '../../components/ui/InstitutionBadge';
import { NoticeBanner } from '../../components/ui/NoticeBanner';
import { getMemberColor } from '../loans/loanVisuals';
import { resolvePolicyLifeSubType } from './policyDocuments';
import type { PolicyFormDraft } from './policyDraft';
import './PolicyFormDrawer.css';

interface PolicyFormDrawerProps {
  open: boolean;
  onClose: () => void;
  editingPolicy?: InsurancePolicy;
  onSaved?: (id: string, isNew: boolean) => void;
}

type StepIndex = 0 | 1 | 2 | 3;

const WIZARD_STEPS: ReadonlyArray<{
  index: StepIndex;
  short: string;
  title: string;
  subtitle: string;
}> = [
  {
    index: 0,
    short: 'Basics',
    title: 'Life policy basics & identity',
    subtitle: 'Plan type, insurer, policy number, Member ID, and life assured',
  },
  {
    index: 1,
    short: 'Coverage',
    title: 'Sum insured, premium & cover term',
    subtitle: 'Initial sum insured, reducing vs. level cover, premium, dates & riders',
  },
  {
    index: 2,
    short: 'Nominees',
    title: 'Loan coverage, nominees & claims',
    subtitle: 'Linked loan share %, nominee shares (100%), and family claim contacts',
  },
  {
    index: 3,
    short: 'Review',
    title: 'Review & confirm policy',
    subtitle: 'Double-check policy number, Member ID, cover, and nominees before saving',
  },
];

const POPULAR_LIFE_INSURERS = [
  'LIC',
  'SBI Life',
  'HDFC Life',
  'ICICI Prudential',
  'Axis Max Life',
  'Tata AIA',
  'Bajaj Allianz',
  'Kotak Life',
] as const;

const POPULAR_HOME_INSURERS = [
  'HDFC ERGO',
  'SBI General',
  'ICICI Lombard',
  'Bajaj Allianz',
  'Tata AIG',
  'New India Assurance',
  'Kotak General',
  'IFFCO Tokio',
] as const;

const LIFE_SUBTYPE_CARDS: ReadonlyArray<{
  key: LifePlanSubType;
  label: string;
  desc: string;
}> = [
  {
    key: 'pure_term',
    label: 'Pure Term Life',
    desc: 'Fixed high cover for family protection',
  },
  {
    key: 'loan_linked',
    label: 'Loan-Linked Credit Life',
    desc: 'RiNn Raksha / Credit Protect tied to a loan',
  },
  {
    key: 'home_insurance',
    label: 'Home Insurance',
    desc: 'Property structure, fire, calamity & contents cover',
  },
  {
    key: 'employer_group',
    label: 'Employer Group Life',
    desc: 'Company-provided group term life (GTL)',
  },
  {
    key: 'endowment_whole_life',
    label: 'Endowment / Whole Life',
    desc: 'Savings-linked or lifelong policy',
  },
];

function computeCoverTermYears(startIso: string, endIso: string): number | null {
  if (!isValidISODate(startIso) || !isValidISODate(endIso)) return null;
  const s = new Date(`${startIso}T00:00:00`);
  const e = new Date(`${endIso}T00:00:00`);
  const months =
    (e.getFullYear() - s.getFullYear()) * 12 + (e.getMonth() - s.getMonth());
  if (!Number.isFinite(months) || months <= 0) return null;
  return Math.round((months / 12) * 10) / 10;
}

function formatNomineeSummary(nominee: PolicyNominee): string {
  const parts = [`${nominee.name.trim()} (${nominee.relationship} — ${nominee.sharePercent}%)`];
  if (nominee.appointeeName?.trim()) {
    parts.push(`Appointee: ${nominee.appointeeName.trim()}`);
  }
  return parts.join(' · ');
}

function parseLegacyNominees(nominees: string[]): PolicyNominee[] {
  if (nominees.length === 0) return [];
  const defaultShare = Math.floor(100 / nominees.length);
  return nominees.map((raw, idx) => {
    const match = raw.match(/^(.+?)\s*\(([^—–-]+?)\s*[—–-]\s*(\d+)%\)/);
    if (match) {
      return {
        name: match[1].trim(),
        relationship: match[2].trim(),
        sharePercent: Number(match[3]) || defaultShare,
      };
    }
    return {
      name: raw.trim(),
      relationship: 'Spouse',
      sharePercent: idx === 0 ? 100 - defaultShare * (nominees.length - 1) : defaultShare,
    };
  });
}

function buildSuggestedPolicyName(
  provider: string,
  subType: LifePlanSubType,
  firstInsuredName?: string
): string {
  const cleanProvider = provider.trim();
  const base =
    subType === 'loan_linked'
      ? 'Loan Cover'
      : subType === 'home_insurance'
        ? 'Home Insurance'
        : subType === 'employer_group'
          ? 'Group Term Life'
          : subType === 'endowment_whole_life'
            ? 'Life Plan'
            : 'Term Life';
  const left = cleanProvider ? `${cleanProvider} ${base}` : base;
  return firstInsuredName ? `${left} — ${firstInsuredName}` : left;
}

export function PolicyFormDrawer({
  open,
  onClose,
  editingPolicy,
  onSaved,
}: PolicyFormDrawerProps) {
  const {
    workspace,
    currentMember,
    isLiveFirestore,
    createPolicy,
    updatePolicy,
    savePolicyDraft,
    loadPolicyDraft,
    clearPolicyDraft,
  } = useHousehold();

  const isEdit = Boolean(editingPolicy);
  const scrollPaneRef = useRef<HTMLDivElement | null>(null);
  const draftLoadedRef = useRef(false);
  const draftTouchedRef = useRef(false);

  const activeMembers = useMemo(() => {
    const active = workspace.members.filter((m) => m.status === 'active');
    return active.length > 0 ? active : workspace.members;
  }, [workspace.members]);

  const activeLoans = useMemo(
    () => workspace.loans.filter((l) => l.status === 'active'),
    [workspace.loans]
  );

  const initialLifeSubType: LifePlanSubType = editingPolicy
    ? resolvePolicyLifeSubType(editingPolicy) ?? 'pure_term'
    : 'pure_term';

  const isEditingNonLife =
    Boolean(editingPolicy) &&
    editingPolicy!.type !== 'life' &&
    editingPolicy!.type !== 'loan_linked' &&
    editingPolicy!.type !== 'employer_group' &&
    editingPolicy!.type !== 'home';

  const [step, setStep] = useState<StepIndex>(0);
  const [highestVisited, setHighestVisited] = useState<StepIndex>(isEdit ? 3 : 0);
  const [mobilePreviewOpen, setMobilePreviewOpen] = useState(false);
  const [draftRestoredAt, setDraftRestoredAt] = useState<string | null>(null);
  const [draftSavedHint, setDraftSavedHint] = useState(false);

  // Step 1 — Basics & Identity
  const [type, setType] = useState<InsuranceType>(editingPolicy?.type ?? 'life');
  const [lifeSubType, setLifeSubType] = useState<LifePlanSubType>(initialLifeSubType);
  const [provider, setProvider] = useState(editingPolicy?.provider ?? '');
  const [policyName, setPolicyName] = useState(editingPolicy?.policyName ?? '');
  const [policyNumber, setPolicyNumber] = useState(editingPolicy?.policyNumber ?? '');
  const [memberId, setMemberId] = useState(editingPolicy?.memberId ?? '');
  const [employerName, setEmployerName] = useState(editingPolicy?.employerName ?? '');
  const [ownerMemberUids, setOwnerMemberUids] = useState<string[]>(() => {
    if (editingPolicy?.ownerMemberUids && editingPolicy.ownerMemberUids.length > 0) {
      return editingPolicy.ownerMemberUids;
    }
    const defaultUid =
      activeMembers.find((m) => m.uid === currentMember.uid)?.uid ??
      activeMembers[0]?.uid;
    return defaultUid ? [defaultUid] : [];
  });
  const [extraInsuredRaw, setExtraInsuredRaw] = useState(() => {
    if (!editingPolicy) return '';
    const memberFirstNames = new Set(
      activeMembers.map((m) => m.displayName.trim().toLowerCase())
    );
    const extras = editingPolicy.insuredPeople.filter(
      (person) => !memberFirstNames.has(person.trim().toLowerCase())
    );
    return extras.join(', ');
  });

  // Step 2 — Coverage, Premium & Term
  const [sumAssured, setSumAssured] = useState(
    editingPolicy ? String(editingPolicy.sumAssured) : ''
  );
  const [coverStructure, setCoverStructure] = useState<CoverStructure>(
    editingPolicy?.coverStructure ??
      (initialLifeSubType === 'loan_linked' ? 'reducing' : 'level')
  );
  const [sumAssuredNote, setSumAssuredNote] = useState(
    editingPolicy?.sumAssuredNote ?? ''
  );
  const [premium, setPremium] = useState(
    editingPolicy ? String(editingPolicy.premium) : ''
  );
  const [frequency, setFrequency] = useState<PremiumFrequency>(
    editingPolicy?.frequency ?? 'annual'
  );
  const [premiumFinancedInLoan, setPremiumFinancedInLoan] = useState(
    editingPolicy?.premiumFinancedInLoan ?? false
  );
  const [startDate, setStartDate] = useState(editingPolicy?.startDate ?? '');
  const [expiryDate, setExpiryDate] = useState(editingPolicy?.expiryDate ?? '');
  const [premiumPaidUntilDate, setPremiumPaidUntilDate] = useState(
    editingPolicy?.premiumPaidUntilDate ?? ''
  );
  const [premiumDueDate, setPremiumDueDate] = useState(
    editingPolicy?.premiumDueDate ?? ''
  );
  const [riders, setRiders] = useState<string[]>(editingPolicy?.riders ?? []);
  const [customRiderInput, setCustomRiderInput] = useState('');
  const [isAcceleratedBenefit, setIsAcceleratedBenefit] = useState(
    editingPolicy?.isAcceleratedBenefit ?? false
  );

  // Step 3 — Loan Coverage, Nominees & Claims
  const [loanCoverages, setLoanCoverages] = useState<PolicyLoanCoverage[]>(() => {
    if (editingPolicy?.loanCoverages && editingPolicy.loanCoverages.length > 0) {
      return editingPolicy.loanCoverages;
    }
    if (editingPolicy?.linkedLoanIds && editingPolicy.linkedLoanIds.length > 0) {
      return editingPolicy.linkedLoanIds.map((loanId) => ({
        loanId,
        sharePercent: 100,
      }));
    }
    return [];
  });
  const [assignmentNotes, setAssignmentNotes] = useState(
    editingPolicy?.assignmentNotes ?? ''
  );
  const [nomineeDetails, setNomineeDetails] = useState<PolicyNominee[]>(() => {
    if (editingPolicy?.nomineeDetails && editingPolicy.nomineeDetails.length > 0) {
      return editingPolicy.nomineeDetails;
    }
    if (editingPolicy && editingPolicy.nominees.length > 0) {
      return parseLegacyNominees(editingPolicy.nominees);
    }
    return [{ name: '', relationship: 'Spouse', sharePercent: 100 }];
  });
  const [mwpActEndorsed, setMwpActEndorsed] = useState(
    editingPolicy?.mwpActEndorsed ?? false
  );
  const firstContact = editingPolicy?.claimContacts[0];
  const [contactLabel, setContactLabel] = useState(firstContact?.label ?? '');
  const [contactPhone, setContactPhone] = useState(firstContact?.phone ?? '');
  const [contactEmail, setContactEmail] = useState(firstContact?.email ?? '');
  const [exclusionsAndWaiting, setExclusionsAndWaiting] = useState(
    editingPolicy?.exclusionsAndWaiting ?? ''
  );
  const [claimInstructions, setClaimInstructions] = useState(
    editingPolicy?.claimInstructions ?? ''
  );
  const [error, setError] = useState('');

  // Restore encrypted draft on open (add-new mode only)
  useEffect(() => {
    if (!open || isEdit || draftLoadedRef.current) return;
    draftLoadedRef.current = true;
    let cancelled = false;
    void loadPolicyDraft().then((draft) => {
      if (cancelled || !draft) return;
      setType(draft.type);
      setLifeSubType(draft.lifeSubType);
      setProvider(draft.provider);
      setPolicyName(draft.policyName);
      setPolicyNumber(draft.policyNumber);
      setMemberId(draft.memberId);
      setEmployerName(draft.employerName);
      if (draft.ownerMemberUids.length > 0) {
        setOwnerMemberUids(draft.ownerMemberUids);
      }
      setExtraInsuredRaw(draft.extraInsuredRaw);
      setSumAssured(draft.sumAssured);
      setCoverStructure(draft.coverStructure);
      setSumAssuredNote(draft.sumAssuredNote);
      setPremium(draft.premium);
      setFrequency(draft.frequency);
      setPremiumFinancedInLoan(draft.premiumFinancedInLoan);
      setStartDate(draft.startDate);
      setExpiryDate(draft.expiryDate);
      setPremiumPaidUntilDate(draft.premiumPaidUntilDate);
      setPremiumDueDate(draft.premiumDueDate);
      setRiders(draft.riders);
      setIsAcceleratedBenefit(draft.isAcceleratedBenefit);
      setLoanCoverages(draft.loanCoverages);
      setAssignmentNotes(draft.assignmentNotes);
      if (draft.nomineeDetails.length > 0) {
        setNomineeDetails(draft.nomineeDetails);
      }
      setMwpActEndorsed(draft.mwpActEndorsed);
      setContactLabel(draft.contactLabel);
      setContactPhone(draft.contactPhone);
      setContactEmail(draft.contactEmail);
      setExclusionsAndWaiting(draft.exclusionsAndWaiting);
      setClaimInstructions(draft.claimInstructions);
      setStep(draft.step);
      setHighestVisited(draft.step);
      setDraftRestoredAt(draft.savedAt);
    });
    return () => {
      cancelled = true;
    };
  }, [open, isEdit, loadPolicyDraft]);

  // Debounced encrypted auto-draft save when user enters data (add-new mode only)
  useEffect(() => {
    if (!open || isEdit || !draftTouchedRef.current) return;
    const hasMeaningfulInput = Boolean(
      provider.trim() ||
        policyName.trim() ||
        policyNumber.trim() ||
        memberId.trim() ||
        sumAssured.trim() ||
        premium.trim() ||
        startDate ||
        expiryDate ||
        loanCoverages.length > 0 ||
        nomineeDetails.some((n) => n.name.trim())
    );
    if (!hasMeaningfulInput) return;

    const timer = window.setTimeout(() => {
      const draft: PolicyFormDraft = {
        version: 1,
        savedAt: new Date().toISOString(),
        step,
        type,
        lifeSubType,
        provider,
        policyName,
        policyNumber,
        memberId,
        employerName,
        ownerMemberUids,
        extraInsuredRaw,
        sumAssured,
        coverStructure,
        sumAssuredNote,
        premium,
        frequency,
        premiumFinancedInLoan,
        startDate,
        expiryDate,
        premiumPaidUntilDate,
        premiumDueDate,
        riders,
        isAcceleratedBenefit,
        loanCoverages,
        assignmentNotes,
        nomineeDetails,
        mwpActEndorsed,
        contactLabel,
        contactPhone,
        contactEmail,
        exclusionsAndWaiting,
        claimInstructions,
      };
      void savePolicyDraft(draft).then((ok) => {
        if (ok) setDraftSavedHint(true);
      });
    }, 400);

    return () => window.clearTimeout(timer);
  }, [
    open,
    isEdit,
    savePolicyDraft,
    step,
    type,
    lifeSubType,
    provider,
    policyName,
    policyNumber,
    memberId,
    employerName,
    ownerMemberUids,
    extraInsuredRaw,
    sumAssured,
    coverStructure,
    sumAssuredNote,
    premium,
    frequency,
    premiumFinancedInLoan,
    startDate,
    expiryDate,
    premiumPaidUntilDate,
    premiumDueDate,
    riders,
    isAcceleratedBenefit,
    loanCoverages,
    assignmentNotes,
    nomineeDetails,
    mwpActEndorsed,
    contactLabel,
    contactPhone,
    contactEmail,
    exclusionsAndWaiting,
    claimInstructions,
  ]);

  const markTouched = () => {
    draftTouchedRef.current = true;
  };

  const handleDiscardDraft = () => {
    clearPolicyDraft();
    draftTouchedRef.current = false;
    setDraftRestoredAt(null);
    setDraftSavedHint(false);
    setStep(0);
    setHighestVisited(0);
    setType('life');
    setLifeSubType('pure_term');
    setProvider('');
    setPolicyName('');
    setPolicyNumber('');
    setMemberId('');
    setEmployerName('');
    const defaultUid =
      activeMembers.find((m) => m.uid === currentMember.uid)?.uid ??
      activeMembers[0]?.uid;
    setOwnerMemberUids(defaultUid ? [defaultUid] : []);
    setExtraInsuredRaw('');
    setSumAssured('');
    setCoverStructure('level');
    setSumAssuredNote('');
    setPremium('');
    setFrequency('annual');
    setPremiumFinancedInLoan(false);
    setStartDate('');
    setExpiryDate('');
    setPremiumPaidUntilDate('');
    setPremiumDueDate('');
    setRiders([]);
    setCustomRiderInput('');
    setIsAcceleratedBenefit(false);
    setLoanCoverages([]);
    setAssignmentNotes('');
    setNomineeDetails([{ name: '', relationship: 'Spouse', sharePercent: 100 }]);
    setMwpActEndorsed(false);
    setContactLabel('');
    setContactPhone('');
    setContactEmail('');
    setExclusionsAndWaiting('');
    setClaimInstructions('');
    setError('');
  };

  const handleSelectLifeSubType = (next: LifePlanSubType) => {
    markTouched();
    setLifeSubType(next);
    if (next === 'loan_linked') {
      setType('loan_linked');
      setCoverStructure('reducing');
      if (!premium) setFrequency('single');
    } else if (next === 'home_insurance') {
      setType('home');
      setCoverStructure('level');
      if (frequency === 'employer_paid') setFrequency('single');
    } else if (next === 'employer_group') {
      setType('employer_group');
      setCoverStructure('level');
      setFrequency('employer_paid');
      setPremium('0');
    } else {
      setType('life');
      setCoverStructure('level');
      if (frequency === 'employer_paid') setFrequency('annual');
    }
  };

  const selectedMembers = useMemo(() => {
    const byUid = new Map(workspace.members.map((m) => [m.uid, m]));
    return ownerMemberUids
      .map((uid) => byUid.get(uid))
      .filter((m): m is HouseholdMember => Boolean(m));
  }, [ownerMemberUids, workspace.members]);

  const combinedInsuredPeople = useMemo(() => {
    const names = [
      ...selectedMembers.map((m) => m.displayName),
      ...splitCommaList(extraInsuredRaw),
    ];
    return Array.from(new Set(names.filter(Boolean)));
  }, [selectedMembers, extraInsuredRaw]);

  const sumNum = parsePositiveOrZero(sumAssured);
  const premNum =
    frequency === 'employer_paid'
      ? 0
      : premium.trim() === ''
        ? null
        : parsePositiveOrZero(premium);
  const coverTermYears = useMemo(
    () => computeCoverTermYears(startDate, expiryDate),
    [startDate, expiryDate]
  );

  const filledNominees = useMemo(
    () => nomineeDetails.filter((n) => n.name.trim().length > 0),
    [nomineeDetails]
  );
  const totalNomineeShare = useMemo(
    () =>
      filledNominees.reduce(
        (sum, n) => sum + (Number.isFinite(n.sharePercent) ? n.sharePercent : 0),
        0
      ),
    [filledNominees]
  );

  const isEmployerGroup = lifeSubType === 'employer_group' || type === 'employer_group';
  const isLoanLinked = lifeSubType === 'loan_linked' || type === 'loan_linked';
  const isHomeInsurance = lifeSubType === 'home_insurance' || type === 'home';
  const suggestedInsurers = isHomeInsurance
    ? POPULAR_HOME_INSURERS
    : POPULAR_LIFE_INSURERS;

  const validateStep = (targetStep: StepIndex): string => {
    if (targetStep === 0) {
      if (!provider.trim() || !policyName.trim()) {
        return 'Insurer / provider and policy name are required.';
      }
      if (!isEmployerGroup && !policyNumber.trim() && !memberId.trim()) {
        return 'Enter a policy number or Member ID / COI number.';
      }
      return '';
    }
    if (targetStep === 1) {
      if (sumNum === null || sumNum <= 0) {
        return 'Enter a positive initial sum insured / sum assured (INR).';
      }
      if (frequency !== 'employer_paid' && premNum === null) {
        return 'Enter the premium amount (0 or greater).';
      }
      if (!isValidISODate(startDate) || !isValidISODate(expiryDate)) {
        return 'Cover start date and cover end / maturity date are required.';
      }
      if (expiryDate <= startDate) {
        return 'Cover end date must be after the cover start date.';
      }
      if (premiumPaidUntilDate && !isValidISODate(premiumPaidUntilDate)) {
        return 'Enter a valid premium paid-until date.';
      }
      if (premiumDueDate && !isValidISODate(premiumDueDate)) {
        return 'Enter a valid next premium due date.';
      }
      return '';
    }
    if (targetStep === 2) {
      for (const lc of loanCoverages) {
        if (!Number.isFinite(lc.sharePercent) || lc.sharePercent <= 0 || lc.sharePercent > 100) {
          return 'Loan share covered must be between 1% and 100%.';
        }
      }
      if (filledNominees.length > 0 && Math.round(totalNomineeShare) !== 100) {
        return `Nominee shares currently add up to ${totalNomineeShare}%. Adjust them to total 100%.`;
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
    markTouched();
    setError('');
    setStep(nextStep);
    if (nextStep > highestVisited) setHighestVisited(nextStep);
    scrollFormTop();
  };

  const handleNext = () => {
    const msg = validateStep(step);
    if (msg) {
      setError(msg);
      return;
    }
    markTouched();
    setError('');
    const next = Math.min(3, step + 1) as StepIndex;
    setStep(next);
    if (next > highestVisited) setHighestVisited(next);
    scrollFormTop();
  };

  const handleBack = () => {
    if (step === 0) return;
    setError('');
    setStep((step - 1) as StepIndex);
    scrollFormTop();
  };

  const toggleMember = (uid: string) => {
    markTouched();
    setOwnerMemberUids((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  };

  const toggleRider = (rider: string) => {
    markTouched();
    setRiders((prev) =>
      prev.includes(rider) ? prev.filter((r) => r !== rider) : [...prev, rider]
    );
  };

  const handleAddCustomRider = () => {
    const cleaned = customRiderInput.trim();
    if (!cleaned) return;
    markTouched();
    setRiders((prev) =>
      prev.some((r) => r.toLowerCase() === cleaned.toLowerCase())
        ? prev
        : [...prev, cleaned]
    );
    setCustomRiderInput('');
  };

  const customRiders = useMemo(
    () =>
      riders.filter(
        (r) => !(LIFE_RIDER_OPTIONS as readonly string[]).includes(r)
      ),
    [riders]
  );

  const toggleLoanCoverage = (loanId: string) => {
    markTouched();
    setLoanCoverages((prev) => {
      if (prev.some((lc) => lc.loanId === loanId)) {
        return prev.filter((lc) => lc.loanId !== loanId);
      }
      return [...prev, { loanId, sharePercent: 100 }];
    });
  };

  const updateLoanShare = (loanId: string, raw: string) => {
    markTouched();
    const num = Number(raw);
    setLoanCoverages((prev) =>
      prev.map((lc) =>
        lc.loanId === loanId
          ? { ...lc, sharePercent: Number.isFinite(num) ? num : 0 }
          : lc
      )
    );
  };

  const addNomineeRow = () => {
    markTouched();
    const remaining = Math.max(0, 100 - totalNomineeShare);
    setNomineeDetails((prev) => [
      ...prev,
      { name: '', relationship: 'Child', sharePercent: remaining },
    ]);
  };

  const updateNomineeRow = (index: number, patch: Partial<PolicyNominee>) => {
    markTouched();
    setNomineeDetails((prev) =>
      prev.map((item, idx) => (idx === index ? { ...item, ...patch } : item))
    );
  };

  const removeNomineeRow = (index: number) => {
    markTouched();
    setNomineeDetails((prev) => {
      const next = prev.filter((_, idx) => idx !== index);
      return next.length > 0
        ? next
        : [{ name: '', relationship: 'Spouse', sharePercent: 100 }];
    });
  };

  const savePolicy = () => {
    for (const s of [0, 1, 2, 3] as StepIndex[]) {
      const msg = validateStep(s);
      if (msg) {
        setStep(s);
        setError(msg);
        scrollFormTop();
        return;
      }
    }

    const contacts: PolicyContact[] = [];
    if (contactLabel.trim() || contactPhone.trim() || contactEmail.trim()) {
      contacts.push({
        label: contactLabel.trim() || `${provider.trim()} Claims Desk`,
        phone: contactPhone.trim() || undefined,
        email: contactEmail.trim() || undefined,
      });
    }
    if (editingPolicy && editingPolicy.claimContacts.length > 1) {
      contacts.push(...editingPolicy.claimContacts.slice(1));
    }

    const cleanedNominees: PolicyNominee[] = filledNominees.map((n) => ({
      name: n.name.trim(),
      relationship: n.relationship,
      sharePercent: Math.round(n.sharePercent),
      appointeeName: n.appointeeName?.trim() || undefined,
    }));

    const validMemberUids = ownerMemberUids.filter((uid) =>
      workspace.members.some((m) => m.uid === uid)
    );
    const primaryMember = workspace.members.find((m) => m.uid === validMemberUids[0]);
    const legacyOwnerLabelId =
      primaryMember?.ownerLabelId ??
      editingPolicy?.ownerLabelId ??
      workspace.ownerLabels[0]?.id ??
      '';

    const resolvedType: InsuranceType = isEditingNonLife
      ? type
      : lifeSubType === 'home_insurance'
        ? 'home'
        : lifeSubType === 'loan_linked'
          ? 'loan_linked'
          : lifeSubType === 'employer_group'
            ? 'employer_group'
            : 'life';

    const highlights: string[] = [
      ...(coverStructure === 'reducing' ? ['Reducing cover schedule'] : []),
      ...(mwpActEndorsed ? ['Endorsed under MWP Act'] : []),
      ...(premiumFinancedInLoan ? ['Single premium financed in loan'] : []),
      ...riders,
    ];

    const payload = {
      provider: provider.trim(),
      policyName: policyName.trim(),
      type: resolvedType,
      lifeSubType: isEditingNonLife ? undefined : lifeSubType,
      isEmployerProvided: isEmployerGroup,
      employerName: isEmployerGroup ? employerName.trim() || undefined : undefined,
      policyNumber: policyNumber.trim() || memberId.trim(),
      memberId: memberId.trim() || undefined,
      ownerLabelId: legacyOwnerLabelId,
      ownerMemberUids: validMemberUids.length > 0 ? validMemberUids : undefined,
      insuredPeople: combinedInsuredPeople,
      nominees: cleanedNominees.map(formatNomineeSummary),
      nomineeDetails: cleanedNominees.length > 0 ? cleanedNominees : undefined,
      mwpActEndorsed: mwpActEndorsed || undefined,
      sumAssured: sumNum ?? 0,
      coverStructure,
      sumAssuredNote: sumAssuredNote.trim() || undefined,
      isAcceleratedBenefit,
      riders: riders.length > 0 ? riders : undefined,
      premium: premNum ?? 0,
      frequency,
      premiumFinancedInLoan:
        (isLoanLinked || isHomeInsurance) && frequency === 'single'
          ? premiumFinancedInLoan
          : undefined,
      premiumPaidUntilDate:
        frequency !== 'single' &&
        frequency !== 'employer_paid' &&
        premiumPaidUntilDate &&
        isValidISODate(premiumPaidUntilDate)
          ? premiumPaidUntilDate
          : undefined,
      premiumDueDate:
        frequency !== 'single' &&
        frequency !== 'employer_paid' &&
        premiumDueDate &&
        isValidISODate(premiumDueDate)
          ? premiumDueDate
          : undefined,
      startDate,
      expiryDate,
      linkedLoanIds: loanCoverages.map((lc) => lc.loanId),
      loanCoverages: loanCoverages.length > 0 ? loanCoverages : undefined,
      assignmentNotes: assignmentNotes.trim() || undefined,
      driveFolderId: editingPolicy?.driveFolderId,
      driveFolderName: editingPolicy?.driveFolderName,
      claimInstructions: claimInstructions.trim() || undefined,
      coverageHighlights:
        highlights.length > 0 ? highlights : editingPolicy?.coverageHighlights ?? [],
      exclusionsAndWaiting: exclusionsAndWaiting.trim() || undefined,
      claimContacts: contacts,
      lastReviewedDate: editingPolicy?.lastReviewedDate ?? todayISO(),
    };

    if (editingPolicy) {
      updatePolicy(editingPolicy.id, payload);
      onSaved?.(editingPolicy.id, false);
    } else {
      const created = createPolicy(payload);
      clearPolicyDraft();
      onSaved?.(created.id, true);
    }
    onClose();
  };

  const handleFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (step < 3) {
      handleNext();
      return;
    }
    savePolicy();
  };

  const progressPct = ((step + 1) / WIZARD_STEPS.length) * 100;
  const activeStepMeta = WIZARD_STEPS[step];

  const headerStepper = (
    <div className="pol-wizard-stepper">
      <div className="pol-wizard-progress-row">
        <div className="pol-wizard-progress-track" aria-hidden="true">
          <div
            className="pol-wizard-progress-fill"
            style={{ width: `${progressPct}%` }}
          />
        </div>
        <span className="pol-wizard-step-pill tabular-nums">
          Step {step + 1} of {WIZARD_STEPS.length}
        </span>
      </div>
      <div className="pol-wizard-tabs" role="tablist" aria-label="Policy setup steps">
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
              className={`pol-step-tab ${isCurrent ? 'is-current' : ''} ${
                isComplete ? 'is-complete' : ''
              }`.trim()}
              onClick={() => goToStep(s.index)}
            >
              <span className="pol-step-dot" aria-hidden="true">
                {isComplete ? <Check size={12} strokeWidth={2.6} /> : s.index + 1}
              </span>
              <span className="pol-step-label">{s.short}</span>
            </button>
          );
        })}
      </div>
    </div>
  );

  const previewCard = (
    <div className="pol-preview-card">
      <div className="pol-preview-accent" aria-hidden="true" />
      <div className="pol-preview-top">
        <div className="pol-preview-id-row">
          <span className="pol-preview-medallion" aria-hidden="true">
            <Shield size={18} />
          </span>
          <div style={{ minWidth: 0 }}>
            <span className="pol-preview-chip">
              {isEditingNonLife
                ? INSURANCE_TYPE_LABELS[type]
                : LIFE_SUBTYPE_LABELS[lifeSubType]}
            </span>
            <h3 className="pol-preview-name">
              {policyName.trim() || 'Untitled life policy'}
            </h3>
            <div className="pol-preview-provider">
              {provider.trim() ? (
                <InstitutionPill name={provider.trim()} size="xs" />
              ) : (
                <span className="text-muted">Insurer not selected</span>
              )}
            </div>
          </div>
        </div>

        <div className="pol-preview-sum-box">
          <span className="pol-preview-micro">
            {coverStructure === 'reducing' ? 'Initial sum insured' : 'Sum assured'}
          </span>
          <div className="pol-preview-sum tabular-nums">
            {sumNum !== null && sumNum > 0 ? formatINR(sumNum, true) : '—'}
          </div>
          <span className="pol-preview-cover-tag">
            {COVER_STRUCTURE_LABELS[coverStructure]}
            {coverTermYears ? ` · ${coverTermYears} yrs` : ''}
          </span>
        </div>
      </div>

      <div className="pol-preview-grid">
        <div>
          <span className="pol-preview-micro">Premium</span>
          <strong className="tabular-nums">
            {frequency === 'employer_paid'
              ? 'Employer-paid'
              : premNum !== null
                ? `${formatINR(premNum)} · ${PREMIUM_FREQUENCY_LABELS[frequency]}`
                : '—'}
          </strong>
        </div>
        <div>
          <span className="pol-preview-micro">Cover period</span>
          <strong>
            {startDate && expiryDate
              ? `${formatDate(startDate)} → ${formatDate(expiryDate)}`
              : '—'}
          </strong>
        </div>
        <div>
          <span className="pol-preview-micro">Life assured</span>
          <strong>
            {combinedInsuredPeople.length > 0
              ? combinedInsuredPeople.join(', ')
              : 'Not assigned'}
          </strong>
        </div>
        <div>
          <span className="pol-preview-micro">Nominees</span>
          <strong>
            {filledNominees.length > 0
              ? `${filledNominees.length} (${totalNomineeShare}%)`
              : 'Not added yet'}
          </strong>
        </div>
      </div>

      {loanCoverages.length > 0 ? (
        <div className="pol-preview-loans">
          <span className="pol-preview-micro">Linked loans covered</span>
          {loanCoverages.map((lc) => {
            const loan = workspace.loans.find((l) => l.id === lc.loanId);
            return (
              <div key={lc.loanId} className="pol-preview-loan-pill">
                <Landmark size={12} aria-hidden="true" />
                <span className="truncate">{loan?.name ?? 'Loan'}</span>
                <strong className="tabular-nums">{lc.sharePercent}%</strong>
              </div>
            );
          })}
        </div>
      ) : null}
    </div>
  );

  return (
    <Drawer
      open={open}
      onClose={onClose}
      size="wide"
      headerTone="hero"
      title={
        isEdit
          ? 'Edit Insurance Policy'
          : isHomeInsurance
            ? 'Add Home Insurance Policy'
            : 'Add Insurance Policy'
      }
      subtitle={
        isEdit
          ? 'Update policy details, nominees, or loan coverage'
          : 'Structured 4-step setup · Unsaved progress drafts automatically'
      }
      headerExtra={headerStepper}
      footer={
        <div className="pol-wizard-footer">
          <div className="pol-wizard-footer-left">
            {step > 0 ? (
              <Button variant="secondary" onClick={handleBack}>
                <ArrowLeft size={14} /> Back
              </Button>
            ) : (
              <Button variant="ghost" onClick={onClose}>
                Cancel
              </Button>
            )}
          </div>
          <div className="pol-wizard-footer-right">
            {!isEdit && draftSavedHint ? (
              <span className="pol-draft-saved-pill">
                {isLiveFirestore ? 'Draft encrypted locally' : 'Draft saved'}
              </span>
            ) : null}
            {step < 3 ? (
              <Button variant="primary" onClick={handleNext}>
                Continue <ArrowRight size={14} />
              </Button>
            ) : (
              <Button variant="primary" type="button" onClick={savePolicy}>
                <Check size={15} /> {isEdit ? 'Save Changes' : 'Create Policy'}
              </Button>
            )}
          </div>
        </div>
      }
    >
      <div className="pol-wizard-layout" ref={scrollPaneRef}>
        <form
          id="policy-wizard-form"
          className="pol-wizard-main"
          onSubmit={handleFormSubmit}
          noValidate
        >
          {/* Encrypted Draft Restored Banner */}
          {!isEdit && draftRestoredAt ? (
            <div className="pol-draft-banner">
              <div className="pol-draft-banner-copy">
                <Sparkles size={14} aria-hidden="true" />
                <span>
                  Restored your unsaved draft{' '}
                  {isLiveFirestore ? '(AES-256-GCM encrypted in browser)' : ''}.
                </span>
              </div>
              <button
                type="button"
                className="pol-draft-discard-btn"
                onClick={handleDiscardDraft}
              >
                <RotateCcw size={12} /> Discard draft
              </button>
            </div>
          ) : null}

          {/* Mobile Collapsible Preview Toggle */}
          <div className="pol-mobile-preview-wrap">
            <button
              type="button"
              className="pol-mobile-preview-toggle"
              aria-expanded={mobilePreviewOpen}
              onClick={() => setMobilePreviewOpen((prev) => !prev)}
            >
              <span>
                Preview policy card
                {sumNum !== null && sumNum > 0 ? ` · ${formatINR(sumNum, true)}` : ''}
              </span>
              {mobilePreviewOpen ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
            </button>
            {mobilePreviewOpen ? (
              <div style={{ marginTop: 10 }}>{previewCard}</div>
            ) : null}
          </div>

          <div className="pol-step-heading">
            <h3 className="pol-step-title">{activeStepMeta.title}</h3>
            <p className="pol-step-subtitle">{activeStepMeta.subtitle}</p>
          </div>

          {error ? (
            <NoticeBanner tone="emergency" icon={<AlertTriangle size={16} />}>
              {error}
            </NoticeBanner>
          ) : null}

          {/* STEP 1: BASICS & IDENTITY */}
          {step === 0 ? (
            <div className="form-stack">
              {!isEditingNonLife ? (
                <div className="field">
                  <span className="field-label">Insurance plan type</span>
                  <div className="pol-subtype-grid" role="radiogroup" aria-label="Insurance plan type">
                    {LIFE_SUBTYPE_CARDS.map((card) => {
                      const selected = lifeSubType === card.key;
                      return (
                        <button
                          key={card.key}
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          className={`pol-subtype-card ${selected ? 'is-selected' : ''}`.trim()}
                          onClick={() => handleSelectLifeSubType(card.key)}
                        >
                          <span className="pol-subtype-title">{card.label}</span>
                          <span className="pol-subtype-desc">{card.desc}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <SelectField
                  id="pol-type"
                  label="Policy type"
                  value={type}
                  onChange={(e) => {
                    markTouched();
                    setType(e.target.value as InsuranceType);
                  }}
                >
                  {(Object.keys(INSURANCE_TYPE_LABELS) as InsuranceType[]).map((key) => (
                    <option key={key} value={key}>
                      {INSURANCE_TYPE_LABELS[key]}
                    </option>
                  ))}
                </SelectField>
              )}

              <div className="field">
                <TextField
                  id="pol-provider"
                  label="Insurer / provider"
                  required
                  placeholder={
                    isHomeInsurance
                      ? 'e.g. HDFC ERGO, SBI General, ICICI Lombard'
                      : 'e.g. SBI Life, HDFC Life, LIC'
                  }
                  value={provider}
                  onChange={(e) => {
                    markTouched();
                    setProvider(e.target.value);
                  }}
                />
                <div className="pol-chip-row" aria-label="Popular insurers">
                  {suggestedInsurers.map((ins) => (
                    <button
                      key={ins}
                      type="button"
                      className={`pol-quick-chip ${
                        provider.trim().toLowerCase() === ins.toLowerCase()
                          ? 'is-selected'
                          : ''
                      }`.trim()}
                      onClick={() => {
                        markTouched();
                        setProvider(ins);
                      }}
                    >
                      {ins}
                    </button>
                  ))}
                </div>
              </div>

              <TextField
                id="pol-name"
                label="Policy name"
                required
                placeholder="e.g. SBI Life RiNn Raksha — Home Loan Cover"
                value={policyName}
                onChange={(e) => {
                  markTouched();
                  setPolicyName(e.target.value);
                }}
                labelRight={
                  provider.trim() ? (
                    <button
                      type="button"
                      className="pol-inline-suggest"
                      onClick={() => {
                        markTouched();
                        const firstName = selectedMembers[0]?.displayName
                          .trim()
                          .split(/\s+/)[0];
                        setPolicyName(
                          buildSuggestedPolicyName(provider, lifeSubType, firstName)
                        );
                      }}
                    >
                      <Sparkles size={11} /> Suggest name
                    </button>
                  ) : undefined
                }
              />

              {isEmployerGroup ? (
                <TextField
                  id="pol-employer"
                  label="Employer / organisation name"
                  placeholder="e.g. Northstar Systems India Pvt. Ltd."
                  value={employerName}
                  onChange={(e) => {
                    markTouched();
                    setEmployerName(e.target.value);
                  }}
                />
              ) : null}

              <div className="form-grid-2">
                <TextField
                  id="pol-number"
                  label={
                    isLoanLinked || isEmployerGroup
                      ? 'Master policy number'
                      : 'Policy number'
                  }
                  required={!isEmployerGroup && !memberId.trim()}
                  placeholder="e.g. 700001829034"
                  value={policyNumber}
                  onChange={(e) => {
                    markTouched();
                    setPolicyNumber(e.target.value);
                  }}
                  help="Masked by default on overview & cards."
                />
                <TextField
                  id="pol-member-id"
                  label="Member ID / COI number (optional)"
                  placeholder="e.g. COI-99482018 or Emp ID"
                  value={memberId}
                  onChange={(e) => {
                    markTouched();
                    setMemberId(e.target.value);
                  }}
                  help="Useful for group credit life (RiNn Raksha) & employer plans."
                />
              </div>

              {/* Life Assured / Insured Household Members */}
              <div className="field">
                <span className="field-label">
                  <Users size={13} style={{ display: 'inline', verticalAlign: -2 }} /> Life
                  assured (household member)
                </span>
                {activeMembers.length > 0 ? (
                  <div className="pol-chip-row">
                    {activeMembers.map((member) => {
                      const selected = ownerMemberUids.includes(member.uid);
                      const color = getMemberColor(member.uid, workspace.members);
                      return (
                        <button
                          key={member.uid}
                          type="button"
                          aria-pressed={selected}
                          className={`pol-member-pill ${selected ? 'is-selected' : ''}`.trim()}
                          onClick={() => toggleMember(member.uid)}
                        >
                          <span
                            className="pol-member-dot"
                            style={{ backgroundColor: color }}
                            aria-hidden="true"
                          />
                          <span>{member.displayName}</span>
                          {selected ? <Check size={12} /> : null}
                        </button>
                      );
                    })}
                  </div>
                ) : null}
                <TextField
                  id="pol-extra-insured"
                  label="Additional insured person(s) (optional)"
                  placeholder="e.g. Joint life assured or parent name (comma-separated)"
                  value={extraInsuredRaw}
                  onChange={(e) => {
                    markTouched();
                    setExtraInsuredRaw(e.target.value);
                  }}
                />
              </div>
            </div>
          ) : null}

          {/* STEP 2: COVERAGE, PREMIUM & TERM */}
          {step === 1 ? (
            <div className="form-stack">
              <div className="form-grid-2">
                <TextField
                  id="pol-sum"
                  label={
                    coverStructure === 'reducing'
                      ? 'Initial sum insured (INR)'
                      : 'Sum assured (INR)'
                  }
                  type="number"
                  min={0}
                  required
                  placeholder="e.g. 15000000"
                  value={sumAssured}
                  onChange={(e) => {
                    markTouched();
                    setSumAssured(e.target.value);
                  }}
                  labelRight={
                    sumNum !== null && sumNum > 0 ? (
                      <span className="pol-live-readout tabular-nums">
                        {formatINR(sumNum, true)}
                      </span>
                    ) : undefined
                  }
                />

                <div className="field">
                  <span className="field-label">Cover structure</span>
                  <div className="pol-segmented" role="radiogroup" aria-label="Cover structure">
                    {(['level', 'reducing'] as const).map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        role="radio"
                        aria-checked={coverStructure === mode}
                        className={`pol-seg-btn ${
                          coverStructure === mode ? 'is-selected' : ''
                        }`.trim()}
                        onClick={() => {
                          markTouched();
                          setCoverStructure(mode);
                        }}
                      >
                        {mode === 'level' ? 'Level (Fixed)' : 'Reducing cover'}
                      </button>
                    ))}
                  </div>
                  <span className="field-help">
                    {coverStructure === 'reducing'
                      ? 'Cover decreases over time alongside loan principal.'
                      : 'Fixed sum assured throughout the policy term.'}
                  </span>
                </div>
              </div>

              {coverStructure === 'reducing' || sumAssuredNote ? (
                <TextField
                  id="pol-sum-note"
                  label="Cover schedule note (optional)"
                  placeholder="e.g. Reducing cover per RiNn Raksha table; upload COI PDF after saving"
                  value={sumAssuredNote}
                  onChange={(e) => {
                    markTouched();
                    setSumAssuredNote(e.target.value);
                  }}
                />
              ) : null}

              <div className="form-grid-2">
                <TextField
                  id="pol-premium"
                  label="Premium amount (INR)"
                  type="number"
                  min={0}
                  disabled={frequency === 'employer_paid'}
                  placeholder={frequency === 'employer_paid' ? '0 (Employer paid)' : 'e.g. 24500'}
                  value={frequency === 'employer_paid' ? '0' : premium}
                  onChange={(e) => {
                    markTouched();
                    setPremium(e.target.value);
                  }}
                />

                <SelectField
                  id="pol-freq"
                  label="Premium frequency"
                  value={frequency}
                  onChange={(e) => {
                    markTouched();
                    const next = e.target.value as PremiumFrequency;
                    setFrequency(next);
                    if (next === 'employer_paid') setPremium('0');
                  }}
                >
                  {(Object.keys(PREMIUM_FREQUENCY_LABELS) as PremiumFrequency[]).map((key) => (
                    <option key={key} value={key}>
                      {PREMIUM_FREQUENCY_LABELS[key]}
                    </option>
                  ))}
                </SelectField>
              </div>

              {(isLoanLinked || isHomeInsurance) && frequency === 'single' ? (
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={premiumFinancedInLoan}
                    onChange={(e) => {
                      markTouched();
                      setPremiumFinancedInLoan(e.target.checked);
                    }}
                  />
                  <span>
                    Single premium was <strong>financed inside the linked loan</strong> (no
                    recurring premium payable)
                  </span>
                </label>
              ) : null}

              <div className="form-grid-2">
                <TextField
                  id="pol-start"
                  label="Cover start date"
                  type="date"
                  required
                  value={startDate}
                  onChange={(e) => {
                    markTouched();
                    setStartDate(e.target.value);
                  }}
                />
                <TextField
                  id="pol-expiry"
                  label="Cover end / maturity date"
                  type="date"
                  required
                  value={expiryDate}
                  onChange={(e) => {
                    markTouched();
                    setExpiryDate(e.target.value);
                  }}
                  labelRight={
                    coverTermYears ? (
                      <span className="pol-live-readout tabular-nums">
                        {coverTermYears} yrs
                      </span>
                    ) : undefined
                  }
                />
              </div>

              {frequency !== 'single' && frequency !== 'employer_paid' ? (
                <div className="form-grid-2">
                  <TextField
                    id="pol-ppt"
                    label="Premium paid-until date (optional)"
                    type="date"
                    value={premiumPaidUntilDate}
                    onChange={(e) => {
                      markTouched();
                      setPremiumPaidUntilDate(e.target.value);
                    }}
                    help="Useful for limited-pay plans (e.g. 10-pay / pay till 60)."
                  />
                  <TextField
                    id="pol-due"
                    label="Next premium due date (optional)"
                    type="date"
                    value={premiumDueDate}
                    onChange={(e) => {
                      markTouched();
                      setPremiumDueDate(e.target.value);
                    }}
                  />
                </div>
              ) : null}

              {/* Riders & Add-on Benefits */}
              <div className="field">
                <span className="field-label">Riders &amp; add-on benefits (optional)</span>
                <div className="pol-chip-row">
                  {LIFE_RIDER_OPTIONS.map((rider) => {
                    const selected = riders.includes(rider);
                    return (
                      <button
                        key={rider}
                        type="button"
                        aria-pressed={selected}
                        className={`pol-quick-chip ${selected ? 'is-selected' : ''}`.trim()}
                        onClick={() => toggleRider(rider)}
                      >
                        {selected ? <Check size={12} /> : <Plus size={12} />} {rider}
                      </button>
                    );
                  })}
                  {customRiders.map((rider) => (
                    <button
                      key={rider}
                      type="button"
                      aria-pressed
                      className="pol-quick-chip is-selected"
                      onClick={() => toggleRider(rider)}
                      title="Click to remove"
                    >
                      <Check size={12} /> {rider}
                    </button>
                  ))}
                </div>
                <div className="pol-custom-rider-row">
                  <input
                    type="text"
                    className="field-input"
                    placeholder="Add custom cover or rider (e.g. Child Education, Earthquake)"
                    value={customRiderInput}
                    maxLength={60}
                    aria-label="Add custom benefit or rider"
                    onChange={(e) => setCustomRiderInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddCustomRider();
                      }
                    }}
                  />
                  <Button
                    type="button"
                    variant="soft"
                    size="sm"
                    disabled={!customRiderInput.trim()}
                    onClick={handleAddCustomRider}
                  >
                    <Plus size={13} /> Add
                  </Button>
                </div>
              </div>

              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={isAcceleratedBenefit}
                  onChange={(e) => {
                    markTouched();
                    setIsAcceleratedBenefit(e.target.checked);
                  }}
                />
                <span>
                  Includes <strong>accelerated benefit / rider</strong> (paid out of base
                  sum assured, not additive)
                </span>
              </label>
            </div>
          ) : null}

          {/* STEP 3: LOAN COVERAGE, NOMINEES & CLAIMS */}
          {step === 2 ? (
            <div className="form-stack">
              {/* Linked Loan(s) & Share Covered % */}
              <div className="pol-section-box">
                <div className="pol-section-box-head">
                  <span className="pol-section-box-title">
                    <Landmark size={14} aria-hidden="true" /> Linked loan &amp; share covered
                    {isLoanLinked ? '' : ' (optional)'}
                  </span>
                </div>
                {activeLoans.length === 0 ? (
                  <p className="text-muted" style={{ fontSize: '0.78rem' }}>
                    No active loans tracked yet. You can link a loan anytime after adding one.
                  </p>
                ) : (
                  <div className="pol-loan-share-list">
                    {activeLoans.map((loan) => {
                      const entry = loanCoverages.find((lc) => lc.loanId === loan.id);
                      const checked = Boolean(entry);
                      const coveredAmount = entry
                        ? Math.round((loan.outstandingPrincipal * entry.sharePercent) / 100)
                        : 0;
                      return (
                        <div
                          key={loan.id}
                          className={`pol-loan-share-row ${checked ? 'is-checked' : ''}`.trim()}
                        >
                          <label className="pol-loan-share-check">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleLoanCoverage(loan.id)}
                            />
                            <div style={{ minWidth: 0 }}>
                              <div className="pol-loan-share-name truncate">{loan.name}</div>
                              <div className="text-muted" style={{ fontSize: '0.72rem' }}>
                                {loan.lender} · Bal {formatINR(loan.outstandingPrincipal, true)}
                              </div>
                            </div>
                          </label>
                          {checked && entry ? (
                            <div className="pol-loan-share-input-wrap">
                              <label
                                htmlFor={`loan-share-${loan.id}`}
                                className="pol-share-micro"
                              >
                                Loan share %
                              </label>
                              <div className="pol-share-pct-box">
                                <input
                                  id={`loan-share-${loan.id}`}
                                  type="number"
                                  min={1}
                                  max={100}
                                  className="field-input pol-share-input tabular-nums"
                                  value={entry.sharePercent}
                                  onChange={(e) =>
                                    updateLoanShare(loan.id, e.target.value)
                                  }
                                />
                                <span className="pol-share-suffix">%</span>
                              </div>
                              <span className="text-muted tabular-nums" style={{ fontSize: '0.7rem' }}>
                                ≈ {formatINR(coveredAmount, true)}
                              </span>
                            </div>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                )}

                {loanCoverages.length > 0 || isLoanLinked ? (
                  <TextField
                    id="pol-assignment"
                    label="Lender assignment / payout order (optional)"
                    placeholder="e.g. Assigned to SBI RACPC; balance after loan closure paid to nominee"
                    value={assignmentNotes}
                    onChange={(e) => {
                      markTouched();
                      setAssignmentNotes(e.target.value);
                    }}
                  />
                ) : null}
              </div>

              {/* Structured Nominees */}
              <div className="pol-section-box">
                <div className="pol-section-box-head">
                  <span className="pol-section-box-title">
                    <HeartHandshake size={14} aria-hidden="true" /> Nominee details
                  </span>
                  <div className="flex-row" style={{ gap: 8 }}>
                    {filledNominees.length > 0 ? (
                      <span
                        className={`pol-share-total-pill tabular-nums ${
                          Math.round(totalNomineeShare) === 100 ? 'is-ok' : 'is-warn'
                        }`.trim()}
                      >
                        Total: {totalNomineeShare}%
                      </span>
                    ) : null}
                    <Button variant="soft" size="sm" onClick={addNomineeRow}>
                      <Plus size={12} /> Add nominee
                    </Button>
                  </div>
                </div>

                <div className="pol-nominee-list">
                  {nomineeDetails.map((nom, idx) => (
                    <div key={idx} className="pol-nominee-card">
                      <div className="pol-nominee-grid">
                        <TextField
                          id={`nom-name-${idx}`}
                          label="Nominee full name"
                          placeholder="e.g. Priya Sharma"
                          value={nom.name}
                          onChange={(e) =>
                            updateNomineeRow(idx, { name: e.target.value })
                          }
                        />
                        <SelectField
                          id={`nom-rel-${idx}`}
                          label="Relationship"
                          value={nom.relationship}
                          onChange={(e) =>
                            updateNomineeRow(idx, { relationship: e.target.value })
                          }
                        >
                          {NOMINEE_RELATIONSHIP_OPTIONS.map((rel) => (
                            <option key={rel} value={rel}>
                              {rel}
                            </option>
                          ))}
                        </SelectField>
                        <TextField
                          id={`nom-share-${idx}`}
                          label="Share %"
                          type="number"
                          min={1}
                          max={100}
                          value={String(nom.sharePercent)}
                          onChange={(e) =>
                            updateNomineeRow(idx, {
                              sharePercent: Number(e.target.value) || 0,
                            })
                          }
                        />
                      </div>
                      <div className="pol-nominee-foot">
                        <input
                          type="text"
                          className="field-input pol-appointee-input"
                          placeholder="Appointee name (only needed if nominee is a minor)"
                          aria-label={`Appointee name for nominee ${idx + 1}`}
                          value={nom.appointeeName ?? ''}
                          onChange={(e) =>
                            updateNomineeRow(idx, { appointeeName: e.target.value })
                          }
                        />
                        {nomineeDetails.length > 1 ? (
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label="Remove nominee"
                            onClick={() => removeNomineeRow(idx)}
                          >
                            <Trash2 size={14} className="text-danger" />
                          </Button>
                        ) : null}
                      </div>
                    </div>
                  ))}
                </div>

                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={mwpActEndorsed}
                    onChange={(e) => {
                      markTouched();
                      setMwpActEndorsed(e.target.checked);
                    }}
                  />
                  <span>
                    Endorsed under <strong>MWP Act (Married Women’s Property Act)</strong>{' '}
                    — payout ring-fenced for spouse/children
                  </span>
                </label>
              </div>

              {/* Claim Readiness */}
              <div className="pol-section-box">
                <div className="pol-section-box-head">
                  <span className="pol-section-box-title">
                    <Building2 size={14} aria-hidden="true" /> Claim contact &amp; notes
                    (optional)
                  </span>
                </div>

                <div className="form-grid-2">
                  <TextField
                    id="pol-contact-label"
                    label="Claims desk / advisor label"
                    placeholder="e.g. SBI Life 24x7 Claims Desk"
                    value={contactLabel}
                    onChange={(e) => {
                      markTouched();
                      setContactLabel(e.target.value);
                    }}
                  />
                  <TextField
                    id="pol-contact-phone"
                    label="Toll-free / phone"
                    placeholder="e.g. 1800-267-9090"
                    value={contactPhone}
                    onChange={(e) => {
                      markTouched();
                      setContactPhone(e.target.value);
                    }}
                  />
                </div>

                <TextField
                  id="pol-contact-email"
                  label="Claims email (optional)"
                  type="email"
                  placeholder="claims@insurer.com"
                  value={contactEmail}
                  onChange={(e) => {
                    markTouched();
                    setContactEmail(e.target.value);
                  }}
                />

                <TextAreaField
                  id="pol-exclusions"
                  label="Key exclusions or waiting periods (optional)"
                  placeholder="e.g. 90-day waiting period on Critical Illness rider; 1-year suicide clause"
                  value={exclusionsAndWaiting}
                  onChange={(e) => {
                    markTouched();
                    setExclusionsAndWaiting(e.target.value);
                  }}
                />

                <TextAreaField
                  id="pol-claims"
                  label="Family claim instructions (optional)"
                  placeholder="Step-by-step guidance for family if a claim is needed..."
                  value={claimInstructions}
                  onChange={(e) => {
                    markTouched();
                    setClaimInstructions(e.target.value);
                  }}
                  warning={
                    containsSensitiveCredentialHint(claimInstructions)
                      ? 'Never store portal passwords or OTPs here.'
                      : undefined
                  }
                />
              </div>
            </div>
          ) : null}

          {/* STEP 4: REVIEW & CONFIRM */}
          {step === 3 ? (
            <div className="form-stack">
              {/* Unmasked Policy Number & Member ID Verification Box */}
              <div className="pol-review-id-box">
                <div className="pol-review-id-head">
                  <span className="pol-review-section-label">
                    Verify Policy Number &amp; Member ID
                  </span>
                  <button
                    type="button"
                    className="pol-review-edit-btn"
                    onClick={() => goToStep(0)}
                  >
                    <Edit3 size={12} /> Edit
                  </button>
                </div>
                <div className="pol-review-id-grid">
                  <div>
                    <span className="pol-preview-micro">
                      {isLoanLinked || isEmployerGroup
                        ? 'Master policy number'
                        : 'Policy number'}
                    </span>
                    <div className="mono pol-review-id-val">
                      {policyNumber.trim() || '—'}
                    </div>
                  </div>
                  {memberId.trim() ? (
                    <div>
                      <span className="pol-preview-micro">Member ID / COI No.</span>
                      <div className="mono pol-review-id-val">{memberId.trim()}</div>
                    </div>
                  ) : null}
                </div>
              </div>

              <div className="pol-review-card">
                <div className="pol-review-id-head">
                  <span className="pol-review-section-label">Coverage &amp; Premium</span>
                  <button
                    type="button"
                    className="pol-review-edit-btn"
                    onClick={() => goToStep(1)}
                  >
                    <Edit3 size={12} /> Edit
                  </button>
                </div>
                <div className="pol-review-kv-grid">
                  <div>
                    <span className="pol-preview-micro">
                      {coverStructure === 'reducing'
                        ? 'Initial sum insured'
                        : 'Sum assured'}
                    </span>
                    <strong className="tabular-nums">
                      {sumNum !== null ? formatINR(sumNum) : '—'}
                    </strong>
                  </div>
                  <div>
                    <span className="pol-preview-micro">Cover structure</span>
                    <strong>{COVER_STRUCTURE_LABELS[coverStructure]}</strong>
                  </div>
                  <div>
                    <span className="pol-preview-micro">Premium</span>
                    <strong className="tabular-nums">
                      {frequency === 'employer_paid'
                        ? 'Employer-paid'
                        : premNum !== null
                          ? `${formatINR(premNum)} (${PREMIUM_FREQUENCY_LABELS[frequency]})`
                          : '—'}
                    </strong>
                  </div>
                  <div>
                    <span className="pol-preview-micro">Cover dates</span>
                    <strong>
                      {startDate && expiryDate
                        ? `${formatDate(startDate)} → ${formatDate(expiryDate)}`
                        : '—'}
                    </strong>
                  </div>
                </div>
                {riders.length > 0 ? (
                  <div className="pol-chip-row" style={{ marginTop: 8 }}>
                    {riders.map((r) => (
                      <span key={r} className="pol-review-tag">
                        {r}
                      </span>
                    ))}
                  </div>
                ) : null}
              </div>

              <div className="pol-review-card">
                <div className="pol-review-id-head">
                  <span className="pol-review-section-label">
                    Loan Coverage &amp; Nominees
                  </span>
                  <button
                    type="button"
                    className="pol-review-edit-btn"
                    onClick={() => goToStep(2)}
                  >
                    <Edit3 size={12} /> Edit
                  </button>
                </div>
                <div className="pol-review-kv-grid">
                  <div>
                    <span className="pol-preview-micro">Nominees</span>
                    <strong>
                      {filledNominees.length > 0
                        ? filledNominees.map(formatNomineeSummary).join('; ')
                        : 'Not added (can add later)'}
                    </strong>
                  </div>
                  <div>
                    <span className="pol-preview-micro">Linked loans</span>
                    <strong>
                      {loanCoverages.length > 0
                        ? loanCoverages
                            .map((lc) => {
                              const loan = workspace.loans.find((l) => l.id === lc.loanId);
                              return `${loan?.name ?? 'Loan'} (${lc.sharePercent}%)`;
                            })
                            .join(', ')
                        : 'None linked'}
                    </strong>
                  </div>
                </div>
              </div>

              {!isEdit ? (
                <NoticeBanner tone="info">
                  Once saved, you’ll open this policy’s page where you can immediately
                  upload your Policy Bond, COI, and Premium Receipts into its dedicated
                  Google Drive folder.
                </NoticeBanner>
              ) : null}
            </div>
          ) : null}
        </form>

        {/* Desktop Live Preview Rail */}
        <aside className="pol-wizard-aside" aria-label="Live policy preview">
          {previewCard}
        </aside>
      </div>
    </Drawer>
  );
}
