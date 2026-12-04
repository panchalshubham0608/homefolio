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
}

export interface Household {
  id: string;
  name: string;
  defaultCurrency: 'INR';
  createdAt: string;
  createdBy: string;
  isSampleData: boolean;
  drive: GoogleDriveConfig;
  settings: HouseholdSettings;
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

export interface Loan extends AuditMeta {
  id: string;
  name: string;
  lender: string;
  type: LoanType;
  accountRef: string; // Store partial/reference only; never passwords or credentials
  ownerLabelId: string;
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
  repaymentAccountNickname?: string;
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

export type PremiumFrequency =
  | 'monthly'
  | 'quarterly'
  | 'half_yearly'
  | 'annual'
  | 'single'
  | 'employer_paid';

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
  isEmployerProvided: boolean;
  employerName?: string;
  policyNumber: string; // Masked by default in UI
  ownerLabelId: string;
  insuredPeople: string[];
  nominees: string[];
  sumAssured: number;
  sumAssuredNote?: string;
  isAcceleratedBenefit: boolean; // Explicit flag to prevent double counting
  premium: number;
  frequency: PremiumFrequency;
  premiumDueDate?: string;
  startDate: string;
  expiryDate: string;
  linkedLoanIds: string[];
  assignmentNotes?: string;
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

export interface Investment extends AuditMeta {
  id: string;
  name: string;
  assetClass: AssetClass;
  provider: string;
  accountFolio: string; // Masked by default
  ownerLabelId: string;
  goalTag?: string;
  investedAmount: number | null; // Null when unknown; gain/loss only computed when present
  currentValue: number;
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
  | 'sanction_letter'
  | 'loan_statement'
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
  driveFileId: string; // Unpredictable UUID / future Google Drive file ID
  driveFolder: string; // e.g., /Homefolio Vault/Loans
  mimeType: string;
  fileSizeBytes: number;
  ownerLabelId: string;
  links: DocumentLink[];
  uploadedAt: string;
  effectiveDate?: string;
  expiryDate?: string;
  notes?: string;
  syncStatus: 'synced_preview' | 'local_session';
  localPreviewUrl?: string; // Ephemeral in-memory blob URL created only for current session uploads
}

export type ReminderType =
  | 'emi_due'
  | 'premium_due'
  | 'policy_expiry'
  | 'renewal'
  | 'maturity'
  | 'record_review';

export type ReminderRecurrence =
  | 'once'
  | 'monthly'
  | 'quarterly'
  | 'half_yearly'
  | 'annual';

export interface Reminder {
  id: string;
  title: string;
  type: ReminderType;
  dueDate: string;
  recurrence: ReminderRecurrence;
  linkedEntityType?: LinkedEntityType;
  linkedEntityId?: string;
  status: 'open' | 'completed';
  completedAt?: string;
  completedBy?: string;
  notes?: string;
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
  | { page: 'documents' }
  | { page: 'emergency' }
  | { page: 'settings'; tab?: 'sharing' | 'contacts' | 'integrations' | 'export' | 'account' };

export type AuthMode = 'signed_out' | 'onboarding' | 'authenticated';
