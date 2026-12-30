import type {
  HouseholdWorkspaceState,
  ReminderRecurrence,
  ReminderType,
  TaskPriority,
} from '../../types/finance';
import {
  daysUntil,
  formatDate,
  isExpiredDate,
  isExpiringWithinMonths,
  isStaleDate,
} from '../../utils/format';
import { resolvePolicyDocumentChecklist } from '../insurance/policyDocuments';
import { resolveLoanDocumentChecklist } from '../loans/loanDocuments';

export interface AnalyzedTaskDraft {
  title: string;
  type: ReminderType;
  priority: TaskPriority;
  dueDate: string;
  recurrence: ReminderRecurrence;
  linkedEntityType: 'loan' | 'insurance';
  linkedEntityId: string;
  checklistKeys?: string[];
  notes: string;
}

export interface AnalyzedTaskSuggestion {
  key: string;
  source: 'loan' | 'insurance';
  recordName: string;
  providerName: string;
  reasonLabel: string;
  reasonTone: 'danger' | 'warn' | 'neutral';
  task: AnalyzedTaskDraft;
}

export interface HouseholdAnalysisResult {
  suggestions: AnalyzedTaskSuggestion[];
  scannedLoansCount: number;
  scannedPoliciesCount: number;
  alreadyTrackedCount: number;
}

const HIGH_PRIORITY_LOAN_DOC_KEYS = new Set<string>([
  'property_lod',
  'sanction_letter',
  'loan_agreement',
  'rc_hypothecation',
  'gold_pledge',
]);

const HIGH_PRIORITY_POLICY_DOC_KEYS = new Set<string>(['policy_bond']);

function addDaysISO(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function priorityRank(priority: TaskPriority): number {
  if (priority === 'high') return 0;
  if (priority === 'normal') return 1;
  return 2;
}

function toneRank(tone: AnalyzedTaskSuggestion['reasonTone']): number {
  if (tone === 'danger') return 0;
  if (tone === 'warn') return 1;
  return 2;
}

/**
 * Scans all active loans and insurance policies for actionable gaps
 * (missing loan/policy checklist documents, missing nominees, expired or
 * expiring policies, missing claim contacts, and stale/flagged loans)
 * while deduplicating against existing open tasks.
 */
export function analyzeHouseholdTasks(
  workspace: HouseholdWorkspaceState
): HouseholdAnalysisResult {
  const suggestions: AnalyzedTaskSuggestion[] = [];
  let alreadyTrackedCount = 0;

  const { staleThresholdDays, expiryWarningMonths } = workspace.household.settings;
  const openReminders = workspace.reminders.filter((r) => r.status === 'open');

  // Pre-index existing open tasks for O(1) deduplication
  const openLoanDocKeys = new Map<string, Set<string>>();
  const openLoanReviewIds = new Set<string>();
  const openPolicyNomineeIds = new Set<string>();
  const openPolicyRenewalIds = new Set<string>();
  const openPolicyChecklistKeys = new Map<string, Set<string>>();

  for (const r of openReminders) {
    if (r.linkedEntityType === 'loan' && r.linkedEntityId) {
      if (r.checklistKeys && r.checklistKeys.length > 0) {
        const set = openLoanDocKeys.get(r.linkedEntityId) ?? new Set<string>();
        for (const k of r.checklistKeys) set.add(k);
        openLoanDocKeys.set(r.linkedEntityId, set);
      }
      if (r.type === 'record_review') {
        openLoanReviewIds.add(r.linkedEntityId);
      }
    }

    if (r.linkedEntityType === 'insurance' && r.linkedEntityId) {
      if (r.type === 'nominee_update') {
        openPolicyNomineeIds.add(r.linkedEntityId);
      }
      if (r.type === 'policy_expiry' || r.type === 'renewal') {
        openPolicyRenewalIds.add(r.linkedEntityId);
      }
      if (r.checklistKeys && r.checklistKeys.length > 0) {
        const set = openPolicyChecklistKeys.get(r.linkedEntityId) ?? new Set<string>();
        for (const k of r.checklistKeys) set.add(k);
        openPolicyChecklistKeys.set(r.linkedEntityId, set);
      }
    }
  }

  const eta3Days = addDaysISO(3);
  const eta7Days = addDaysISO(7);
  const eta14Days = addDaysISO(14);

  // 1. Analyze active loans
  const activeLoans = workspace.loans.filter((l) => l.status === 'active');
  for (const loan of activeLoans) {
    const linkedDocs = workspace.documents.filter((d) =>
      d.links.some((lnk) => lnk.entityType === 'loan' && lnk.entityId === loan.id)
    );
    const checklist = resolveLoanDocumentChecklist(loan.type, linkedDocs);
    const trackedDocKeys = openLoanDocKeys.get(loan.id);

    for (const item of checklist.items) {
      if (item.matchedDoc !== null) continue;
      if (trackedDocKeys?.has(item.spec.key)) {
        alreadyTrackedCount += 1;
        continue;
      }
      const isCoreDoc = HIGH_PRIORITY_LOAN_DOC_KEYS.has(item.spec.key);
      suggestions.push({
        key: `loan:${loan.id}:doc:${item.spec.key}`,
        source: 'loan',
        recordName: loan.name,
        providerName: loan.lender,
        reasonLabel: 'Missing loan doc',
        reasonTone: isCoreDoc ? 'danger' : 'warn',
        task: {
          title: `Collect ${item.spec.label} for ${loan.name}`,
          type: 'loan_paperwork',
          priority: isCoreDoc ? 'high' : 'normal',
          dueDate: eta14Days,
          recurrence: 'once',
          linkedEntityType: 'loan',
          linkedEntityId: loan.id,
          checklistKeys: [item.spec.key],
          notes: `Lender: ${loan.lender} · Missing document: ${item.spec.label} (${item.spec.hint}).`,
        },
      });
    }

    const isLoanStale = isStaleDate(loan.lastBalanceUpdateDate, staleThresholdDays);
    if (loan.flaggedForReview || isLoanStale) {
      if (openLoanReviewIds.has(loan.id)) {
        alreadyTrackedCount += 1;
      } else {
        suggestions.push({
          key: `loan:${loan.id}:review`,
          source: 'loan',
          recordName: loan.name,
          providerName: loan.lender,
          reasonLabel: loan.flaggedForReview ? 'Flagged for review' : 'Stale balance',
          reasonTone: 'warn',
          task: {
            title: `Update balance & statement for ${loan.name}`,
            type: 'record_review',
            priority: loan.flaggedForReview ? 'high' : 'normal',
            dueDate: eta7Days,
            recurrence: 'once',
            linkedEntityType: 'loan',
            linkedEntityId: loan.id,
            notes: `Lender: ${loan.lender} · Last balance update recorded on ${formatDate(
              loan.lastBalanceUpdateDate
            )}.`,
          },
        });
      }
    }
  }

  // 2. Analyze active insurance policies
  const activePolicies = workspace.policies.filter((p) => p.status === 'active');
  for (const policy of activePolicies) {
    const hasNominee =
      (policy.nomineeDetails?.length ?? 0) > 0 || policy.nominees.length > 0;

    // 2a. Missing nominee
    if (!hasNominee) {
      if (openPolicyNomineeIds.has(policy.id)) {
        alreadyTrackedCount += 1;
      } else {
        suggestions.push({
          key: `policy:${policy.id}:nominee`,
          source: 'insurance',
          recordName: policy.policyName,
          providerName: policy.provider,
          reasonLabel: 'Missing nominee',
          reasonTone: 'danger',
          task: {
            title: `Update nominee for ${policy.policyName}`,
            type: 'nominee_update',
            priority: 'high',
            dueDate: eta14Days,
            recurrence: 'once',
            linkedEntityType: 'insurance',
            linkedEntityId: policy.id,
            notes: `Provider: ${policy.provider} · Currently missing nominee details.`,
          },
        });
      }
    }

    // 2b. Expired or expiring policy
    const expired = isExpiredDate(policy.expiryDate);
    const expiringSoon =
      !expired && isExpiringWithinMonths(policy.expiryDate, expiryWarningMonths);
    if (expired || expiringSoon) {
      if (openPolicyRenewalIds.has(policy.id)) {
        alreadyTrackedCount += 1;
      } else {
        const remainingDays = policy.expiryDate ? daysUntil(policy.expiryDate) : 14;
        const dueDate = expired
          ? eta3Days
          : remainingDays >= 0 && remainingDays <= 14
            ? policy.expiryDate
            : eta14Days;
        suggestions.push({
          key: `policy:${policy.id}:expiry`,
          source: 'insurance',
          recordName: policy.policyName,
          providerName: policy.provider,
          reasonLabel: expired ? 'Expired policy' : 'Expiring soon',
          reasonTone: expired ? 'danger' : 'warn',
          task: {
            title: expired
              ? `Renew expired policy: ${policy.policyName}`
              : `Review & renew ${policy.policyName}`,
            type: 'policy_expiry',
            priority: expired || remainingDays <= 30 ? 'high' : 'normal',
            dueDate,
            recurrence: 'once',
            linkedEntityType: 'insurance',
            linkedEntityId: policy.id,
            notes: `Provider: ${policy.provider} · Cover ${
              expired ? 'expired' : 'expires'
            } ${formatDate(policy.expiryDate)}.`,
          },
        });
      }
    }

    const trackedPolicyKeys = openPolicyChecklistKeys.get(policy.id);

    // 2c. Missing claim contacts
    if (policy.claimContacts.length === 0) {
      if (trackedPolicyKeys?.has('claim_contacts')) {
        alreadyTrackedCount += 1;
      } else {
        suggestions.push({
          key: `policy:${policy.id}:claim_contacts`,
          source: 'insurance',
          recordName: policy.policyName,
          providerName: policy.provider,
          reasonLabel: 'No claim contact',
          reasonTone: 'warn',
          task: {
            title: `Add claim contact details for ${policy.policyName}`,
            type: 'record_review',
            priority: 'normal',
            dueDate: eta14Days,
            recurrence: 'once',
            linkedEntityType: 'insurance',
            linkedEntityId: policy.id,
            checklistKeys: ['claim_contacts'],
            notes: `Provider: ${policy.provider} · Add insurer/TPA claim phone or email so family has it handy in emergencies.`,
          },
        });
      }
    }

    // 2d. Missing policy checklist documents
    const linkedDocs = workspace.documents.filter((d) =>
      d.links.some((lnk) => lnk.entityType === 'insurance' && lnk.entityId === policy.id)
    );
    const policyChecklist = resolvePolicyDocumentChecklist(policy, linkedDocs);
    for (const item of policyChecklist.items) {
      if (item.matchedDoc !== null) continue;
      // Avoid suggesting nominee endorsement upload while nominee itself is still missing
      if (item.spec.key === 'nominee_endorsement' && !hasNominee) continue;
      if (trackedPolicyKeys?.has(item.spec.key)) {
        alreadyTrackedCount += 1;
        continue;
      }
      const isCorePolicyDoc = HIGH_PRIORITY_POLICY_DOC_KEYS.has(item.spec.key);
      suggestions.push({
        key: `policy:${policy.id}:doc:${item.spec.key}`,
        source: 'insurance',
        recordName: policy.policyName,
        providerName: policy.provider,
        reasonLabel: 'Missing policy doc',
        reasonTone: isCorePolicyDoc ? 'danger' : 'warn',
        task: {
          title: `Collect ${item.spec.label} for ${policy.policyName}`,
          type: 'record_review',
          priority: isCorePolicyDoc ? 'high' : 'normal',
          dueDate: eta14Days,
          recurrence: 'once',
          linkedEntityType: 'insurance',
          linkedEntityId: policy.id,
          checklistKeys: [item.spec.key],
          notes: `Provider: ${policy.provider} · Missing document: ${item.spec.label} (${item.spec.hint}).`,
        },
      });
    }
  }

  suggestions.sort((a, b) => {
    const pCmp = priorityRank(a.task.priority) - priorityRank(b.task.priority);
    if (pCmp !== 0) return pCmp;
    const tCmp = toneRank(a.reasonTone) - toneRank(b.reasonTone);
    if (tCmp !== 0) return tCmp;
    const rCmp = a.recordName.localeCompare(b.recordName);
    if (rCmp !== 0) return rCmp;
    return a.task.title.localeCompare(b.task.title);
  });

  return {
    suggestions,
    scannedLoansCount: activeLoans.length,
    scannedPoliciesCount: activePolicies.length,
    alreadyTrackedCount,
  };
}
