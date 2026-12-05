import type { DocumentCategory, HouseholdDocument, Loan, LoanType } from '../../types/finance';

export interface LoanMustHaveDocSpec {
  key: string;
  label: string;
  hint: string;
  category: DocumentCategory;
  /** Optional fallback categories for matching pre-existing documents without `checklistKey`. */
  fallbackCategories?: DocumentCategory[];
  /** Optional keyword match against document title/filename when `category === 'other'`. */
  titlePattern?: RegExp;
}

export const LOAN_MUST_HAVE_DOCS: Record<LoanType, readonly LoanMustHaveDocSpec[]> = {
  home: [
    {
      key: 'sanction_letter',
      label: 'Sanction letter',
      hint: 'Approved principal, interest spread & sanction terms',
      category: 'sanction_letter',
      fallbackCategories: ['sanction_letter'],
    },
    {
      key: 'loan_agreement',
      label: 'Loan agreement',
      hint: 'Signed facility agreement & disbursement clauses',
      category: 'other',
      titlePattern: /agreement|disbursement|facility/i,
    },
    {
      key: 'repayment_schedule',
      label: 'Amortisation / repayment schedule',
      hint: 'Full EMI principal vs. interest breakdown',
      category: 'amortisation_schedule',
      fallbackCategories: ['amortisation_schedule'],
    },
    {
      key: 'latest_statement',
      label: 'Latest loan statement / IT certificate',
      hint: 'Verified balance & Section 24(b) / 80C tax proof',
      category: 'loan_statement',
      fallbackCategories: ['loan_statement'],
    },
    {
      key: 'property_lod',
      label: 'List of Original Papers (LOD)',
      hint: 'Bank receipt of original property deeds held as collateral',
      category: 'other',
      titlePattern: /\blod\b|original|property|title\s*deed|sale\s*deed|collateral/i,
    },
  ],
  top_up: [
    {
      key: 'sanction_letter',
      label: 'Top-up sanction letter',
      hint: 'Sanctioned top-up amount, rate & linked terms',
      category: 'sanction_letter',
      fallbackCategories: ['sanction_letter'],
    },
    {
      key: 'loan_agreement',
      label: 'Top-up loan agreement',
      hint: 'Signed addendum / agreement tied to primary loan',
      category: 'other',
      titlePattern: /agreement|addendum|facility/i,
    },
    {
      key: 'repayment_schedule',
      label: 'Repayment schedule',
      hint: 'Monthly EMI and contractual maturity schedule',
      category: 'amortisation_schedule',
      fallbackCategories: ['amortisation_schedule'],
    },
    {
      key: 'latest_statement',
      label: 'Latest loan statement',
      hint: 'Verified outstanding balance & payment ledger',
      category: 'loan_statement',
      fallbackCategories: ['loan_statement'],
    },
  ],
  vehicle: [
    {
      key: 'sanction_letter',
      label: 'Sanction letter / loan agreement',
      hint: 'Approved vehicle finance terms & interest rate',
      category: 'sanction_letter',
      fallbackCategories: ['sanction_letter'],
    },
    {
      key: 'repayment_schedule',
      label: 'Repayment schedule',
      hint: 'EMI calendar and contractual end date',
      category: 'amortisation_schedule',
      fallbackCategories: ['amortisation_schedule'],
    },
    {
      key: 'latest_statement',
      label: 'Latest loan statement',
      hint: 'Verified outstanding balance & payment history',
      category: 'loan_statement',
      fallbackCategories: ['loan_statement'],
    },
    {
      key: 'rc_hypothecation',
      label: 'RC copy & vehicle invoice',
      hint: 'Hypothecation proof needed for Form 35 removal at closure',
      category: 'other',
      titlePattern: /\brc\b|registration|hypothecat|invoice|form\s*35/i,
    },
  ],
  education: [
    {
      key: 'sanction_letter',
      label: 'Sanction letter & moratorium terms',
      hint: 'Loan limit, moratorium window & interest rules',
      category: 'sanction_letter',
      fallbackCategories: ['sanction_letter'],
    },
    {
      key: 'disbursement_receipts',
      label: 'Disbursement / fee receipts',
      hint: 'Semester-wise lender transfers to institution',
      category: 'other',
      titlePattern: /disbursement|tuition|fee\s*receipt/i,
    },
    {
      key: 'repayment_schedule',
      label: 'Repayment schedule',
      hint: 'Post-moratorium EMI plan & tenure',
      category: 'amortisation_schedule',
      fallbackCategories: ['amortisation_schedule'],
    },
    {
      key: 'latest_statement',
      label: 'Statement & Section 80E certificate',
      hint: 'Verified balance & tax-deductible interest proof',
      category: 'loan_statement',
      fallbackCategories: ['loan_statement'],
    },
  ],
  gold: [
    {
      key: 'gold_pledge',
      label: 'Gold pledge receipt & valuation slip',
      hint: 'Ornament count, net weight, purity & packet ID',
      category: 'sanction_letter',
      fallbackCategories: ['sanction_letter'],
      titlePattern: /pledge|gold|ornament|valuation|packet/i,
    },
    {
      key: 'repayment_schedule',
      label: 'Repayment / renewal terms',
      hint: 'Interest due dates or bullet repayment maturity',
      category: 'amortisation_schedule',
      fallbackCategories: ['amortisation_schedule'],
    },
    {
      key: 'latest_statement',
      label: 'Latest loan statement',
      hint: 'Verified principal & accrued interest balance',
      category: 'loan_statement',
      fallbackCategories: ['loan_statement'],
    },
  ],
  personal: [
    {
      key: 'sanction_letter',
      label: 'Sanction letter / loan agreement',
      hint: 'Approved amount, rate & foreclosure penalty terms',
      category: 'sanction_letter',
      fallbackCategories: ['sanction_letter'],
    },
    {
      key: 'repayment_schedule',
      label: 'Repayment schedule',
      hint: 'EMI breakdown & contractual end date',
      category: 'amortisation_schedule',
      fallbackCategories: ['amortisation_schedule'],
    },
    {
      key: 'latest_statement',
      label: 'Latest loan statement',
      hint: 'Verified balance & EMI payment ledger',
      category: 'loan_statement',
      fallbackCategories: ['loan_statement'],
    },
  ],
  other: [
    {
      key: 'sanction_letter',
      label: 'Sanction letter / loan agreement',
      hint: 'Approved facility terms & interest rate',
      category: 'sanction_letter',
      fallbackCategories: ['sanction_letter'],
    },
    {
      key: 'repayment_schedule',
      label: 'Repayment schedule',
      hint: 'Payment timeline and contractual end date',
      category: 'amortisation_schedule',
      fallbackCategories: ['amortisation_schedule'],
    },
    {
      key: 'latest_statement',
      label: 'Latest loan statement',
      hint: 'Current verified balance & transaction history',
      category: 'loan_statement',
      fallbackCategories: ['loan_statement'],
    },
  ],
};

/**
 * Produces a clean, filesystem- & Google-Drive-safe folder name for an individual loan.
 */
export function buildLoanDriveFolderName(loan: Pick<Loan, 'name' | 'driveFolderName'>): string {
  const source = (loan.driveFolderName || loan.name || 'Loan').trim();
  const sanitized = source
    .replace(/[\\/:*?"<>|]+/g, ' - ')
    .replace(/\s+/g, ' ')
    .replace(/^[-\s]+|[-\s]+$/g, '')
    .slice(0, 80)
    .replace(/[-\s]+$/g, '');
  return sanitized || 'Loan';
}

/**
 * Returns the full logical Drive folder path for a loan inside the household's core Drive folder.
 * Example: `/Homefolio Vault/Loans/SBI Home Loan - Indiranagar 3BHK`
 */
export function buildLoanDriveFolderPath(
  rootFolderName: string,
  loan: Pick<Loan, 'name' | 'driveFolderName'>
): string {
  const root = (rootFolderName || 'Homefolio Vault').replace(/^\/+|\/+$/g, '');
  return `/${root}/Loans/${buildLoanDriveFolderName(loan)}`;
}

export interface LoanDocumentChecklistResolution {
  items: Array<{
    spec: LoanMustHaveDocSpec;
    matchedDoc: HouseholdDocument | null;
  }>;
  additionalDocs: HouseholdDocument[];
  completedCount: number;
  totalCount: number;
}

/**
 * Matches documents linked to a specific loan against that loan type's
 * must-have document checklist, returning both matched slots and any extra docs.
 */
export function resolveLoanDocumentChecklist(
  loanType: LoanType,
  linkedDocs: readonly HouseholdDocument[]
): LoanDocumentChecklistResolution {
  const specs = LOAN_MUST_HAVE_DOCS[loanType] ?? LOAN_MUST_HAVE_DOCS.other;
  const usedDocIds = new Set<string>();

  // Sort newest first so latest statement/sanction matches first
  const sortedDocs = [...linkedDocs].sort((a, b) =>
    b.uploadedAt.localeCompare(a.uploadedAt)
  );

  // Pass 1: exact `checklistKey` match
  const matchedByKey = new Map<string, HouseholdDocument>();
  for (const spec of specs) {
    const exact = sortedDocs.find(
      (doc) => !usedDocIds.has(doc.id) && doc.checklistKey === spec.key
    );
    if (exact) {
      matchedByKey.set(spec.key, exact);
      usedDocIds.add(exact.id);
    }
  }

  // Pass 2: category fallback across all specs before keyword heuristics
  for (const spec of specs) {
    if (matchedByKey.has(spec.key)) continue;
    if (!spec.fallbackCategories || spec.fallbackCategories.length === 0) continue;
    const byCategory = sortedDocs.find(
      (doc) =>
        !usedDocIds.has(doc.id) &&
        spec.fallbackCategories!.includes(doc.category)
    );
    if (byCategory) {
      matchedByKey.set(spec.key, byCategory);
      usedDocIds.add(byCategory.id);
    }
  }

  // Pass 3: title / filename keyword fallback for remaining unmatched specs
  // Restricted to `other` or the spec's own category so e.g. a `loan_statement` never steals `loan_agreement`.
  for (const spec of specs) {
    if (matchedByKey.has(spec.key) || !spec.titlePattern) continue;
    const byPattern = sortedDocs.find(
      (doc) =>
        !usedDocIds.has(doc.id) &&
        (doc.category === 'other' || doc.category === spec.category) &&
        (spec.titlePattern!.test(doc.title) || spec.titlePattern!.test(doc.fileName))
    );
    if (byPattern) {
      matchedByKey.set(spec.key, byPattern);
      usedDocIds.add(byPattern.id);
    }
  }

  const items = specs.map((spec) => ({
    spec,
    matchedDoc: matchedByKey.get(spec.key) ?? null,
  }));
  const additionalDocs = sortedDocs.filter((doc) => !usedDocIds.has(doc.id));
  const completedCount = items.filter((item) => item.matchedDoc !== null).length;

  return {
    items,
    additionalDocs,
    completedCount,
    totalCount: items.length,
  };
}
