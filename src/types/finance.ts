export type MemberRole = 'owner' | 'member' | 'viewer';

export type MemberStatus = 'active' | 'suspended';

export type InviteStatus = 'pending' | 'accepted' | 'revoked' | 'expired';

export type RecordStatus = 'active' | 'archived';

export type FreshnessStatus =
  | 'active'
  | 'expiring_soon'
  | 'expired'
  | 'needs_review'
  | 'stale'
  | 'archived';

export interface AuditMeta {
  createdAt: string; // ISO date or timestamp
  createdBy: string; // uid or display label
  updatedAt: string;
  updatedBy: string;
}

export interface OwnerLabel {
  id: string;
  name: string;
  relationship: string; // e.g. Self, Spouse, Child, Parent, Joint
  color: string; // CSS hex token for subtle avatar chips
}

export interface HouseholdMember {
  uid: string;
  role: MemberRole;
  displayName: string;
  email: string;
  ownerLabelId: string;
  relationship: string;
  status: MemberStatus;
  driveAccessGranted: boolean;
  joinedAt: string;
  lastActiveAt: string;
}

export interface HouseholdInvite {
  id: string;
  inviteeName: string;
  email: string;
  relationship: string;
  role: Exclude<MemberRole, 'owner'>;
  grantDriveAccess: boolean;
  inviteCode: string;
  status: InviteStatus;
  createdAt: string;
  createdBy: string;
  expiresAt: string;
  note?: string;
}

export interface GoogleDriveConfig {
  connected: boolean;
  providerLabel: string;
  rootFolderName: string;
  rootFolderId?: string;
  loansFolderId?: string;
  insuranceFolderId?: string;
  rootFolderIdMasked: string;
  scope: 'drive.file';
  sharedWithMemberCount: number;
  lastSyncedAt: string;
  subfolders: string[];
}

export interface HouseholdSettings {
  staleThresholdDays: number;
  expiryWarningMonths: number;
  maskSensitiveByDefault: boolean;
  compactIndianNumbers: boolean;
  lastHouseholdReviewDate: string;
  emergencyWhatToDoFirst: string;
  emergencyLastReviewedDate: string;
  emergencyReviewedBy: string;
  /** Optional HTTPS URL for the household's authenticated market quote proxy worker. */
  marketDataProxyUrl?: string;
}

export interface EncryptedEnvelope {
  __e2ee: 1;
  alg: 'AES-256-GCM';
  iv: string; // Base64 96-bit random IV
  ct: string; // Base64 ciphertext + 128-bit GCM auth tag
}

export interface WrappedKeySlot {
  salt: string; // Base64 128-bit random salt
  iv: string; // Base64 96-bit random IV
  wrappedDek: string; // Base64 AES-256-GCM wrapped 256-bit DEK
  kdf: 'PBKDF2-SHA256';
  iterations: number;
}

export interface PasskeyWrappedSlot {
  credentialId: string; // Base64URL WebAuthn credential ID
  prfSalt: string; // Base64 256-bit random salt fed into WebAuthn PRF eval.first
  hkdfSalt: string; // Base64 128-bit random salt for HKDF-SHA256
  iv: string; // Base64 96-bit random IV
  wrappedDek: string; // Base64 AES-256-GCM wrapped 256-bit DEK
  kdf: 'HKDF-SHA256';
  label: string; // Friendly device/passkey name (e.g. "iPhone · Safari")
  transports?: string[];
  createdAt: string; // YYYY-MM-DD
}

export interface HouseholdVaultMeta {
  version: 1;
  alg: 'AES-256-GCM';
  passphraseSlot: WrappedKeySlot;
  recoverySlot: WrappedKeySlot;
  enabledAt: string;
  enabledBy: string;
  rotatedAt?: string;
}

export type VaultStatus =
  | 'not_applicable'
  | 'loading'
  | 'needs_setup'
  | 'locked'
  | 'unlocked';

export interface Household {
  id: string;
  name: string;
  defaultCurrency: 'INR';
  createdAt: string;
  createdBy: string;
  isSampleData: boolean;
  drive: GoogleDriveConfig;
  settings: HouseholdSettings;
  vault?: HouseholdVaultMeta;
}

export type LoanType =
  | 'home'
  | 'top_up'
  | 'vehicle'
  | 'education'
  | 'personal'
  | 'gold'
  | 'other';

export type RateType = 'floating' | 'fixed' | 'hybrid';

export type RepaymentDebitMode =
  | 'nach_autodebit'
  | 'ecs'
  | 'standing_instruction'
  | 'manual';

export interface LoanRepaymentAccount {
  bankName: string;
  accountNumber: string; // Full bank account number (masked in UI; encrypted via E2EE)
  ifsc?: string; // Optional 11-char Indian IFSC code
  accountType?: string; // e.g. 'Savings', 'Joint Savings', 'Salary', 'Current'
  holderMemberUids: string[]; // One or more HouseholdMember.uid values
  debitMode: RepaymentDebitMode;
}

export interface Loan extends AuditMeta {
  id: string;
  name: string;
  lender: string;
  type: LoanType;
  accountRef: string; // Full loan account number (masked by default in UI); never passwords or credentials
  ownerLabelId: string; // Legacy compatibility field
  ownerMemberUids?: string[]; // One or more HouseholdMember.uid values with ownership of this loan
  assetAssociation?: string;
  principalOriginal: number;
  outstandingPrincipal: number;
  interestRate: number;
  rateType: RateType;
  emi: number;
  dueDay: number; // 1-31
  startDate: string; // YYYY-MM-DD
  contractualEndDate: string; // YYYY-MM-DD
  remainingTenureMonths: number;
  targetClosureDate?: string; // Household goal; visually distinct from contractual end
  repaymentAccountNickname?: string; // Auto-synced summary string for Emergency Guide & legacy views
  repaymentAccount?: LoanRepaymentAccount;
  driveFolderId?: string; // Dedicated Google Drive folder ID for this loan
  driveFolderName?: string; // Sanitized subfolder name under /<root>/Loans/
  linkedPolicyIds: string[];
  lastBalanceUpdateDate: string;
  lastBalanceSource: string;
  notes?: string;
  flaggedForReview: boolean;
  status: RecordStatus;
}

export type LoanEventType =
  | 'balance_update'
  | 'prepayment'
  | 'emi_recorded'
  | 'rate_revision';

export interface LoanEvent {
  id: string;
  loanId: string;
  eventType: LoanEventType;
  date: string;
  amount: number;
  principalReduction?: number;
  principalAfter: number;
  interestRateAfter?: number;
  source: string;
  notes?: string;
  /** IDs of HouseholdDocuments attached as proof (e.g. bank rate-change email PDF, prepayment receipt). */
  documentIds?: string[];
  createdBy: string;
  createdAt: string;
}

export type InsuranceType =
  | 'life'
  | 'health'
  | 'loan_linked'
  | 'employer_group'
  | 'accident_disability'
  | 'vehicle'
  | 'home'
  | 'other';

export type LifePlanSubType =
  | 'pure_term'
  | 'loan_linked'
  | 'employer_group'
  | 'endowment_whole_life'
  | 'home_insurance';

export type CoverStructure = 'level' | 'reducing';

export type PremiumFrequency =
  | 'monthly'
  | 'quarterly'
  | 'half_yearly'
  | 'annual'
  | 'single'
  | 'employer_paid';

export interface PolicyNominee {
  name: string;
  relationship: string;
  sharePercent: number;
  appointeeName?: string;
}

export interface PolicyLoanCoverage {
  loanId: string;
  sharePercent: number;
}

export interface PolicyContact {
  label: string;
  phone?: string;
  email?: string;
}

export interface PolicyReviewNote {
  id: string;
  date: string;
  note: string;
  reviewedBy: string;
}

export interface InsurancePolicy extends AuditMeta {
  id: string;
  provider: string;
  policyName: string;
  type: InsuranceType;
  lifeSubType?: LifePlanSubType;
  isEmployerProvided: boolean;
  employerName?: string;
  policyNumber: string; // Masked by default in UI (Master policy no. for group/credit-life)
  memberId?: string; // Certificate of Insurance (COI) / Member ID (masked by default in UI)
  ownerLabelId: string;
  ownerMemberUids?: string[]; // Active household member UIDs for life assured / insured members
  insuredPeople: string[];
  nominees: string[]; // Formatted summary strings for Emergency Guide & legacy views
  nomineeDetails?: PolicyNominee[]; // Structured nominees with relationship, share %, appointee
  mwpActEndorsed?: boolean; // Married Women's Property Act endorsement
  sumAssured: number;
  coverStructure?: CoverStructure; // Level (fixed) vs Reducing cover (loan-linked)
  sumAssuredNote?: string;
  isAcceleratedBenefit: boolean; // Explicit flag to prevent double counting
  riders?: string[];
  premium: number;
  frequency: PremiumFrequency;
  premiumFinancedInLoan?: boolean;
  premiumPaidUntilDate?: string; // Premium Payment Term (PPT) end date for limited-pay plans
  premiumDueDate?: string;
  startDate: string;
  expiryDate: string;
  linkedLoanIds: string[];
  loanCoverages?: PolicyLoanCoverage[]; // Share % of each linked loan covered
  assignmentNotes?: string;
  driveFolderId?: string; // Dedicated Google Drive folder ID under /<root>/Insurance/
  driveFolderName?: string;
  claimInstructions?: string;
  coverageHighlights: string[];
  exclusionsAndWaiting?: string;
  claimContacts: PolicyContact[];
  lastReviewedDate: string;
  reviewNotes: PolicyReviewNote[];
  flaggedForReview: boolean;
  status: RecordStatus;
}

export type AssetClass =
  | 'mutual_fund'
  | 'stocks_etf'
  | 'epf_vpf'
  | 'ppf'
  | 'ssy'
  | 'nps'
  | 'fixed_deposit'
  | 'gold'
  | 'other';

export type ContributionFrequency =
  | 'none'
  | 'monthly'
  | 'quarterly'
  | 'annual'
  | 'irregular';

export type StockExchange = 'NSE' | 'BSE' | 'NASDAQ' | 'NYSE';

export type StockCurrency = 'INR' | 'USD';

export type StockLotType = 'buy' | 'sell' | 'rsu_vest' | 'espp' | 'bonus';

export interface StockLot {
  id: string;
  type: StockLotType;
  date: string; // YYYY-MM-DD
  shares: number; // Positive share/unit count; sell reduces net shares
  pricePerShare: number; // Execution / FMV price per share in native stock currency
  fees?: number; // Optional brokerage/STT/fees in native currency
  notes?: string;
}

export interface StockMetadata {
  symbol: string; // Clean exchange ticker without suffix (e.g. RELIANCE, TCS, GOOGL)
  yahooSymbol: string; // Canonical Yahoo Finance symbol (e.g. RELIANCE.NS, TCS.BO, GOOGL)
  exchange: StockExchange;
  currency: StockCurrency; // INR for NSE/BSE, USD for NASDAQ/NYSE
  companyName: string;
  sector?: string;
  entryMode: 'lots' | 'simple';
  lots: StockLot[];
  /** Weighted average buy price in native currency (used directly in simple mode, cached in lot mode). */
  averageBuyPrice?: number;
  /** Last known market price per share in native currency (offline/closed-market fallback). */
  lastKnownPrice?: number;
  lastKnownPriceAt?: string; // ISO timestamp
  lastKnownPrevClose?: number;
  /** Last known USD -> INR FX rate used for US stocks. */
  lastKnownFxRate?: number;
}

export interface LiveStockQuote {
  yahooSymbol: string;
  symbol: string;
  shortName?: string;
  currency: StockCurrency;
  exchangeName?: string;
  price: number;
  previousClose: number | null;
  change: number | null;
  changePercent: number | null;
  dayHigh?: number | null;
  dayLow?: number | null;
  fiftyTwoWeekHigh?: number | null;
  fiftyTwoWeekLow?: number | null;
  marketState?: string; // REGULAR, PRE, POST, CLOSED, etc.
  marketTime?: string; // ISO timestamp
  fetchedAt: string; // ISO timestamp
}

export interface StockSearchResult {
  symbol: string;
  yahooSymbol: string;
  exchange: StockExchange;
  currency: StockCurrency;
  companyName: string;
  sector?: string;
  instrumentType?: 'EQUITY' | 'ETF';
  source: 'catalog' | 'live';
}

export interface Investment extends AuditMeta {
  id: string;
  name: string;
  assetClass: AssetClass;
  provider: string;
  accountFolio: string; // Masked by default
  ownerLabelId: string;
  ownerMemberUids?: string[]; // Active household member UIDs owning this holding
  goalTag?: string;
  investedAmount: number | null; // Null when unknown; gain/loss only computed when present (in INR)
  currentValue: number; // Latest INR value (synced from live/last-known price for stocks, or manual snapshot)
  valuationDate: string;
  valuationSource: string;
  units?: number;
  contributionFrequency: ContributionFrequency;
  contributionAmount?: number;
  interestRate?: number; // For EPF/PPF/SSY/FD
  maturityDate?: string;
  nomineeNotes?: string;
  statementLocation?: string;
  notes?: string;
  /** Present for live-tracked stock/ETF holdings. */
  stock?: StockMetadata;
  flaggedForReview: boolean;
  status: RecordStatus;
}

export interface InvestmentSnapshot {
  id: string;
  investmentId: string;
  date: string;
  investedAmount: number | null;
  currentValue: number;
  units?: number;
  source: string;
  notes?: string;
  createdBy: string;
  createdAt: string;
}

export type DocumentCategory =
  | 'policy_document'
  | 'premium_receipt'
  | 'sanction_letter'
  | 'loan_statement'
  | 'interest_certificate'
  | 'amortisation_schedule'
  | 'investment_statement'
  | 'claim_instructions'
  | 'identity_kyc'
  | 'other';

export type LinkedEntityType = 'loan' | 'insurance' | 'investment';

export interface DocumentLink {
  entityType: LinkedEntityType;
  entityId: string;
}

export interface HouseholdDocument extends AuditMeta {
  id: string;
  title: string;
  category: DocumentCategory;
  issuer: string;
  fileName: string; // Sanitized original filename
  driveFileId: string; // Google Drive file ID (or local placeholder ID before sync)
  driveFolder: string; // e.g., /Homefolio Vault/Loans/SBI Home Loan
  driveFolderId?: string; // Google Drive parent folder ID when synced
  driveWebViewLink?: string; // https://drive.google.com/file/d/.../view
  checklistKey?: string; // Optional key matching a loan/policy must-have document slot
  financialYear?: string; // Canonical Indian Financial Year (e.g. "FY 2026-27")
  mimeType: string;
  fileSizeBytes: number;
  ownerLabelId: string;
  links: DocumentLink[];
  uploadedAt: string;
  effectiveDate?: string;
  expiryDate?: string;
  notes?: string;
  syncStatus: 'drive_synced' | 'synced_preview' | 'local_session';
  localPreviewUrl?: string; // Ephemeral in-memory blob URL created only for current session uploads
}

export type ReminderType =
  | 'nominee_update'
  | 'loan_paperwork'
  | 'kyc_profile'
  | 'tax_filing'
  | 'record_review'
  | 'emi_due'
  | 'premium_due'
  | 'policy_expiry'
  | 'renewal'
  | 'maturity'
  | 'general';

export type TaskPriority = 'high' | 'normal' | 'low';

export type ReminderRecurrence =
  | 'once'
  | 'monthly'
  | 'quarterly'
  | 'half_yearly'
  | 'annual';

export type TaskCommentKind = 'comment' | 'activity';

export interface TaskComment {
  id: string;
  text: string;
  /** 'comment' (manual update, default for legacy entries) or 'activity' (auto-logged change). */
  kind?: TaskCommentKind;
  createdAt: string; // ISO timestamp
  createdBy: string; // Display name
}

export interface Reminder {
  id: string;
  title: string;
  type: ReminderType;
  /** Optional YYYY-MM-DD ETA / due date; empty string ('') for undated tracking tasks. */
  dueDate: string;
  recurrence: ReminderRecurrence;
  priority?: TaskPriority;
  assigneeMemberUid?: string;
  linkedEntityType?: LinkedEntityType;
  linkedEntityId?: string;
  /** Optional loan/policy document checklist key(s) tracked by this paperwork task (e.g. 'property_lod'). */
  checklistKeys?: string[];
  status: 'open' | 'completed';
  completedAt?: string;
  completedBy?: string;
  notes?: string;
  comments?: TaskComment[];
  createdBy: string;
  createdAt: string;
}

export interface EmergencyContact extends AuditMeta {
  id: string;
  name: string;
  organisation: string;
  role: string;
  phone: string;
  email?: string;
  notes?: string;
  priority: 'primary' | 'secondary';
}

export interface HouseholdWorkspaceState {
  household: Household;
  ownerLabels: OwnerLabel[];
  members: HouseholdMember[];
  invites: HouseholdInvite[];
  loans: Loan[];
  loanEvents: LoanEvent[];
  policies: InsurancePolicy[];
  investments: Investment[];
  investmentSnapshots: InvestmentSnapshot[];
  documents: HouseholdDocument[];
  reminders: Reminder[];
  contacts: EmergencyContact[];
}

export type AppRoute =
  | { page: 'overview' }
  | { page: 'loans'; id?: string }
  | { page: 'insurance'; id?: string }
  | { page: 'investments'; id?: string }
  | { page: 'tasks'; id?: string }
  | { page: 'documents' }
  | { page: 'emergency' }
  | { page: 'settings'; tab?: 'sharing' | 'contacts' | 'integrations' | 'export' | 'account' };

export type AuthMode = 'signed_out' | 'onboarding' | 'authenticated';
