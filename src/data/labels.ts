import type {
  AssetClass,
  ContributionFrequency,
  CoverStructure,
  DocumentCategory,
  InsuranceType,
  LifePlanSubType,
  LoanEventType,
  LoanType,
  MemberRole,
  PremiumFrequency,
  RateType,
  ReminderRecurrence,
  ReminderType,
  RepaymentDebitMode,
  StockCurrency,
  StockExchange,
  StockLotType,
  TaskPriority,
} from '../types/finance';

export const LOAN_TYPE_LABELS: Record<LoanType, string> = {
  home: 'Home Loan',
  top_up: 'Top-up Loan',
  vehicle: 'Vehicle Loan',
  education: 'Education Loan',
  personal: 'Personal Loan',
  gold: 'Gold Loan',
  other: 'Other Loan',
};

export const RATE_TYPE_LABELS: Record<RateType, string> = {
  floating: 'Floating',
  fixed: 'Fixed',
  hybrid: 'Hybrid',
};

export const LOAN_EVENT_LABELS: Record<LoanEventType, string> = {
  balance_update: 'Balance update',
  prepayment: 'Prepayment',
  emi_recorded: 'EMI recorded',
  rate_revision: 'Rate revision',
};

export const REPAYMENT_DEBIT_MODE_LABELS: Record<RepaymentDebitMode, string> = {
  nach_autodebit: 'Auto-debit / NACH',
  ecs: 'ECS',
  standing_instruction: 'Standing Instruction',
  manual: 'Manual transfer',
};

export const INSURANCE_TYPE_LABELS: Record<InsuranceType, string> = {
  life: 'Term / Life',
  health: 'Health',
  loan_linked: 'Loan Cover',
  employer_group: 'Employer Group',
  accident_disability: 'Accident / Disability',
  vehicle: 'Vehicle',
  home: 'Home / Property',
  other: 'Other',
};

export const PREMIUM_FREQUENCY_LABELS: Record<PremiumFrequency, string> = {
  monthly: 'Monthly',
  quarterly: 'Quarterly',
  half_yearly: 'Half-yearly',
  annual: 'Annual',
  single: 'Single premium',
  employer_paid: 'Employer-paid',
};

export const LIFE_SUBTYPE_LABELS: Record<LifePlanSubType, string> = {
  pure_term: 'Pure Term Life',
  loan_linked: 'Loan-Linked Credit Life',
  employer_group: 'Employer Group Life',
  endowment_whole_life: 'Endowment / Whole Life',
  home_insurance: 'Home Insurance',
};

export const COVER_STRUCTURE_LABELS: Record<CoverStructure, string> = {
  level: 'Level (Fixed Cover)',
  reducing: 'Reducing Cover',
};

export const LIFE_RIDER_OPTIONS = [
  'Accidental Death Benefit',
  'Critical Illness',
  'Terminal Illness',
  'Waiver of Premium',
  'Permanent Disability',
  'Temporary Total Disability',
  'Job Loss / EMI Protection',
  'Property Structural Cover',
  'Fire & Natural Calamity Cover',
  'Home Contents / Burglary Cover',
  'Hospital Cash / Daily Allowance',
  'Return of Premium',
] as const;

export const NOMINEE_RELATIONSHIP_OPTIONS = [
  'Spouse',
  'Child',
  'Parent',
  'Sibling',
  'Other',
] as const;

export const ASSET_CLASS_LABELS: Record<AssetClass, string> = {
  mutual_fund: 'Mutual Funds',
  stocks_etf: 'Stocks & ETFs',
  epf_vpf: 'EPF / VPF',
  ppf: 'PPF',
  ssy: 'SSY',
  nps: 'NPS',
  fixed_deposit: 'Fixed Deposits',
  gold: 'Gold / SGB',
  other: 'Other',
};

export const ASSET_CLASS_COLORS: Record<AssetClass, string> = {
  mutual_fund: '#0F5C4D',
  stocks_etf: '#1D5B79',
  epf_vpf: '#2E7D6F',
  ppf: '#4B8B7C',
  ssy: '#7A68A6',
  nps: '#3B6E8C',
  fixed_deposit: '#B6852A',
  gold: '#D4A12A',
  other: '#737D7A',
};

export const CONTRIBUTION_FREQ_LABELS: Record<ContributionFrequency, string> = {
  none: 'No recurring contribution',
  monthly: 'Monthly SIP / contribution',
  quarterly: 'Quarterly',
  annual: 'Annual',
  irregular: 'As available',
};

export const STOCK_EXCHANGE_LABELS: Record<StockExchange, string> = {
  NSE: 'NSE (India)',
  BSE: 'BSE (India)',
  NASDAQ: 'NASDAQ (US)',
  NYSE: 'NYSE (US)',
};

export const STOCK_EXCHANGE_SHORT_LABELS: Record<StockExchange, string> = {
  NSE: 'NSE',
  BSE: 'BSE',
  NASDAQ: 'NASDAQ',
  NYSE: 'NYSE',
};

export const STOCK_EXCHANGE_CURRENCY: Record<StockExchange, StockCurrency> = {
  NSE: 'INR',
  BSE: 'INR',
  NASDAQ: 'USD',
  NYSE: 'USD',
};

export const STOCK_LOT_TYPE_LABELS: Record<StockLotType, string> = {
  buy: 'Buy',
  sell: 'Sell',
  rsu_vest: 'RSU Vest',
  espp: 'ESPP Purchase',
  bonus: 'Bonus / Split Shares',
};

export const STOCK_BROKER_SUGGESTIONS_IN = [
  'Zerodha Kite',
  'Groww',
  'Upstox',
  'ICICI Direct',
  'HDFC Sky',
  'Angel One',
  'Dhan',
  'Kotak Neo',
] as const;

export const STOCK_BROKER_SUGGESTIONS_US = [
  'Morgan Stanley / E*TRADE',
  'Charles Schwab',
  'Fidelity',
  'INDmoney',
  'Vested',
  'Interactive Brokers',
] as const;

export const INVESTMENT_GOAL_SUGGESTIONS = [
  'Long-term Wealth',
  'Retirement',
  'Child Education',
  'RSU / Equity Comp',
  'Home Down Payment',
  'Emergency Fund',
  'Diversification',
] as const;

export const DOCUMENT_CATEGORY_LABELS: Record<DocumentCategory, string> = {
  policy_document: 'Policy Document',
  premium_receipt: 'Premium Receipt',
  sanction_letter: 'Sanction Letter',
  loan_statement: 'Loan Statement',
  interest_certificate: 'Interest Certificate',
  amortisation_schedule: 'Amortisation Schedule',
  investment_statement: 'Investment Statement',
  claim_instructions: 'Claim Instructions',
  identity_kyc: 'Identity / KYC Ref',
  other: 'Other',
};

export const DRIVE_FOLDERS = [
  '/Homefolio Vault/Loans',
  '/Homefolio Vault/Insurance',
  '/Homefolio Vault/Investments',
  '/Homefolio Vault/Claims & Guides',
  '/Homefolio Vault/Identity & General',
] as const;

export const REMINDER_TYPE_LABELS: Record<ReminderType, string> = {
  nominee_update: 'Nominee & Beneficiary',
  loan_paperwork: 'Loan Paperwork',
  kyc_profile: 'Profile & KYC',
  tax_filing: 'Tax & Paperwork',
  record_review: 'Record Review',
  emi_due: 'EMI Due',
  premium_due: 'Premium Due',
  policy_expiry: 'Policy Expiry',
  renewal: 'Renewal',
  maturity: 'Maturity',
  general: 'General Task',
};

export const TASK_PRIORITY_LABELS: Record<TaskPriority, string> = {
  high: 'High',
  normal: 'Normal',
  low: 'Low',
};

export const TASK_QUICK_TEMPLATES: ReadonlyArray<{
  label: string;
  title: string;
  type: ReminderType;
  priority: TaskPriority;
}> = [
  {
    label: 'Update nominee',
    title: 'Update nominee details',
    type: 'nominee_update',
    priority: 'high',
  },
  {
    label: 'Loan paperwork',
    title: 'Collect missing loan paperwork',
    type: 'loan_paperwork',
    priority: 'high',
  },
  {
    label: 'KYC / Profile update',
    title: 'Update KYC, address, or contact details',
    type: 'kyc_profile',
    priority: 'normal',
  },
  {
    label: 'Policy / Loan review',
    title: 'Review latest statement & coverage details',
    type: 'record_review',
    priority: 'normal',
  },
  {
    label: 'Tax / Interest certificate',
    title: 'Download FY interest & tax certificates',
    type: 'tax_filing',
    priority: 'normal',
  },
];

export const REMINDER_RECURRENCE_LABELS: Record<ReminderRecurrence, string> = {
  once: 'One-time',
  monthly: 'Monthly',
  quarterly: 'Quarterly',
  half_yearly: 'Half-yearly',
  annual: 'Annual',
};

export const MEMBER_ROLE_LABELS: Record<MemberRole, string> = {
  owner: 'Owner',
  member: 'Member',
  viewer: 'Viewer',
};

export const MEMBER_ROLE_DESCRIPTIONS: Record<MemberRole, string> = {
  owner: 'Full access to view, edit, manage family members, update settings, and export data.',
  member: 'Can view and edit shared household records, reminders, and documents.',
  viewer: 'Read-only access to household records and the Emergency Guide — ideal for parents or trusted relatives.',
};

export const OWNER_SWATCHES = [
  '#0F5C4D',
  '#1D5B79',
  '#7A5C2E',
  '#6B4E71',
  '#3A5A40',
  '#8C4A3B',
] as const;
