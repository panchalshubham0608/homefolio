import { useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CalendarClock,
  Check,
  CheckSquare,
  ChevronRight,
  FileText,
  FolderOpen,
  Landmark,
  Layers,
  Shield,
  ShieldCheck,
  TrendingUp,
  Users,
} from 'lucide-react';
import { useHousehold } from '../../context/HouseholdContext';
import {
  ASSET_CLASS_LABELS,
  REMINDER_RECURRENCE_LABELS,
  REMINDER_TYPE_LABELS,
  TASK_PRIORITY_LABELS,
} from '../../data/labels';
import type {
  InsurancePolicy,
  Investment,
  LinkedEntityType,
  Loan,
  Reminder,
  ReminderRecurrence,
  ReminderType,
  TaskPriority,
} from '../../types/finance';
import {
  formatDate,
  formatINR,
  isExpiringWithinMonths,
} from '../../utils/format';
import {
  containsSensitiveCredentialHint,
  isValidISODate,
} from '../../utils/validation';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { SelectField, TextAreaField, TextField } from '../../components/ui/Field';
import { InstitutionMark } from '../../components/ui/InstitutionBadge';
import { Modal } from '../../components/ui/Modal';
import {
  resolveLoanDocumentChecklist,
  type LoanMustHaveDocSpec,
} from '../loans/loanDocuments';
import { describeTaskChanges } from './taskActivity';
import './TaskFormModal.css';

export type GuidedTaskCategoryId =
  | 'update_nominee'
  | 'loan_paperwork'
  | 'review_policy'
  | 'loan_check'
  | 'investment_kyc'
  | 'tax_paperwork'
  | 'general';

export interface TaskPreset {
  categoryId?: GuidedTaskCategoryId;
  title?: string;
  type?: ReminderType;
  priority?: TaskPriority;
  linkedEntityType?: LinkedEntityType;
  linkedEntityId?: string;
}

interface TaskFormModalProps {
  open: boolean;
  onClose: () => void;
  editingTask?: Reminder;
  preset?: TaskPreset;
  onSaved?: (id: string) => void;
}

interface GuidedCategorySpec {
  id: GuidedTaskCategoryId;
  title: string;
  description: string;
  reminderType: ReminderType;
  pickerEntity?: LinkedEntityType;
  /** When true, selecting a loan advances to a missing-documents picker before Details. */
  hasDocumentStep?: boolean;
  defaultPriority: TaskPriority;
  defaultEtaDays: number;
  defaultTitle?: string;
  group: 'builtin' | 'general';
  featured?: boolean;
  Icon: typeof Users;
}

const HIGH_PRIORITY_LOAN_DOC_KEYS = new Set<string>([
  'property_lod',
  'sanction_letter',
  'loan_agreement',
  'rc_hypothecation',
  'gold_pledge',
]);

const GUIDED_CATEGORIES: ReadonlyArray<GuidedCategorySpec> = [
  {
    id: 'update_nominee',
    title: 'Update Nominee',
    description: 'Add or update beneficiary/nominee details on an existing insurance policy.',
    reminderType: 'nominee_update',
    pickerEntity: 'insurance',
    defaultPriority: 'high',
    defaultEtaDays: 14,
    group: 'builtin',
    featured: true,
    Icon: Users,
  },
  {
    id: 'loan_paperwork',
    title: 'Loan Account Paperwork',
    description: 'Collect missing loan papers like LOD, sanction letter, or loan agreement.',
    reminderType: 'loan_paperwork',
    pickerEntity: 'loan',
    hasDocumentStep: true,
    defaultPriority: 'high',
    defaultEtaDays: 14,
    group: 'builtin',
    featured: true,
    Icon: FolderOpen,
  },
  {
    id: 'review_policy',
    title: 'Review Insurance Policy',
    description: 'Check renewal date, coverage adequacy, or claim contacts on a policy.',
    reminderType: 'policy_expiry',
    pickerEntity: 'insurance',
    defaultPriority: 'normal',
    defaultEtaDays: 14,
    group: 'builtin',
    Icon: Shield,
  },
  {
    id: 'loan_check',
    title: 'Loan Balance / Prepayment',
    description: 'Verify bank statement, interest rate revision, or plan a prepayment.',
    reminderType: 'record_review',
    pickerEntity: 'loan',
    defaultPriority: 'normal',
    defaultEtaDays: 7,
    group: 'builtin',
    Icon: Landmark,
  },
  {
    id: 'investment_kyc',
    title: 'Investment / Profile KYC',
    description: 'Update nominee, KYC, or statement check for an investment or stock.',
    reminderType: 'kyc_profile',
    pickerEntity: 'investment',
    defaultPriority: 'normal',
    defaultEtaDays: 14,
    group: 'builtin',
    Icon: TrendingUp,
  },
  {
    id: 'tax_paperwork',
    title: 'Tax & Annual Paperwork',
    description: 'Download FY interest certificates, 80C/80D receipts, or Form 16.',
    reminderType: 'tax_filing',
    defaultPriority: 'normal',
    defaultEtaDays: 30,
    defaultTitle: 'Download FY tax & interest certificates',
    group: 'builtin',
    Icon: FileText,
  },
  {
    id: 'general',
    title: 'General Task',
    description: 'Track any custom profile update or household finance follow-up.',
    reminderType: 'general',
    defaultPriority: 'normal',
    defaultEtaDays: 7,
    group: 'general',
    Icon: CheckSquare,
  },
];

function addDaysISO(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function resolveCategoryById(id?: GuidedTaskCategoryId): GuidedCategorySpec | null {
  if (!id) return null;
  return GUIDED_CATEGORIES.find((c) => c.id === id) ?? null;
}

export function TaskFormModal({
  open,
  onClose,
  editingTask,
  preset,
  onSaved,
}: TaskFormModalProps) {
  const { workspace, addReminder, updateReminder } = useHousehold();
  const isEdit = Boolean(editingTask);

  const initialCategory = useMemo((): GuidedCategorySpec | null => {
    if (isEdit) return null;
    if (preset?.categoryId) return resolveCategoryById(preset.categoryId);
    if (preset?.type === 'nominee_update') return resolveCategoryById('update_nominee');
    if (preset?.type === 'loan_paperwork') return resolveCategoryById('loan_paperwork');
    if (preset?.type === 'kyc_profile') return resolveCategoryById('investment_kyc');
    if (preset?.type === 'tax_filing') return resolveCategoryById('tax_paperwork');
    if (preset?.type === 'record_review') return resolveCategoryById('loan_check');
    return null;
  }, [isEdit, preset]);

  const [selectedCategory, setSelectedCategory] = useState<GuidedCategorySpec | null>(
    initialCategory
  );
  const [step, setStep] = useState<
    'category' | 'select_record' | 'select_document' | 'details'
  >(() => {
    if (isEdit) return 'details';
    if (initialCategory) {
      if (
        initialCategory.hasDocumentStep &&
        preset?.linkedEntityType === 'loan' &&
        preset.linkedEntityId
      ) {
        return 'select_document';
      }
      return initialCategory.pickerEntity ? 'select_record' : 'details';
    }
    return 'category';
  });
  const [selectedLoanIdForDocs, setSelectedLoanIdForDocs] = useState<string>(
    preset?.linkedEntityType === 'loan' && preset.linkedEntityId
      ? preset.linkedEntityId
      : ''
  );
  const [selectedChecklistKeys, setSelectedChecklistKeys] = useState<string[]>(
    editingTask?.checklistKeys ?? []
  );
  const [selectedDocSummary, setSelectedDocSummary] = useState<string>('');

  const [title, setTitle] = useState(
    editingTask?.title ?? preset?.title ?? initialCategory?.defaultTitle ?? ''
  );
  const [type, setType] = useState<ReminderType>(
    editingTask?.type ?? preset?.type ?? initialCategory?.reminderType ?? 'general'
  );
  const [priority, setPriority] = useState<TaskPriority>(
    editingTask?.priority ??
      preset?.priority ??
      initialCategory?.defaultPriority ??
      'normal'
  );
  const [dueDate, setDueDate] = useState(
    editingTask?.dueDate ??
      (initialCategory ? addDaysISO(initialCategory.defaultEtaDays) : '')
  );
  const [recurrence, setRecurrence] = useState<ReminderRecurrence>(
    editingTask?.recurrence ?? 'once'
  );
  const [assigneeMemberUid, setAssigneeMemberUid] = useState(
    editingTask?.assigneeMemberUid ?? ''
  );
  const [linkedRef, setLinkedRef] = useState(() => {
    const eType = editingTask?.linkedEntityType ?? preset?.linkedEntityType;
    const eId = editingTask?.linkedEntityId ?? preset?.linkedEntityId;
    return eType && eId ? `${eType}::${eId}` : '';
  });
  const [notes, setNotes] = useState(editingTask?.notes ?? '');
  const [error, setError] = useState('');
  const [pendingUpdatePayload, setPendingUpdatePayload] = useState<{
    title: string;
    type: ReminderType;
    priority: TaskPriority;
    dueDate: string;
    recurrence: ReminderRecurrence;
    assigneeMemberUid?: string;
    linkedEntityType?: LinkedEntityType;
    linkedEntityId?: string;
    notes?: string;
  } | null>(null);
  const [pendingChangeLines, setPendingChangeLines] = useState<string[]>([]);

  const { expiryWarningMonths } = workspace.household.settings;

  const policiesWithActiveNomineeTask = useMemo(() => {
    const ids = new Set<string>();
    for (const r of workspace.reminders) {
      if (
        r.status === 'open' &&
        r.type === 'nominee_update' &&
        r.linkedEntityType === 'insurance' &&
        r.linkedEntityId
      ) {
        ids.add(r.linkedEntityId);
      }
    }
    return ids;
  }, [workspace.reminders]);

  const totalActivePoliciesCount = useMemo(
    () => workspace.policies.filter((p) => p.status === 'active').length,
    [workspace.policies]
  );

  // Active policies sorted with missing-nominee / expiring policies surfaced first.
  // For "Update Nominee", omit policies that already have an open nominee update task.
  const activePolicies = useMemo(() => {
    const active = workspace.policies.filter((p) => {
      if (p.status !== 'active') return false;
      if (
        selectedCategory?.id === 'update_nominee' &&
        policiesWithActiveNomineeTask.has(p.id)
      ) {
        return false;
      }
      return true;
    });
    return [...active].sort((a, b) => {
      const aMissing =
        (a.nomineeDetails?.length ?? 0) === 0 && a.nominees.length === 0;
      const bMissing =
        (b.nomineeDetails?.length ?? 0) === 0 && b.nominees.length === 0;
      if (selectedCategory?.id === 'update_nominee' && aMissing !== bMissing) {
        return aMissing ? -1 : 1;
      }
      if (selectedCategory?.id === 'review_policy') {
        const aExp = isExpiringWithinMonths(a.expiryDate, expiryWarningMonths);
        const bExp = isExpiringWithinMonths(b.expiryDate, expiryWarningMonths);
        if (aExp !== bExp) return aExp ? -1 : 1;
      }
      return a.policyName.localeCompare(b.policyName);
    });
  }, [
    workspace.policies,
    selectedCategory?.id,
    expiryWarningMonths,
    policiesWithActiveNomineeTask,
  ]);

  const hiddenNomineePolicyCount =
    selectedCategory?.id === 'update_nominee'
      ? Math.max(0, totalActivePoliciesCount - activePolicies.length)
      : 0;

  const missingNomineePolicyCount = useMemo(
    () =>
      workspace.policies.filter(
        (p) =>
          p.status === 'active' &&
          !policiesWithActiveNomineeTask.has(p.id) &&
          (p.nomineeDetails?.length ?? 0) === 0 &&
          p.nominees.length === 0
      ).length,
    [workspace.policies, policiesWithActiveNomineeTask]
  );

  const expiringPolicyCount = useMemo(
    () =>
      workspace.policies.filter(
        (p) =>
          p.status === 'active' &&
          isExpiringWithinMonths(p.expiryDate, expiryWarningMonths)
      ).length,
    [workspace.policies, expiryWarningMonths]
  );

  const activeLoans = useMemo(
    () => workspace.loans.filter((l) => l.status === 'active'),
    [workspace.loans]
  );

  // Open loan paperwork tasks keyed by loanId -> Set of tracked checklist keys
  const openLoanDocKeysByLoan = useMemo(() => {
    const map = new Map<string, Set<string>>();
    for (const r of workspace.reminders) {
      if (
        r.status === 'open' &&
        r.linkedEntityType === 'loan' &&
        r.linkedEntityId &&
        r.checklistKeys &&
        r.checklistKeys.length > 0
      ) {
        const set = map.get(r.linkedEntityId) ?? new Set<string>();
        for (const key of r.checklistKeys) set.add(key);
        map.set(r.linkedEntityId, set);
      }
    }
    return map;
  }, [workspace.reminders]);

  // Resolve missing checklist documents per active loan
  const loanPaperworkInfos = useMemo(() => {
    return activeLoans.map((loan) => {
      const linkedDocs = workspace.documents.filter((d) =>
        d.links.some((lnk) => lnk.entityType === 'loan' && lnk.entityId === loan.id)
      );
      const checklist = resolveLoanDocumentChecklist(loan.type, linkedDocs);
      const allMissingSpecs = checklist.items
        .filter((item) => item.matchedDoc === null)
        .map((item) => item.spec);
      const openKeys = openLoanDocKeysByLoan.get(loan.id);
      const actionableMissingSpecs = allMissingSpecs.filter(
        (spec) => !openKeys?.has(spec.key)
      );
      const trackedMissingCount =
        allMissingSpecs.length - actionableMissingSpecs.length;
      return {
        loan,
        completedCount: checklist.completedCount,
        totalCount: checklist.totalCount,
        allMissingSpecs,
        actionableMissingSpecs,
        trackedMissingCount,
      };
    });
  }, [activeLoans, workspace.documents, openLoanDocKeysByLoan]);

  const totalActionableMissingLoanDocs = useMemo(
    () =>
      loanPaperworkInfos.reduce(
        (sum, info) => sum + info.actionableMissingSpecs.length,
        0
      ),
    [loanPaperworkInfos]
  );

  // For "Loan Account Paperwork", hide loans where missing docs exist and ALL of them already have open tasks,
  // and surface loans with actionable missing docs first.
  const paperworkSelectableLoans = useMemo(() => {
    return loanPaperworkInfos
      .filter(
        (info) =>
          !(
            info.allMissingSpecs.length > 0 &&
            info.actionableMissingSpecs.length === 0
          )
      )
      .sort((a, b) => {
        if (a.actionableMissingSpecs.length !== b.actionableMissingSpecs.length) {
          return b.actionableMissingSpecs.length - a.actionableMissingSpecs.length;
        }
        return a.loan.name.localeCompare(b.loan.name);
      });
  }, [loanPaperworkInfos]);

  const hiddenPaperworkLoanCount =
    selectedCategory?.id === 'loan_paperwork'
      ? Math.max(0, loanPaperworkInfos.length - paperworkSelectableLoans.length)
      : 0;

  const selectedLoanPaperworkInfo = useMemo(
    () =>
      loanPaperworkInfos.find((info) => info.loan.id === selectedLoanIdForDocs) ??
      null,
    [loanPaperworkInfos, selectedLoanIdForDocs]
  );

  const activeInvestments = useMemo(
    () => workspace.investments.filter((i) => i.status === 'active'),
    [workspace.investments]
  );

  const handleChooseCategory = (cat: GuidedCategorySpec) => {
    setError('');
    setSelectedCategory(cat);
    setType(cat.reminderType);
    setPriority(cat.defaultPriority);
    setDueDate(addDaysISO(cat.defaultEtaDays));
    setLinkedRef('');
    setSelectedLoanIdForDocs('');
    setSelectedChecklistKeys([]);
    setSelectedDocSummary('');
    setNotes('');
    if (cat.pickerEntity) {
      setTitle('');
      setStep('select_record');
    } else {
      setTitle(cat.defaultTitle ?? '');
      setStep('details');
    }
  };

  const handleSelectPolicy = (pol: InsurancePolicy) => {
    const hasNominee =
      (pol.nomineeDetails?.length ?? 0) > 0 || pol.nominees.length > 0;
    const nomineeSummary =
      pol.nomineeDetails && pol.nomineeDetails.length > 0
        ? pol.nomineeDetails.map((n) => `${n.name} (${n.sharePercent}%)`).join(', ')
        : pol.nominees.join(', ');

    if (selectedCategory?.id === 'update_nominee') {
      setTitle(`Update nominee for ${pol.policyName}`);
      setPriority(hasNominee ? 'normal' : 'high');
      setNotes(
        hasNominee
          ? `Provider: ${pol.provider} · Current nominee(s): ${nomineeSummary}.`
          : `Provider: ${pol.provider} · Currently missing nominee details.`
      );
    } else {
      setTitle(`Review ${pol.policyName}`);
      const expiring = isExpiringWithinMonths(pol.expiryDate, expiryWarningMonths);
      setPriority(expiring ? 'high' : 'normal');
      setNotes(
        `Provider: ${pol.provider} · Cover expires ${formatDate(pol.expiryDate)}.`
      );
    }
    setLinkedRef(`insurance::${pol.id}`);
    setStep('details');
  };

  const handleSelectLoan = (loan: Loan) => {
    if (selectedCategory?.id === 'loan_paperwork') {
      setSelectedLoanIdForDocs(loan.id);
      setLinkedRef(`loan::${loan.id}`);
      setSelectedChecklistKeys([]);
      setSelectedDocSummary('');
      setStep('select_document');
      return;
    }
    setTitle(`Check balance & statement for ${loan.name}`);
    setPriority('normal');
    setNotes(`Lender: ${loan.lender} · Last updated ${formatDate(loan.lastBalanceUpdateDate)}.`);
    setLinkedRef(`loan::${loan.id}`);
    setStep('details');
  };

  const handleSelectMissingLoanDoc = (loan: Loan, spec: LoanMustHaveDocSpec) => {
    setTitle(`Collect ${spec.label} for ${loan.name}`);
    setPriority(HIGH_PRIORITY_LOAN_DOC_KEYS.has(spec.key) ? 'high' : 'normal');
    setNotes(
      `Lender: ${loan.lender} · Missing document: ${spec.label} (${spec.hint}).`
    );
    setLinkedRef(`loan::${loan.id}`);
    setSelectedChecklistKeys([spec.key]);
    setSelectedDocSummary(spec.label);
    setStep('details');
  };

  const handleBundleAllMissingLoanDocs = (
    loan: Loan,
    specs: readonly LoanMustHaveDocSpec[]
  ) => {
    if (specs.length === 0) return;
    if (specs.length === 1) {
      handleSelectMissingLoanDoc(loan, specs[0]);
      return;
    }
    setTitle(`Collect ${specs.length} missing documents for ${loan.name}`);
    setPriority('high');
    setNotes(
      `Lender: ${loan.lender}\nMissing documents to collect:\n${specs
        .map((s) => `• ${s.label} — ${s.hint}`)
        .join('\n')}`
    );
    setLinkedRef(`loan::${loan.id}`);
    setSelectedChecklistKeys(specs.map((s) => s.key));
    setSelectedDocSummary(`${specs.length} missing documents`);
    setStep('details');
  };

  const handleOtherLoanDocument = (loan: Loan) => {
    setTitle(`Collect paperwork for ${loan.name}`);
    setPriority('normal');
    setNotes(`Lender: ${loan.lender}.`);
    setLinkedRef(`loan::${loan.id}`);
    setSelectedChecklistKeys([]);
    setSelectedDocSummary('');
    setStep('details');
  };

  const handleSelectInvestment = (inv: Investment) => {
    const label = inv.stock ? `${inv.stock.symbol} (${inv.name})` : inv.name;
    setTitle(`Update KYC / nominee for ${label}`);
    setPriority('normal');
    setNotes(
      `Platform: ${inv.provider}${
        inv.nomineeNotes ? ` · Nominee: ${inv.nomineeNotes}` : ' · Nominee not recorded yet.'
      }`
    );
    setLinkedRef(`investment::${inv.id}`);
    setStep('details');
  };

  const handleSkipRecordSelection = () => {
    if (selectedCategory?.id === 'update_nominee') {
      setTitle('Update nominee details');
    } else if (selectedCategory?.id === 'loan_paperwork') {
      setTitle('Collect missing loan paperwork');
    } else if (selectedCategory?.id === 'review_policy') {
      setTitle('Review insurance policy');
    } else if (selectedCategory?.id === 'loan_check') {
      setTitle('Check loan balance & statement');
    } else if (selectedCategory?.id === 'investment_kyc') {
      setTitle('Update KYC / nominee on investment account');
    }
    setLinkedRef('');
    setSelectedLoanIdForDocs('');
    setSelectedChecklistKeys([]);
    setSelectedDocSummary('');
    setStep('details');
  };

  const linkedEntityLabel = useMemo(() => {
    if (!linkedRef) return null;
    const [eType, eId] = linkedRef.split('::');
    if (eType === 'insurance') {
      return workspace.policies.find((p) => p.id === eId)?.policyName ?? null;
    }
    if (eType === 'loan') {
      return workspace.loans.find((l) => l.id === eId)?.name ?? null;
    }
    if (eType === 'investment') {
      const inv = workspace.investments.find((i) => i.id === eId);
      return inv ? (inv.stock ? `${inv.stock.symbol} · ${inv.name}` : inv.name) : null;
    }
    return null;
  }, [linkedRef, workspace.policies, workspace.loans, workspace.investments]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (!title.trim()) {
      setError('Please enter a short task title.');
      return;
    }
    if (dueDate.trim() !== '' && !isValidISODate(dueDate)) {
      setError('Please pick a valid ETA date, or choose No ETA.');
      return;
    }

    let linkedEntityType: LinkedEntityType | undefined;
    let linkedEntityId: string | undefined;
    if (linkedRef) {
      const [eType, eId] = linkedRef.split('::');
      linkedEntityType = eType as LinkedEntityType;
      linkedEntityId = eId;
    }

    const payload = {
      title: title.trim(),
      type,
      priority,
      dueDate: dueDate.trim(),
      recurrence,
      assigneeMemberUid: assigneeMemberUid || undefined,
      linkedEntityType,
      linkedEntityId,
      ...(selectedChecklistKeys.length > 0 && linkedEntityType === 'loan'
        ? { checklistKeys: selectedChecklistKeys }
        : {}),
      notes: notes.trim() || undefined,
    };

    if (editingTask) {
      const changes = describeTaskChanges(
        editingTask,
        { ...editingTask, ...payload },
        workspace
      );
      if (changes.length === 0) {
        onClose();
        return;
      }
      setPendingChangeLines(changes);
      setPendingUpdatePayload(payload);
      return;
    }

    const created = addReminder(payload);
    onSaved?.(created.id);
    onClose();
  };

  const handleConfirmUpdate = () => {
    if (!editingTask || !pendingUpdatePayload) return;
    updateReminder(editingTask.id, pendingUpdatePayload);
    onSaved?.(editingTask.id);
    setPendingUpdatePayload(null);
    setPendingChangeLines([]);
    onClose();
  };

  const modalTitle = isEdit
    ? 'Edit Task'
    : step === 'category'
      ? 'Add a Task'
      : step === 'select_record'
        ? selectedCategory?.id === 'update_nominee'
          ? 'Select Insurance Policy'
          : selectedCategory?.id === 'loan_paperwork'
            ? 'Select Loan Account'
            : selectedCategory?.id === 'review_policy'
              ? 'Select Policy to Review'
              : selectedCategory?.id === 'loan_check'
                ? 'Select Loan'
                : 'Select Investment'
        : step === 'select_document'
          ? 'Select Missing Document'
          : 'Task Details & ETA';

  const modalSubtitle = isEdit
    ? 'Update task details, ETA, priority, or linked record'
    : step === 'category'
      ? 'Choose a built-in workflow for pre-filled details, or create a general task'
      : step === 'select_record'
        ? selectedCategory?.id === 'loan_paperwork'
          ? 'Pick a loan account to view its missing paperwork checklist'
          : 'Pick an existing household record to pre-fill this task automatically'
        : step === 'select_document'
          ? selectedLoanPaperworkInfo
            ? `Missing checklist documents for ${selectedLoanPaperworkInfo.loan.name}`
            : 'Pick a missing loan document to create a follow-up task for'
          : 'Review pre-filled details and set an ETA to track progress';

  const hasRecordStep = Boolean(selectedCategory?.pickerEntity);
  const hasDocumentStep = Boolean(selectedCategory?.hasDocumentStep);

  const etaPresets = [
    { label: 'Tomorrow', value: addDaysISO(1) },
    { label: '+3 days', value: addDaysISO(3) },
    { label: '+1 week', value: addDaysISO(7) },
    { label: '+2 weeks', value: addDaysISO(14) },
    { label: '+1 month', value: addDaysISO(30) },
    { label: 'No ETA', value: '' },
  ];

  const builtinCategories = GUIDED_CATEGORIES.filter((c) => c.group === 'builtin');
  const generalCategories = GUIDED_CATEGORIES.filter((c) => c.group === 'general');

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={modalTitle}
      subtitle={modalSubtitle}
      size="md"
      footer={
        step === 'details' ? (
          <>
            {!isEdit ? (
              <Button
                variant="secondary"
                type="button"
                onClick={() =>
                  setStep(
                    hasDocumentStep && selectedLoanIdForDocs
                      ? 'select_document'
                      : hasRecordStep
                        ? 'select_record'
                        : 'category'
                  )
                }
              >
                <ArrowLeft size={14} /> Back
              </Button>
            ) : (
              <Button variant="secondary" type="button" onClick={onClose}>
                Cancel
              </Button>
            )}
            <Button variant="primary" type="submit" form="task-form">
              {isEdit ? 'Save Changes' : 'Create Task'}
            </Button>
          </>
        ) : step === 'select_document' ? (
          <>
            <Button
              variant="secondary"
              type="button"
              onClick={() => setStep('select_record')}
            >
              <ArrowLeft size={14} /> Loans
            </Button>
            {selectedLoanPaperworkInfo ? (
              <Button
                variant="ghost"
                type="button"
                onClick={() => handleOtherLoanDocument(selectedLoanPaperworkInfo.loan)}
              >
                Other document →
              </Button>
            ) : null}
          </>
        ) : step === 'select_record' ? (
          <>
            <Button
              variant="secondary"
              type="button"
              onClick={() => setStep('category')}
            >
              <ArrowLeft size={14} /> Categories
            </Button>
            <Button
              variant="ghost"
              type="button"
              onClick={handleSkipRecordSelection}
            >
              Continue without linking →
            </Button>
          </>
        ) : (
          <Button variant="secondary" type="button" onClick={onClose}>
            Cancel
          </Button>
        )
      }
    >
      {/* Multi-step Indicator (Create mode only) */}
      {!isEdit ? (
        <div className="task-stepper" aria-label="Task creation progress">
          <span
            className={`task-step-pill ${
              step === 'category' ? 'active' : 'done'
            }`}
          >
            <span className="task-step-num">
              {step === 'category' ? '1' : <Check size={10} strokeWidth={3} />}
            </span>
            Category
          </span>

          {hasRecordStep || step === 'category' ? (
            <span
              className={`task-step-pill ${
                step === 'select_record'
                  ? 'active'
                  : (step === 'select_document' || step === 'details') &&
                      hasRecordStep
                    ? 'done'
                    : ''
              }`.trim()}
            >
              <span className="task-step-num">
                {(step === 'select_document' || step === 'details') &&
                hasRecordStep ? (
                  <Check size={10} strokeWidth={3} />
                ) : (
                  '2'
                )}
              </span>
              {hasDocumentStep ? 'Select loan' : 'Select record'}
            </span>
          ) : null}

          {hasDocumentStep ? (
            <span
              className={`task-step-pill ${
                step === 'select_document'
                  ? 'active'
                  : step === 'details'
                    ? 'done'
                    : ''
              }`.trim()}
            >
              <span className="task-step-num">
                {step === 'details' ? <Check size={10} strokeWidth={3} /> : '3'}
              </span>
              Missing docs
            </span>
          ) : null}

          <span className={`task-step-pill ${step === 'details' ? 'active' : ''}`}>
            <span className="task-step-num">
              {hasDocumentStep
                ? '4'
                : hasRecordStep || step === 'category'
                  ? '3'
                  : '2'}
            </span>
            Details &amp; ETA
          </span>
        </div>
      ) : null}

      {/* STEP 1: Choose Built-in Category or General */}
      {step === 'category' ? (
        <div className="stack-md">
          <div>
            <span className="task-step-section-label">Built-in workflows</span>
            <div className="task-category-grid">
              {builtinCategories.map((cat) => {
                const Icon = cat.Icon;
                const badgeText =
                  cat.id === 'update_nominee' && missingNomineePolicyCount > 0
                    ? `${missingNomineePolicyCount} missing`
                    : cat.id === 'loan_paperwork' && totalActionableMissingLoanDocs > 0
                      ? `${totalActionableMissingLoanDocs} missing`
                      : cat.id === 'review_policy' && expiringPolicyCount > 0
                        ? `${expiringPolicyCount} expiring`
                        : null;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    className={`task-category-card ${
                      cat.featured ? 'is-featured' : ''
                    }`.trim()}
                    onClick={() => handleChooseCategory(cat)}
                  >
                    <div className="task-category-head">
                      <span className="task-category-icon" aria-hidden="true">
                        <Icon size={17} />
                      </span>
                      {badgeText ? (
                        <Badge tone="warn">{badgeText}</Badge>
                      ) : (
                        <ChevronRight size={15} className="text-muted" />
                      )}
                    </div>
                    <div>
                      <div className="task-category-title">{cat.title}</div>
                      <div className="task-category-desc">{cat.description}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <span className="task-step-section-label">Other</span>
            <div className="stack-xs">
              {generalCategories.map((cat) => {
                const Icon = cat.Icon;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    className="task-category-card"
                    style={{ flexDirection: 'row', alignItems: 'center' }}
                    onClick={() => handleChooseCategory(cat)}
                  >
                    <span className="task-category-icon is-neutral" aria-hidden="true">
                      <Icon size={17} />
                    </span>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div className="task-category-title">{cat.title}</div>
                      <div className="task-category-desc">{cat.description}</div>
                    </div>
                    <ChevronRight size={16} className="text-muted" />
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      ) : null}

      {/* STEP 2: Pick Existing Insurance Policy / Loan / Investment */}
      {step === 'select_record' && selectedCategory ? (
        <div className="stack-sm">
          {selectedCategory.pickerEntity === 'insurance' ? (
            activePolicies.length === 0 ? (
              <div className="text-muted" style={{ padding: '16px 4px', fontSize: '0.86rem' }}>
                {hiddenNomineePolicyCount > 0
                  ? 'All active insurance policies already have an open nominee update task.'
                  : 'No active insurance policies added yet.'}{' '}
                Click <strong>Continue without linking</strong> below if you still want
                to add a task.
              </div>
            ) : (
              <>
                <div className="task-record-list">
                  {activePolicies.map((pol) => {
                    const hasNominee =
                      (pol.nomineeDetails?.length ?? 0) > 0 || pol.nominees.length > 0;
                    const nomineeText =
                      pol.nomineeDetails && pol.nomineeDetails.length > 0
                        ? pol.nomineeDetails
                            .map((n) => `${n.name} (${n.sharePercent}%)`)
                            .join(', ')
                        : pol.nominees.join(', ');
                    const highlight =
                      selectedCategory.id === 'update_nominee' && !hasNominee;
                    return (
                      <button
                        key={pol.id}
                        type="button"
                        className={`task-record-option ${
                          highlight ? 'is-highlight' : ''
                        }`.trim()}
                        onClick={() => handleSelectPolicy(pol)}
                      >
                        <div className="task-record-left">
                          <InstitutionMark name={pol.provider} size="sm" />
                          <div style={{ minWidth: 0 }}>
                            <div className="task-record-title">{pol.policyName}</div>
                            <div className="task-record-sub">
                              {pol.provider} · Cover {formatINR(pol.sumAssured, true)}
                            </div>
                            <div className="task-record-meta">
                              {!hasNominee ? (
                                <Badge tone="danger">
                                  <AlertTriangle size={10} /> Missing nominee
                                </Badge>
                              ) : (
                                <Badge tone="active">
                                  <ShieldCheck size={10} /> {nomineeText}
                                </Badge>
                              )}
                              {pol.isEmployerProvided ? (
                                <Badge tone="employer">Employer</Badge>
                              ) : null}
                            </div>
                          </div>
                        </div>
                        <ChevronRight size={16} className="text-muted" />
                      </button>
                    );
                  })}
                </div>
                {hiddenNomineePolicyCount > 0 ? (
                  <p className="text-muted" style={{ fontSize: '0.75rem', paddingTop: 2 }}>
                    Hiding {hiddenNomineePolicyCount}{' '}
                    {hiddenNomineePolicyCount === 1 ? 'policy that already has' : 'policies that already have'}{' '}
                    an open nominee update task.
                  </p>
                ) : null}
              </>
            )
          ) : selectedCategory.pickerEntity === 'loan' ? (
            selectedCategory.id === 'loan_paperwork' ? (
              paperworkSelectableLoans.length === 0 ? (
                <div className="text-muted" style={{ padding: '16px 4px', fontSize: '0.86rem' }}>
                  {hiddenPaperworkLoanCount > 0
                    ? 'All active loans with missing documents already have open paperwork tasks.'
                    : 'No active loans recorded yet.'}{' '}
                  Click <strong>Continue without linking</strong> below if you still want
                  to add a task.
                </div>
              ) : (
                <>
                  <div className="task-record-list">
                    {paperworkSelectableLoans.map((info) => {
                      const missingCount = info.actionableMissingSpecs.length;
                      return (
                        <button
                          key={info.loan.id}
                          type="button"
                          className={`task-record-option ${
                            missingCount > 0 ? 'is-highlight' : ''
                          }`.trim()}
                          onClick={() => handleSelectLoan(info.loan)}
                        >
                          <div className="task-record-left">
                            <InstitutionMark name={info.loan.lender} size="sm" />
                            <div style={{ minWidth: 0 }}>
                              <div className="task-record-title">{info.loan.name}</div>
                              <div className="task-record-sub">
                                {info.loan.lender} · Balance{' '}
                                {formatINR(info.loan.outstandingPrincipal, true)}
                              </div>
                              <div className="task-record-meta">
                                {missingCount > 0 ? (
                                  <Badge tone="danger">
                                    <AlertTriangle size={10} /> {missingCount}{' '}
                                    {missingCount === 1 ? 'missing doc' : 'missing docs'}
                                  </Badge>
                                ) : (
                                  <Badge tone="active">
                                    <Check size={10} /> All checklist docs uploaded
                                  </Badge>
                                )}
                                <Badge tone="neutral">
                                  {info.completedCount}/{info.totalCount} uploaded
                                </Badge>
                                {info.trackedMissingCount > 0 ? (
                                  <Badge tone="stale">
                                    {info.trackedMissingCount} already tracked
                                  </Badge>
                                ) : null}
                              </div>
                            </div>
                          </div>
                          <ChevronRight size={16} className="text-muted" />
                        </button>
                      );
                    })}
                  </div>
                  {hiddenPaperworkLoanCount > 0 ? (
                    <p className="text-muted" style={{ fontSize: '0.75rem', paddingTop: 2 }}>
                      Hiding {hiddenPaperworkLoanCount}{' '}
                      {hiddenPaperworkLoanCount === 1 ? 'loan whose' : 'loans whose'}{' '}
                      missing documents already have open tasks.
                    </p>
                  ) : null}
                </>
              )
            ) : activeLoans.length === 0 ? (
              <div className="text-muted" style={{ padding: '16px 4px', fontSize: '0.86rem' }}>
                No active loans recorded yet. Click{' '}
                <strong>Continue without linking</strong> below to proceed.
              </div>
            ) : (
              <div className="task-record-list">
                {activeLoans.map((loan) => (
                  <button
                    key={loan.id}
                    type="button"
                    className="task-record-option"
                    onClick={() => handleSelectLoan(loan)}
                  >
                    <div className="task-record-left">
                      <InstitutionMark name={loan.lender} size="sm" />
                      <div style={{ minWidth: 0 }}>
                        <div className="task-record-title">{loan.name}</div>
                        <div className="task-record-sub">
                          {loan.lender} · Balance{' '}
                          {formatINR(loan.outstandingPrincipal, true)} · EMI{' '}
                          {formatINR(loan.emi)}
                        </div>
                      </div>
                    </div>
                    <ChevronRight size={16} className="text-muted" />
                  </button>
                ))}
              </div>
            )
          ) : activeInvestments.length === 0 ? (
            <div className="text-muted" style={{ padding: '16px 4px', fontSize: '0.86rem' }}>
              No active investments recorded yet. Click{' '}
              <strong>Continue without linking</strong> below to proceed.
            </div>
          ) : (
            <div className="task-record-list">
              {activeInvestments.map((inv) => (
                <button
                  key={inv.id}
                  type="button"
                  className="task-record-option"
                  onClick={() => handleSelectInvestment(inv)}
                >
                  <div className="task-record-left">
                    <span className="task-category-icon" aria-hidden="true">
                      <TrendingUp size={15} />
                    </span>
                    <div style={{ minWidth: 0 }}>
                      <div className="task-record-title">
                        {inv.stock ? `${inv.stock.symbol} · ${inv.name}` : inv.name}
                      </div>
                      <div className="task-record-sub">
                        {ASSET_CLASS_LABELS[inv.assetClass]} · {inv.provider}
                      </div>
                      {inv.nomineeNotes ? (
                        <div className="task-record-meta">
                          <Badge tone="neutral">Nominee: {inv.nomineeNotes}</Badge>
                        </div>
                      ) : null}
                    </div>
                  </div>
                  <ChevronRight size={16} className="text-muted" />
                </button>
              ))}
            </div>
          )}
        </div>
      ) : null}

      {/* STEP 3 (Loan Paperwork): Pick Missing Document for Selected Loan */}
      {step === 'select_document' && selectedLoanPaperworkInfo ? (
        <div className="stack-sm">
          <div className="task-context-banner">
            <span>
              <strong>{selectedLoanPaperworkInfo.loan.name}</strong> ·{' '}
              {selectedLoanPaperworkInfo.completedCount}/
              {selectedLoanPaperworkInfo.totalCount} checklist docs uploaded
            </span>
            <button
              type="button"
              className="task-context-change-btn"
              onClick={() => setStep('select_record')}
            >
              Change loan
            </button>
          </div>

          {selectedLoanPaperworkInfo.actionableMissingSpecs.length === 0 ? (
            <div className="text-muted" style={{ padding: '14px 4px', fontSize: '0.86rem' }}>
              {selectedLoanPaperworkInfo.trackedMissingCount > 0
                ? 'All missing checklist documents for this loan already have open tasks.'
                : 'Every checklist document for this loan is already uploaded.'}{' '}
              Click <strong>Other document</strong> below to create a custom paperwork
              task for this loan.
            </div>
          ) : (
            <>
              <div className="task-record-list">
                {selectedLoanPaperworkInfo.actionableMissingSpecs.map((spec) => (
                  <button
                    key={spec.key}
                    type="button"
                    className="task-record-option is-highlight"
                    onClick={() =>
                      handleSelectMissingLoanDoc(selectedLoanPaperworkInfo.loan, spec)
                    }
                  >
                    <div className="task-record-left">
                      <span className="task-doc-icon-badge" aria-hidden="true">
                        <FileText size={15} />
                      </span>
                      <div style={{ minWidth: 0 }}>
                        <div className="task-record-title">{spec.label}</div>
                        <div className="task-record-sub">{spec.hint}</div>
                        <div className="task-record-meta">
                          <Badge tone="danger">Missing</Badge>
                          {spec.trackByFinancialYear ? (
                            <Badge tone="neutral">Per FY</Badge>
                          ) : null}
                        </div>
                      </div>
                    </div>
                    <ChevronRight size={16} className="text-muted" />
                  </button>
                ))}
              </div>

              {selectedLoanPaperworkInfo.actionableMissingSpecs.length >= 2 ? (
                <button
                  type="button"
                  className="task-bundle-docs-btn"
                  onClick={() =>
                    handleBundleAllMissingLoanDocs(
                      selectedLoanPaperworkInfo.loan,
                      selectedLoanPaperworkInfo.actionableMissingSpecs
                    )
                  }
                >
                  <span className="flex-row" style={{ gap: 8 }}>
                    <Layers size={15} aria-hidden="true" />
                    Collect all {selectedLoanPaperworkInfo.actionableMissingSpecs.length}{' '}
                    missing documents in one task
                  </span>
                  <ChevronRight size={15} aria-hidden="true" />
                </button>
              ) : null}
            </>
          )}

          {selectedLoanPaperworkInfo.trackedMissingCount > 0 ? (
            <p className="text-muted" style={{ fontSize: '0.75rem', paddingTop: 2 }}>
              Hiding {selectedLoanPaperworkInfo.trackedMissingCount}{' '}
              {selectedLoanPaperworkInfo.trackedMissingCount === 1
                ? 'document that already has'
                : 'documents that already have'}{' '}
              an open task for this loan.
            </p>
          ) : null}
        </div>
      ) : null}

      {/* FINAL STEP: Pre-populated Task Details, ETA & Assignee */}
      {step === 'details' ? (
        <form id="task-form" className="form-stack" onSubmit={handleSubmit} noValidate>
          {!isEdit && selectedCategory ? (
            <div className="task-context-banner">
              <span>
                <strong>{selectedCategory.title}</strong>
                {linkedEntityLabel ? ` · ${linkedEntityLabel}` : ''}
                {selectedDocSummary ? ` · ${selectedDocSummary}` : ''}
              </span>
              <button
                type="button"
                className="task-context-change-btn"
                onClick={() =>
                  setStep(
                    hasDocumentStep && selectedLoanIdForDocs
                      ? 'select_document'
                      : hasRecordStep
                        ? 'select_record'
                        : 'category'
                  )
                }
              >
                Change
              </button>
            </div>
          ) : null}

          <TextField
            id="task-title"
            label="Task title"
            required
            placeholder="e.g. Update nominee for HDFC ERGO Optima Secure"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />

          {/* ETA (Target Completion Date) */}
          <div className="task-eta-box">
            <div className="flex-between flex-wrap" style={{ gap: 6 }}>
              <span className="field-label flex-row" style={{ gap: 5 }}>
                <CalendarClock size={14} className="text-positive" />
                Target ETA
              </span>
              <span className="text-muted" style={{ fontSize: '0.73rem' }}>
                {dueDate ? formatDate(dueDate) : 'No fixed deadline'}
              </span>
            </div>

            <div className="task-date-shortcuts">
              {etaPresets.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  className={`task-date-chip ${dueDate === p.value ? 'active' : ''}`.trim()}
                  onClick={() => setDueDate(p.value)}
                >
                  {p.label}
                </button>
              ))}
            </div>

            <TextField
              id="task-due"
              label="Or pick a specific ETA date"
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
            />
          </div>

          <div className="form-grid-2">
            <div className="stack-xs">
              <span className="field-label">Priority</span>
              <div className="task-priority-pills" role="group" aria-label="Task priority">
                {(['high', 'normal', 'low'] as const).map((p) => (
                  <button
                    key={p}
                    type="button"
                    className={`task-priority-pill is-${p} ${
                      priority === p ? 'active' : ''
                    }`.trim()}
                    onClick={() => setPriority(p)}
                  >
                    {TASK_PRIORITY_LABELS[p]}
                  </button>
                ))}
              </div>
            </div>

            <SelectField
              id="task-recurrence"
              label="Repeat"
              value={recurrence}
              onChange={(e) => setRecurrence(e.target.value as ReminderRecurrence)}
            >
              {(Object.keys(REMINDER_RECURRENCE_LABELS) as ReminderRecurrence[]).map(
                (key) => (
                  <option key={key} value={key}>
                    {REMINDER_RECURRENCE_LABELS[key]}
                  </option>
                )
              )}
            </SelectField>
          </div>

          {workspace.members.length > 0 ? (
            <div className="stack-xs">
              <span className="field-label">Assign to</span>
              <div className="task-assignee-row">
                <button
                  type="button"
                  className={`task-assignee-chip ${
                    assigneeMemberUid === '' ? 'active' : ''
                  }`.trim()}
                  onClick={() => setAssigneeMemberUid('')}
                >
                  Anyone
                </button>
                {workspace.members.map((m) => (
                  <button
                    key={m.uid}
                    type="button"
                    className={`task-assignee-chip ${
                      assigneeMemberUid === m.uid ? 'active' : ''
                    }`.trim()}
                    onClick={() => setAssigneeMemberUid(m.uid)}
                  >
                    {m.displayName}
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          {isEdit || !hasRecordStep ? (
            <div className="form-grid-2">
              <SelectField
                id="task-type"
                label="Category"
                value={type}
                onChange={(e) => setType(e.target.value as ReminderType)}
              >
                {(Object.keys(REMINDER_TYPE_LABELS) as ReminderType[]).map((key) => (
                  <option key={key} value={key}>
                    {REMINDER_TYPE_LABELS[key]}
                  </option>
                ))}
              </SelectField>

              <SelectField
                id="task-link"
                label="Linked record (optional)"
                value={linkedRef}
                onChange={(e) => setLinkedRef(e.target.value)}
              >
                <option value="">General / Profile</option>
                {workspace.policies.length > 0 ? (
                  <optgroup label="Insurance Policies">
                    {workspace.policies.map((p) => (
                      <option key={p.id} value={`insurance::${p.id}`}>
                        {p.policyName}
                      </option>
                    ))}
                  </optgroup>
                ) : null}
                {workspace.loans.length > 0 ? (
                  <optgroup label="Loans">
                    {workspace.loans.map((l) => (
                      <option key={l.id} value={`loan::${l.id}`}>
                        {l.name}
                      </option>
                    ))}
                  </optgroup>
                ) : null}
                {workspace.investments.length > 0 ? (
                  <optgroup label="Investments">
                    {workspace.investments.map((i) => (
                      <option key={i.id} value={`investment::${i.id}`}>
                        {i.stock ? `${i.stock.symbol} · ${i.name}` : i.name}
                      </option>
                    ))}
                  </optgroup>
                ) : null}
              </SelectField>
            </div>
          ) : null}

          <TextAreaField
            id="task-notes"
            label="Details / initial notes (optional)"
            placeholder="Steps, portal name, or details to remember..."
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            warning={
              containsSensitiveCredentialHint(notes)
                ? 'Never store passwords, PINs, or OTPs inside task notes.'
                : undefined
            }
          />

          {error ? (
            <span className="field-error" role="alert">
              {error}
            </span>
          ) : null}
        </form>
      ) : null}

      <ConfirmDialog
        open={Boolean(pendingUpdatePayload)}
        onClose={() => {
          setPendingUpdatePayload(null);
          setPendingChangeLines([]);
        }}
        onConfirm={handleConfirmUpdate}
        title="Confirm task update?"
        description={
          pendingUpdatePayload
            ? `Save and log ${
                pendingChangeLines.length === 1 ? 'this change' : 'these changes'
              } on "${pendingUpdatePayload.title}": ${pendingChangeLines.join(' · ')}`
            : ''
        }
        confirmLabel="Save changes"
        tone="primary"
      />
    </Modal>
  );
}
