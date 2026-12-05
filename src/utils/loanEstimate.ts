import type { Loan, LoanEvent } from '../types/finance';
import { todayISO } from './format';

export interface LoanBalanceEstimate {
  /** Projected principal today (equals anchorPrincipal when 0 EMIs have elapsed). */
  estimatedPrincipal: number;
  /** Last manually verified principal stored on the loan record. */
  anchorPrincipal: number;
  /** ISO date (YYYY-MM-DD) of the last manually verified principal. */
  anchorDate: string;
  /** True when at least 1 EMI cycle has been projected since anchorDate. */
  isEstimated: boolean;
  /** Number of monthly EMI cycles projected since anchorDate. */
  emisElapsed: number;
  /** Estimated principal paid down since anchorDate via projected EMIs. */
  estimatedPrincipalReduced: number;
  /** Estimated interest paid since anchorDate via projected EMIs. */
  estimatedInterestPaid: number;
  /** Projected remaining months based on estimatedPrincipal, rate, and EMI. */
  estimatedRemainingMonths: number;
  /** Interest rate (% p.a.) active at the end of the projection. */
  effectiveRate: number;
  /** True if monthly EMI is at or below monthly interest (e.g. moratorium). */
  negativeAmortization: boolean;
}

const MAX_PROJECTION_MONTHS = 600; // 50-year safety bound

function parseYMD(iso?: string): { year: number; month: number; day: number } | null {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const year = Number(iso.slice(0, 4));
  const month = Number(iso.slice(5, 7)); // 1..12
  const day = Number(iso.slice(8, 10)); // 1..31
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const check = new Date(year, month - 1, day);
  if (
    check.getFullYear() !== year ||
    check.getMonth() !== month - 1 ||
    check.getDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

function formatYMD(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function clampedDueDateISO(year: number, month: number, dueDay: number): string {
  const safeDay = Math.max(1, Math.min(31, Math.round(dueDay || 1)));
  const lastDay = new Date(year, month, 0).getDate(); // month is 1..12
  return formatYMD(year, month, Math.min(safeDay, lastDay));
}

function computeRemainingMonths(
  balance: number,
  annualRatePercent: number,
  emi: number,
  fallbackMonths: number
): number {
  if (balance <= 0) return 0;
  if (!Number.isFinite(emi) || emi <= 0) return Math.max(0, Math.round(fallbackMonths));
  const monthlyRate = Math.max(0, annualRatePercent) / 12 / 100;
  if (monthlyRate === 0) {
    return Math.ceil(balance / emi);
  }
  const monthlyInterest = balance * monthlyRate;
  if (emi <= monthlyInterest) {
    return Math.max(0, Math.round(fallbackMonths));
  }
  const rawMonths = -Math.log(1 - (balance * monthlyRate) / emi) / Math.log(1 + monthlyRate);
  if (!Number.isFinite(rawMonths) || rawMonths < 0) {
    return Math.max(0, Math.round(fallbackMonths));
  }
  return Math.min(MAX_PROJECTION_MONTHS, Math.ceil(rawMonths));
}

/**
 * Projects a loan's current outstanding principal as of `referenceIso` using
 * monthly reducing-balance amortization anchored to `loan.lastBalanceUpdateDate`
 * and `loan.outstandingPrincipal`.
 *
 * - Never mutates or overwrites the verified statement balance.
 * - Counts each monthly EMI due date strictly after `anchorDate` and on or before
 *   `referenceIso` (and on or after `loan.startDate`).
 * - Incorporates any logged `rate_revision`, `prepayment`, `emi_recorded`, or
 *   `balance_update` events occurring strictly after `anchorDate` up to `referenceIso`.
 */
export function estimateCurrentLoanBalance(
  loan: Loan,
  allEvents: readonly LoanEvent[] = [],
  referenceIso: string = todayISO()
): LoanBalanceEstimate {
  const anchorPrincipal = Math.max(0, Number(loan.outstandingPrincipal) || 0);
  const anchorDate = loan.lastBalanceUpdateDate || loan.startDate || referenceIso;
  const baseRate = Math.max(0, Number(loan.interestRate) || 0);

  const staticResult = (): LoanBalanceEstimate => ({
    estimatedPrincipal: Math.round(anchorPrincipal),
    anchorPrincipal: Math.round(anchorPrincipal),
    anchorDate,
    isEstimated: false,
    emisElapsed: 0,
    estimatedPrincipalReduced: 0,
    estimatedInterestPaid: 0,
    estimatedRemainingMonths: Math.max(0, Math.round(loan.remainingTenureMonths || 0)),
    effectiveRate: baseRate,
    negativeAmortization: false,
  });

  if (loan.status !== 'active' || anchorPrincipal <= 0) {
    return staticResult();
  }

  const parsedAnchor = parseYMD(anchorDate);
  const parsedRef = parseYMD(referenceIso);
  if (!parsedAnchor || !parsedRef || anchorDate >= referenceIso) {
    return staticResult();
  }

  const emi = Math.max(0, Number(loan.emi) || 0);
  if (emi <= 0) {
    return staticResult();
  }

  const startFloor = parseYMD(loan.startDate) ? loan.startDate : '';

  // Collect events for this loan strictly between anchorDate and referenceIso
  const postAnchorEvents = allEvents
    .filter(
      (evt) =>
        evt.loanId === loan.id &&
        evt.date > anchorDate &&
        evt.date <= referenceIso
    )
    .sort((a, b) => {
      const cmp = a.date.localeCompare(b.date);
      return cmp !== 0 ? cmp : a.createdAt.localeCompare(b.createdAt);
    });

  // Enumerate all EMI due dates strictly after anchorDate and <= referenceIso
  const elapsedEmiDates: string[] = [];
  let cursorYear = parsedAnchor.year;
  let cursorMonth = parsedAnchor.month;
  let guard = 0;

  while (
    guard < MAX_PROJECTION_MONTHS &&
    (cursorYear < parsedRef.year ||
      (cursorYear === parsedRef.year && cursorMonth <= parsedRef.month))
  ) {
    const dueIso = clampedDueDateISO(cursorYear, cursorMonth, loan.dueDay);
    if (
      dueIso > anchorDate &&
      dueIso <= referenceIso &&
      (!startFloor || dueIso >= startFloor)
    ) {
      elapsedEmiDates.push(dueIso);
    }
    cursorMonth += 1;
    if (cursorMonth > 12) {
      cursorMonth = 1;
      cursorYear += 1;
    }
    guard += 1;
  }

  if (elapsedEmiDates.length === 0 && postAnchorEvents.length === 0) {
    return staticResult();
  }

  let balance = anchorPrincipal;
  let activeRate = baseRate;
  let eventIdx = 0;
  let emisElapsed = 0;
  let principalReduced = 0;
  let interestPaid = 0;
  let negativeAmortization = false;

  const applyEvent = (evt: LoanEvent) => {
    if (evt.interestRateAfter !== undefined && Number.isFinite(evt.interestRateAfter)) {
      activeRate = Math.max(0, evt.interestRateAfter);
    }
    if (
      evt.eventType === 'balance_update' ||
      evt.eventType === 'prepayment' ||
      evt.eventType === 'emi_recorded'
    ) {
      balance = Math.max(0, evt.principalAfter);
    }
  };

  for (const emiIso of elapsedEmiDates) {
    // Apply events strictly before this EMI date, plus any rate revision effective on this EMI date
    while (eventIdx < postAnchorEvents.length) {
      const evt = postAnchorEvents[eventIdx];
      if (evt.date < emiIso) {
        applyEvent(evt);
        eventIdx += 1;
      } else if (evt.date === emiIso && evt.eventType === 'rate_revision') {
        applyEvent(evt);
        eventIdx += 1;
      } else {
        break;
      }
    }

    if (balance > 0) {
      const monthlyRate = activeRate / 12 / 100;
      const monthlyInterest = balance * monthlyRate;

      if (emi <= monthlyInterest) {
        negativeAmortization = true;
        emisElapsed += 1;
      } else {
        const principalPart = Math.min(balance, emi - monthlyInterest);
        balance = Math.max(0, balance - principalPart);
        principalReduced += principalPart;
        interestPaid += monthlyInterest;
        emisElapsed += 1;
      }
    }

    // Any verified balance/prepayment/EMI event recorded on the same day overrides the projected balance
    while (eventIdx < postAnchorEvents.length && postAnchorEvents[eventIdx].date === emiIso) {
      applyEvent(postAnchorEvents[eventIdx]);
      eventIdx += 1;
    }
  }

  // Apply any remaining events after the last elapsed EMI date up to referenceIso
  while (eventIdx < postAnchorEvents.length) {
    applyEvent(postAnchorEvents[eventIdx]);
    eventIdx += 1;
  }

  const roundedEstimate = Math.round(balance);
  const fallbackRemaining = Math.max(
    0,
    Math.round((loan.remainingTenureMonths || 0) - emisElapsed)
  );
  const estimatedRemainingMonths = negativeAmortization
    ? fallbackRemaining
    : computeRemainingMonths(roundedEstimate, activeRate, emi, fallbackRemaining);

  return {
    estimatedPrincipal: roundedEstimate,
    anchorPrincipal: Math.round(anchorPrincipal),
    anchorDate,
    isEstimated: emisElapsed > 0,
    emisElapsed,
    estimatedPrincipalReduced: Math.round(principalReduced),
    estimatedInterestPaid: Math.round(interestPaid),
    estimatedRemainingMonths,
    effectiveRate: activeRate,
    negativeAmortization,
  };
}
