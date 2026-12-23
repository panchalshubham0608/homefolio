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
  /** Allows attaching multiple documents under this slot (e.g. one Interest Certificate per FY). */
  allowMultiple?: boolean;
  /** Organizes uploaded documents under this slot by Indian Financial Year (Apr–Mar). */
  trackByFinancialYear?: boolean;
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
      label: 'Loan statements',
      hint: 'Annual balance & EMI payment ledger (one per FY)',
      category: 'loan_statement',
      fallbackCategories: ['loan_statement'],
      allowMultiple: true,
      trackByFinancialYear: true,
    },
    {
      key: 'interest_certificate',
      label: 'Interest certificates',
      hint: 'Annual Section 24(b) & 80C tax certificate (one per FY)',
      category: 'interest_certificate',
      fallbackCategories: ['interest_certificate'],
      titlePattern: /interest\s*cert|\bit\s*cert|24\s*\(b\)|provisional\s*cert/i,
      allowMultiple: true,
      trackByFinancialYear: true,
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
      label: 'Account statements',
      hint: 'Annual balance & payment ledger (one per FY)',
      category: 'loan_statement',
      fallbackCategories: ['loan_statement'],
      allowMultiple: true,
      trackByFinancialYear: true,
    },
    {
      key: 'interest_certificate',
      label: 'Interest certificates',
      hint: 'Annual provisional / final interest certificate (one per FY)',
      category: 'interest_certificate',
      fallbackCategories: ['interest_certificate'],
      titlePattern: /interest\s*cert|\bit\s*cert|24\s*\(b\)|provisional\s*cert/i,
      allowMultiple: true,
      trackByFinancialYear: true,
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
      label: 'Loan statements',
      hint: 'Annual balance & payment history (one per FY)',
      category: 'loan_statement',
      fallbackCategories: ['loan_statement'],
      allowMultiple: true,
      trackByFinancialYear: true,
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
      label: 'Statements & Section 80E certs',
      hint: 'Annual balance & tax-deductible interest proof (by FY)',
      category: 'loan_statement',
      fallbackCategories: ['loan_statement'],
      allowMultiple: true,
      trackByFinancialYear: true,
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
      label: 'Loan statements',
      hint: 'Annual principal & accrued interest balance (by FY)',
      category: 'loan_statement',
      fallbackCategories: ['loan_statement'],
      allowMultiple: true,
      trackByFinancialYear: true,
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
      label: 'Loan statements',
      hint: 'Annual balance & EMI payment ledger (one per FY)',
      category: 'loan_statement',
      fallbackCategories: ['loan_statement'],
      allowMultiple: true,
      trackByFinancialYear: true,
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
      label: 'Loan statements',
      hint: 'Annual balance & transaction history (one per FY)',
      category: 'loan_statement',
      fallbackCategories: ['loan_statement'],
      allowMultiple: true,
      trackByFinancialYear: true,
    },
  ],
};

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
 * Extracts a short, deterministic alphanumeric tag (up to 8 chars) from an entity's
 * CSPRNG UUID `id` so two records with identical titles never collide in Google Drive.
 */
export function extractShortDriveIdSuffix(id?: string): string {
  if (!id) return '';
  const withoutPrefix = id.trim().toLowerCase().replace(/^(?:pol|loan)[_-]+/, '');
  const cleaned = withoutPrefix.replace(/[^a-z0-9]+/g, '');
  if (!cleaned) return '';
  return cleaned.slice(-8);
}

/**
 * Produces a clean, collision-free, Google-Drive-safe folder name for an individual loan.
 * Preserves any already-locked `driveFolderName` verbatim for backward compatibility,
 * and appends a short ID tag `[xxxxxxxx]` when generating a folder name from `loan.name`.
 */
export function buildLoanDriveFolderName(
  loan: Pick<Loan, 'name' | 'driveFolderName'> & { id?: string }
): string {
  if (loan.driveFolderName && loan.driveFolderName.trim()) {
    const locked = sanitizeDriveFolderSegment(loan.driveFolderName, 80);
    if (locked) return locked;
  }
  const suffix = extractShortDriveIdSuffix(loan.id);
  const tag = suffix ? ` [${suffix}]` : '';
  const maxBaseLen = Math.max(16, 80 - tag.length);
  const base = sanitizeDriveFolderSegment(loan.name || 'Loan', maxBaseLen) || 'Loan';
  return `${base}${tag}`;
}

/**
 * Returns the full logical Drive folder path for a loan inside the household's core Drive folder.
 * Example: `/Homefolio Vault/Loans/SBI Home Loan - Indiranagar 3BHK [7b3dcb6d]`
 */
export function buildLoanDriveFolderPath(
  rootFolderName: string,
  loan: Pick<Loan, 'name' | 'driveFolderName'> & { id?: string }
): string {
  const root = (rootFolderName || 'Homefolio Vault').replace(/^\/+|\/+$/g, '');
  return `/${root}/Loans/${buildLoanDriveFolderName(loan)}`;
}

/**
 * Returns true for document categories organized per Indian Financial Year (Apr–Mar).
 */
export function isFinancialYearTrackedCategory(category: DocumentCategory): boolean {
  return (
    category === 'interest_certificate' ||
    category === 'loan_statement' ||
    category === 'premium_receipt'
  );
}

/**
 * Returns the canonical Indian Financial Year (Apr–Mar) string for a date, e.g. `FY 2026-27`.
 */
export function getIndianFinancialYearForDate(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = date.getMonth(); // 0 = Jan, 3 = Apr
  const startYear = month >= 3 ? year : year - 1;
  const endShort = String((startYear + 1) % 100).padStart(2, '0');
  return `FY ${startYear}-${endShort}`;
}

/**
 * Normalizes any FY string (`FY 2025-26`, `FY25-26`, `2025-26`) to canonical `FY YYYY-YY`.
 */
export function normalizeFinancialYear(raw?: string): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  const fullMatch = trimmed.match(/(?:FY\s*)?(20\d{2})\s*[-–/]\s*(\d{2,4})/i);
  if (fullMatch) {
    const startYear = Number(fullMatch[1]);
    const endRaw = Number(fullMatch[2]);
    const expectedEnd2 = (startYear + 1) % 100;
    const end2 = endRaw >= 100 ? endRaw % 100 : endRaw;
    if (end2 === expectedEnd2) {
      return `FY ${startYear}-${String(expectedEnd2).padStart(2, '0')}`;
    }
  }
  const shortMatch = trimmed.match(/FY\s*(\d{2})\s*[-–/]\s*(\d{2})/i);
  if (shortMatch) {
    const startYear = 2000 + Number(shortMatch[1]);
    const end2 = Number(shortMatch[2]);
    if (end2 === (startYear + 1) % 100) {
      return `FY ${startYear}-${String(end2).padStart(2, '0')}`;
    }
  }
  return undefined;
}

/**
 * Formats canonical `FY 2026-27` with an en-dash (`FY 2026–27`) for UI labels.
 */
export function formatFinancialYearLabel(fy: string): string {
  return fy.replace('-', '–');
}

/**
 * Builds descending Indian Financial Year options from current FY back to the loan start year
 * (minimum 6 financial years, capped at 25).
 */
export function buildFinancialYearOptions(
  loanStartDate?: string,
  now: Date = new Date()
): string[] {
  const currentStartYear = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
  let earliestStartYear = currentStartYear - 5;

  if (loanStartDate) {
    const m = loanStartDate.match(/^(\d{4})-(\d{2})-/);
    if (m) {
      const y = Number(m[1]);
      const mo = Number(m[2]); // 1-12
      const loanStartFy = mo >= 4 ? y : y - 1;
      if (Number.isFinite(loanStartFy) && loanStartFy <= currentStartYear) {
        earliestStartYear = Math.min(earliestStartYear, loanStartFy);
      }
    }
  }

  earliestStartYear = Math.max(earliestStartYear, currentStartYear - 24);

  const options: string[] = [];
  for (let y = currentStartYear; y >= earliestStartYear; y -= 1) {
    const endShort = String((y + 1) % 100).padStart(2, '0');
    options.push(`FY ${y}-${endShort}`);
  }
  return options;
}

/**
 * Extracts a document's financial year from explicit metadata, title, or filename.
 */
export function resolveDocumentFinancialYear(
  doc: Pick<HouseholdDocument, 'financialYear' | 'title' | 'fileName'>
): string | undefined {
  return (
    normalizeFinancialYear(doc.financialYear) ??
    normalizeFinancialYear(doc.title) ??
    normalizeFinancialYear(doc.fileName)
  );
}

function financialYearSortKey(doc: HouseholdDocument): string {
  const fy = resolveDocumentFinancialYear(doc);
  if (fy) return `1-${fy}-${doc.uploadedAt}`;
  return `0-0000-00-${doc.uploadedAt}`;
}

export interface LoanDocumentChecklistResolution {
  items: Array<{
    spec: LoanMustHaveDocSpec;
    matchedDoc: HouseholdDocument | null;
    matchedDocs: HouseholdDocument[];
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

  const matchedByKey = new Map<string, HouseholdDocument[]>();
  const recordMatch = (spec: LoanMustHaveDocSpec, doc: HouseholdDocument) => {
    const list = matchedByKey.get(spec.key) ?? [];
    list.push(doc);
    matchedByKey.set(spec.key, list);
    usedDocIds.add(doc.id);
  };
  const canTakeMore = (spec: LoanMustHaveDocSpec): boolean =>
    Boolean(spec.allowMultiple) || (matchedByKey.get(spec.key)?.length ?? 0) === 0;

  // Pass 1: exact `checklistKey` match
  for (const spec of specs) {
    for (const doc of sortedDocs) {
      if (!canTakeMore(spec)) break;
      if (!usedDocIds.has(doc.id) && doc.checklistKey === spec.key) {
        recordMatch(spec, doc);
      }
    }
  }

  // Pass 2: category fallback across all specs before keyword heuristics
  // Skip documents explicitly tagged for a different purpose (e.g. `event_proof`).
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

  // Pass 3: title / filename keyword fallback for remaining unmatched specs
  // Restricted to `other` or the spec's own category so e.g. a `loan_statement` never steals `loan_agreement`.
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
