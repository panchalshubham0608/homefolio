import type {
  DocumentCategory,
  HouseholdDocument,
  InsurancePolicy,
  LifePlanSubType,
} from '../../types/finance';
import {
  extractShortDriveIdSuffix,
  resolveDocumentFinancialYear,
} from '../loans/loanDocuments';

export interface PolicyMustHaveDocSpec {
  key: string;
  label: string;
  hint: string;
  category: DocumentCategory;
  fallbackCategories?: DocumentCategory[];
  titlePattern?: RegExp;
  allowMultiple?: boolean;
  trackByFinancialYear?: boolean;
}

const LIFE_PURE_TERM_DOCS: readonly PolicyMustHaveDocSpec[] = [
  {
    key: 'policy_bond',
    label: 'Policy bond & schedule',
    hint: 'Signed life cover schedule, sum assured & rider terms',
    category: 'policy_document',
    fallbackCategories: ['policy_document'],
  },
  {
    key: 'premium_receipt',
    label: 'Premium & Section 80C receipts',
    hint: 'Annual premium payment receipts for tax filing (one per FY)',
    category: 'premium_receipt',
    fallbackCategories: ['premium_receipt'],
    titlePattern: /premium\s*receipt|80c|tax\s*receipt|renewal\s*receipt/i,
    allowMultiple: true,
    trackByFinancialYear: true,
  },
  {
    key: 'nominee_endorsement',
    label: 'Nominee / MWP endorsement',
    hint: 'Nominee acknowledgement or MWP Act addendum if endorsed',
    category: 'other',
    titlePattern: /nominee|mwp|endorsement|beneficiary/i,
  },
  {
    key: 'claim_guide',
    label: 'Claim form & instructions',
    hint: 'Insurer claim checklist & contact guide for family',
    category: 'claim_instructions',
    fallbackCategories: ['claim_instructions'],
  },
];

const LIFE_LOAN_LINKED_DOCS: readonly PolicyMustHaveDocSpec[] = [
  {
    key: 'policy_bond',
    label: 'Certificate of Insurance (COI)',
    hint: 'Master policy & individual Member ID cover certificate',
    category: 'policy_document',
    fallbackCategories: ['policy_document'],
  },
  {
    key: 'cover_schedule',
    label: 'Reducing cover schedule table',
    hint: 'Month-by-month or year-by-year sum assured schedule',
    category: 'other',
    titlePattern: /reducing|schedule|table|surrender|benefit\s*illustration/i,
  },
  {
    key: 'premium_receipt',
    label: 'Premium / loan debit receipt',
    hint: 'Single-premium receipt or annual payment proof (by FY)',
    category: 'premium_receipt',
    fallbackCategories: ['premium_receipt'],
    titlePattern: /premium\s*receipt|80c|payment\s*receipt/i,
    allowMultiple: true,
    trackByFinancialYear: true,
  },
  {
    key: 'claim_guide',
    label: 'Lender assignment & claim guide',
    hint: 'How lender settlement & surplus nominee payout work',
    category: 'claim_instructions',
    fallbackCategories: ['claim_instructions'],
  },
];

const LIFE_EMPLOYER_DOCS: readonly PolicyMustHaveDocSpec[] = [
  {
    key: 'policy_bond',
    label: 'Group life benefit summary / COI',
    hint: 'Employer GTL cover multiple & eligibility terms',
    category: 'policy_document',
    fallbackCategories: ['policy_document'],
  },
  {
    key: 'claim_guide',
    label: 'HR desk & claim instructions',
    hint: 'Who family should contact at the employer for a claim',
    category: 'claim_instructions',
    fallbackCategories: ['claim_instructions'],
  },
];

const HOME_INSURANCE_DOCS: readonly PolicyMustHaveDocSpec[] = [
  {
    key: 'policy_bond',
    label: 'Home policy schedule & certificate',
    hint: 'Structure & contents cover limits, perils & bank hypothecation',
    category: 'policy_document',
    fallbackCategories: ['policy_document'],
  },
  {
    key: 'valuation_inventory',
    label: 'Property valuation / contents inventory',
    hint: 'Reconstruction estimate or itemized home contents schedule',
    category: 'other',
    titlePattern: /valuation|inventory|contents|structure|carpet|schedule/i,
  },
  {
    key: 'premium_receipt',
    label: 'Premium payment receipts',
    hint: 'Single-premium or annual renewal receipts (by FY)',
    category: 'premium_receipt',
    fallbackCategories: ['premium_receipt'],
    titlePattern: /premium\s*receipt|renewal\s*receipt|payment\s*receipt/i,
    allowMultiple: true,
    trackByFinancialYear: true,
  },
  {
    key: 'claim_guide',
    label: 'Claim & surveyor guide',
    hint: 'Insurer claim desk, surveyor inspection & lender NOC steps',
    category: 'claim_instructions',
    fallbackCategories: ['claim_instructions'],
  },
];

const GENERAL_POLICY_DOCS: readonly PolicyMustHaveDocSpec[] = [
  {
    key: 'policy_bond',
    label: 'Policy document / e-card',
    hint: 'Current active policy bond, schedule, or cashless e-card',
    category: 'policy_document',
    fallbackCategories: ['policy_document'],
  },
  {
    key: 'premium_receipt',
    label: 'Premium & tax receipts',
    hint: 'Renewal receipts & Section 80D / tax proof (one per FY)',
    category: 'premium_receipt',
    fallbackCategories: ['premium_receipt'],
    titlePattern: /premium\s*receipt|80d|80c|renewal\s*receipt/i,
    allowMultiple: true,
    trackByFinancialYear: true,
  },
  {
    key: 'claim_guide',
    label: 'Claim & cashless instructions',
    hint: 'TPA desk, network hospital steps & reimbursement checklist',
    category: 'claim_instructions',
    fallbackCategories: ['claim_instructions'],
  },
];

export function resolvePolicyLifeSubType(
  policy: Pick<InsurancePolicy, 'type' | 'lifeSubType' | 'isEmployerProvided' | 'linkedLoanIds'>
): LifePlanSubType | null {
  if (policy.lifeSubType) return policy.lifeSubType;
  if (policy.type === 'home') return 'home_insurance';
  if (policy.type === 'loan_linked') return 'loan_linked';
  if (policy.type === 'employer_group' || policy.isEmployerProvided) {
    return 'employer_group';
  }
  if (policy.type === 'life') {
    return policy.linkedLoanIds.length > 0 ? 'loan_linked' : 'pure_term';
  }
  return null;
}

export function getMustHaveDocsForPolicy(
  policy: Pick<InsurancePolicy, 'type' | 'lifeSubType' | 'isEmployerProvided' | 'linkedLoanIds'>
): readonly PolicyMustHaveDocSpec[] {
  const lifeSub = resolvePolicyLifeSubType(policy);
  if (lifeSub === 'home_insurance') return HOME_INSURANCE_DOCS;
  if (lifeSub === 'loan_linked') return LIFE_LOAN_LINKED_DOCS;
  if (lifeSub === 'employer_group') return LIFE_EMPLOYER_DOCS;
  if (lifeSub === 'pure_term' || lifeSub === 'endowment_whole_life') {
    return LIFE_PURE_TERM_DOCS;
  }
  return GENERAL_POLICY_DOCS;
}

function sanitizeDriveFolderSegment(raw: string, maxLen: number): string {
  return raw
    .trim()
    .replace(/[\\/:*?"<>|]+/g, ' - ')
    .replace(/\s+/g, ' ')
    .replace(/^[-\s]+|[-\s]+$/g, '')
    .slice(0, maxLen)
    .replace(/[-\s]+$/g, '');
}

/**
 * Produces a clean, collision-free, Google-Drive-safe folder name for an individual policy.
 * Preserves any already-locked `driveFolderName` verbatim for backward compatibility,
 * and appends a short ID tag `[xxxxxxxx]` when generating a folder name from `policyName`.
 */
export function buildPolicyDriveFolderName(
  policy: Pick<InsurancePolicy, 'policyName' | 'driveFolderName'> & { id?: string }
): string {
  if (policy.driveFolderName && policy.driveFolderName.trim()) {
    const locked = sanitizeDriveFolderSegment(policy.driveFolderName, 80);
    if (locked) return locked;
  }
  const suffix = extractShortDriveIdSuffix(policy.id);
  const tag = suffix ? ` [${suffix}]` : '';
  const maxBaseLen = Math.max(16, 80 - tag.length);
  const base =
    sanitizeDriveFolderSegment(policy.policyName || 'Policy', maxBaseLen) || 'Policy';
  return `${base}${tag}`;
}

/**
 * Returns the full logical Drive folder path for a policy inside the household's core Drive folder.
 * Example: `/Homefolio Vault/Insurance/SBI Life RiNn Raksha [7b3dcb6d]`
 */
export function buildPolicyDriveFolderPath(
  rootFolderName: string,
  policy: Pick<InsurancePolicy, 'policyName' | 'driveFolderName'> & { id?: string }
): string {
  const root = (rootFolderName || 'Homefolio Vault').replace(/^\/+|\/+$/g, '');
  return `/${root}/Insurance/${buildPolicyDriveFolderName(policy)}`;
}

function financialYearSortKey(doc: HouseholdDocument): string {
  const fy = resolveDocumentFinancialYear(doc);
  if (fy) return `1-${fy}-${doc.uploadedAt}`;
  return `0-0000-00-${doc.uploadedAt}`;
}

export interface PolicyDocumentChecklistResolution {
  items: Array<{
    spec: PolicyMustHaveDocSpec;
    matchedDoc: HouseholdDocument | null;
    matchedDocs: HouseholdDocument[];
  }>;
  additionalDocs: HouseholdDocument[];
  completedCount: number;
  totalCount: number;
}

export function resolvePolicyDocumentChecklist(
  policy: Pick<InsurancePolicy, 'type' | 'lifeSubType' | 'isEmployerProvided' | 'linkedLoanIds'>,
  linkedDocs: readonly HouseholdDocument[]
): PolicyDocumentChecklistResolution {
  const specs = getMustHaveDocsForPolicy(policy);
  const usedDocIds = new Set<string>();

  const sortedDocs = [...linkedDocs].sort((a, b) =>
    b.uploadedAt.localeCompare(a.uploadedAt)
  );

  const matchedByKey = new Map<string, HouseholdDocument[]>();
  const recordMatch = (spec: PolicyMustHaveDocSpec, doc: HouseholdDocument) => {
    const list = matchedByKey.get(spec.key) ?? [];
    list.push(doc);
    matchedByKey.set(spec.key, list);
    usedDocIds.add(doc.id);
  };
  const canTakeMore = (spec: PolicyMustHaveDocSpec): boolean =>
    Boolean(spec.allowMultiple) || (matchedByKey.get(spec.key)?.length ?? 0) === 0;

  // Pass 1: exact checklistKey match
  for (const spec of specs) {
    for (const doc of sortedDocs) {
      if (!canTakeMore(spec)) break;
      if (!usedDocIds.has(doc.id) && doc.checklistKey === spec.key) {
        recordMatch(spec, doc);
      }
    }
  }

  // Pass 2: category fallback
  for (const spec of specs) {
    if (!canTakeMore(spec)) continue;
    if (!spec.fallbackCategories || spec.fallbackCategories.length === 0) continue;
    for (const doc of sortedDocs) {
      if (!canTakeMore(spec)) break;
      if (
        !usedDocIds.has(doc.id) &&
        !doc.checklistKey &&
        spec.fallbackCategories.includes(doc.category)
      ) {
        recordMatch(spec, doc);
      }
    }
  }

  // Pass 3: keyword fallback restricted to `other` or spec category
  for (const spec of specs) {
    if (!canTakeMore(spec) || !spec.titlePattern) continue;
    for (const doc of sortedDocs) {
      if (!canTakeMore(spec)) break;
      if (
        !usedDocIds.has(doc.id) &&
        !doc.checklistKey &&
        (doc.category === 'other' || doc.category === spec.category) &&
        (spec.titlePattern.test(doc.title) || spec.titlePattern.test(doc.fileName))
      ) {
        recordMatch(spec, doc);
      }
    }
  }

  const items = specs.map((spec) => {
    const rawMatches = matchedByKey.get(spec.key) ?? [];
    const matchedDocs = spec.trackByFinancialYear
      ? [...rawMatches].sort((a, b) =>
          financialYearSortKey(b).localeCompare(financialYearSortKey(a))
        )
      : rawMatches;
    return {
      spec,
      matchedDoc: matchedDocs[0] ?? null,
      matchedDocs,
    };
  });
  const additionalDocs = sortedDocs.filter((doc) => !usedDocIds.has(doc.id));
  const completedCount = items.filter((item) => item.matchedDoc !== null).length;

  return {
    items,
    additionalDocs,
    completedCount,
    totalCount: items.length,
  };
}
