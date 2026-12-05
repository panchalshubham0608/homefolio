import {
  Briefcase,
  Car,
  Coins,
  GraduationCap,
  Home,
  Layers,
  Wallet,
} from 'lucide-react';
import type {
  HouseholdMember,
  Loan,
  LoanRepaymentAccount,
  LoanType,
} from '../../types/finance';
import { REPAYMENT_DEBIT_MODE_LABELS } from '../../data/labels';
import { maskIdentifier } from '../../utils/mask';

export interface LoanVisualMeta {
  short: string;
  Icon: typeof Home;
  accent: string;
  softBg: string;
  border: string;
}

export const LOAN_VISUAL_META: Record<LoanType, LoanVisualMeta> = {
  home: {
    short: 'Home',
    Icon: Home,
    accent: '#0d9488',
    softBg: '#f0fdfa',
    border: '#99f6e4',
  },
  top_up: {
    short: 'Top-up',
    Icon: Layers,
    accent: '#0284c7',
    softBg: '#f0f9ff',
    border: '#bae6fd',
  },
  vehicle: {
    short: 'Vehicle',
    Icon: Car,
    accent: '#2563eb',
    softBg: '#eff6ff',
    border: '#bfdbfe',
  },
  education: {
    short: 'Education',
    Icon: GraduationCap,
    accent: '#6366f1',
    softBg: '#eef2ff',
    border: '#c7d2fe',
  },
  personal: {
    short: 'Personal',
    Icon: Wallet,
    accent: '#e11d48',
    softBg: '#fff1f2',
    border: '#fecdd3',
  },
  gold: {
    short: 'Gold',
    Icon: Coins,
    accent: '#d97706',
    softBg: '#fffbeb',
    border: '#fde68a',
  },
  other: {
    short: 'Other',
    Icon: Briefcase,
    accent: '#4b5563',
    softBg: '#f3f4f6',
    border: '#d1d5db',
  },
};

const MEMBER_AVATAR_COLORS = [
  '#0d9488',
  '#2563eb',
  '#6366f1',
  '#d97706',
  '#e11d48',
  '#4b5563',
] as const;

export function getMemberColor(memberUid: string, members: HouseholdMember[]): string {
  const idx = members.findIndex((m) => m.uid === memberUid);
  const safeIdx = idx >= 0 ? idx : 0;
  return MEMBER_AVATAR_COLORS[safeIdx % MEMBER_AVATAR_COLORS.length];
}

/**
 * Resolves the assigned household members for a loan.
 * Uses `loan.ownerMemberUids` when present, falling back gracefully to matching
 * legacy `ownerLabelId` against active household members for older records.
 */
export function resolveLoanOwners(
  loan: Pick<Loan, 'ownerMemberUids' | 'ownerLabelId'>,
  members: HouseholdMember[]
): HouseholdMember[] {
  const byUid = new Map(members.map((m) => [m.uid, m]));
  if (Array.isArray(loan.ownerMemberUids) && loan.ownerMemberUids.length > 0) {
    const matched = loan.ownerMemberUids
      .map((uid) => byUid.get(uid))
      .filter((m): m is HouseholdMember => Boolean(m));
    if (matched.length > 0) return matched;
  }

  if (loan.ownerLabelId) {
    const direct = members.filter((m) => m.ownerLabelId === loan.ownerLabelId);
    if (direct.length > 0) return direct;
  }

  const active = members.filter((m) => m.status === 'active');
  return active.length > 0 ? [active[0]] : members.slice(0, 1);
}

export function formatMemberFirstNames(members: HouseholdMember[]): string {
  const names = members
    .map((m) => m.displayName.trim().split(/\s+/)[0] || m.displayName)
    .filter(Boolean);
  if (names.length === 0) return 'Unassigned';
  if (names.length === 1) return names[0];
  if (names.length === 2) return `${names[0]} & ${names[1]}`;
  return `${names[0]}, ${names[1]} +${names.length - 2}`;
}

export function resolveRepaymentAccountHolders(
  account: LoanRepaymentAccount | undefined,
  members: HouseholdMember[]
): HouseholdMember[] {
  if (!account || !Array.isArray(account.holderMemberUids)) return [];
  const byUid = new Map(members.map((m) => [m.uid, m]));
  return account.holderMemberUids
    .map((uid) => byUid.get(uid))
    .filter((m): m is HouseholdMember => Boolean(m));
}

export function formatRepaymentAccountSummary(
  account: LoanRepaymentAccount
): string {
  const parts: string[] = [account.bankName.trim()];
  if (account.accountType?.trim()) {
    parts.push(account.accountType.trim());
  }
  const masked = maskIdentifier(account.accountNumber);
  if (masked && masked !== '—') {
    parts.push(masked);
  }
  const modeLabel = REPAYMENT_DEBIT_MODE_LABELS[account.debitMode];
  return `${parts.join(' · ')} (${modeLabel})`;
}

export interface NextEmiScheduleInfo {
  daysAway: number;
  dayNumber: number;
  monthShort: string;
  countdownLabel: string;
  urgency: 'today' | 'soon' | 'upcoming';
}

const shortMonthFmt = new Intl.DateTimeFormat('en-IN', { month: 'short' });

/**
 * Computes the next monthly EMI date and countdown from a 1–31 due day,
 * safely clamping end-of-month days (e.g. 31st in February).
 */
export function getNextEmiSchedule(dueDay: number, referenceDate = new Date()): NextEmiScheduleInfo {
  const safeDay = Math.max(1, Math.min(31, Math.round(dueDay || 1)));
  const today = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate()
  );

  const clampedDayInMonth = (year: number, monthIndex: number) => {
    const lastDay = new Date(year, monthIndex + 1, 0).getDate();
    return Math.min(safeDay, lastDay);
  };

  let target = new Date(
    today.getFullYear(),
    today.getMonth(),
    clampedDayInMonth(today.getFullYear(), today.getMonth())
  );

  if (target.getTime() < today.getTime()) {
    const nextMonth = today.getMonth() + 1;
    const nextYear = today.getFullYear() + Math.floor(nextMonth / 12);
    const normMonth = nextMonth % 12;
    target = new Date(nextYear, normMonth, clampedDayInMonth(nextYear, normMonth));
  }

  const diffDays = Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
  const countdownLabel =
    diffDays === 0 ? 'Due today' : diffDays === 1 ? 'Tomorrow' : `In ${diffDays}d`;
  const urgency: NextEmiScheduleInfo['urgency'] =
    diffDays === 0 ? 'today' : diffDays <= 5 ? 'soon' : 'upcoming';

  return {
    daysAway: diffDays,
    dayNumber: target.getDate(),
    monthShort: shortMonthFmt.format(target).toUpperCase(),
    countdownLabel,
    urgency,
  };
}
