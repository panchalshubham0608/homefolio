import { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Bell,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  Landmark,
  LifeBuoy,
  Plus,
  ShieldCheck,
  Trash2,
  TrendingUp,
  UserPlus,
} from 'lucide-react';
import { useHousehold } from '../../context/HouseholdContext';
import { useMarketQuotes } from '../../context/MarketQuotesContext';
import {
  ASSET_CLASS_COLORS,
  ASSET_CLASS_LABELS,
  MEMBER_ROLE_LABELS,
  REMINDER_RECURRENCE_LABELS,
  REMINDER_TYPE_LABELS,
} from '../../data/labels';
import type { AppRoute, AssetClass, PremiumFrequency } from '../../types/finance';
import {
  daysUntil,
  formatDate,
  formatDueCountdown,
  formatINR,
  formatPercent,
  formatRelativeAge,
  formatSignedINR,
  getInitials,
  isExpiredDate,
  isExpiringWithinMonths,
  isStaleDate,
} from '../../utils/format';
import { estimateCurrentLoanBalance } from '../../utils/loanEstimate';
import { getNextEmiSchedule } from '../loans/loanVisuals';
import {
  isLiveStockInvestment,
  resolveInvestmentValuation,
} from '../investments/stockMath';
import type { QuickAddAction } from '../../components/layout/AppShell';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { CardHeader } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import './DashboardView.css';

interface DashboardViewProps {
  onNavigate: (route: AppRoute) => void;
  onOpenShare: () => void;
  onOpenAddReminder: () => void;
  onQuickAdd?: (action: QuickAddAction) => void;
}

function annualizeRecurringPremium(
  premium: number,
  frequency: PremiumFrequency
): number {
  if (!Number.isFinite(premium) || premium <= 0) return 0;
  switch (frequency) {
    case 'monthly':
      return premium * 12;
    case 'quarterly':
      return premium * 4;
    case 'half_yearly':
      return premium * 2;
    case 'annual':
      return premium;
    case 'single':
    case 'employer_paid':
      return 0;
  }
}

export function DashboardView({
  onNavigate,
  onOpenShare,
  onOpenAddReminder,
  onQuickAdd,
}: DashboardViewProps) {
  const {
    workspace,
    canWrite,
    toggleReminderComplete,
    deleteReminder,
    markHouseholdReviewed,
  } = useHousehold();
  const { quotesBySymbol, usdInrRate } = useMarketQuotes();
  const [reminderFilter, setReminderFilter] = useState<'open' | 'all' | 'completed'>('open');
  const [reviewedJustNow, setReviewedJustNow] = useState(false);

  const { staleThresholdDays, expiryWarningMonths, compactIndianNumbers } =
    workspace.household.settings;

  const summary = useMemo(() => {
    // 1. Loans
    const activeLoans = workspace.loans.filter((l) => l.status === 'active');
    const loanEstimates = activeLoans.map((l) =>
      estimateCurrentLoanBalance(l, workspace.loanEvents)
    );
    const totalOutstanding = loanEstimates.reduce(
      (sum, est) => sum + est.estimatedPrincipal,
      0
    );
    const anyLoanEstimated = loanEstimates.some((est) => est.isEstimated);
    const totalOriginal = activeLoans.reduce((sum, l) => sum + l.principalOriginal, 0);
    const totalRepaid = Math.max(0, totalOriginal - totalOutstanding);
    const totalEmi = activeLoans.reduce((sum, l) => sum + l.emi, 0);
    const paidPercent =
      totalOriginal > 0
        ? Math.max(0, Math.min(100, (totalRepaid / totalOriginal) * 100))
        : 0;
    const latestLoanDate = activeLoans
      .map((l) => l.lastBalanceUpdateDate)
      .sort((a, b) => b.localeCompare(a))[0];
    const staleLoans = activeLoans.filter(
      (l) => l.flaggedForReview || isStaleDate(l.lastBalanceUpdateDate, staleThresholdDays)
    );
    const nextEmi = activeLoans
      .filter((l) => l.emi > 0)
      .map((loan) => ({ loan, schedule: getNextEmiSchedule(loan.dueDay) }))
      .sort((a, b) => a.schedule.daysAway - b.schedule.daysAway)[0];

    // 2. Insurance
    const activePolicies = workspace.policies.filter((p) => p.status === 'active');
    const personalPolicies = activePolicies.filter((p) => !p.isEmployerProvided);
    const employerPolicies = activePolicies.filter((p) => p.isEmployerProvided);
    const expiringPolicies = activePolicies.filter((p) =>
      isExpiringWithinMonths(p.expiryDate, expiryWarningMonths)
    );
    const expiredPolicies = activePolicies.filter((p) => isExpiredDate(p.expiryDate));
    const missingInfoPolicies = activePolicies.filter((p) => {
      const hasNominee =
        (p.nomineeDetails?.length ?? 0) > 0 || p.nominees.length > 0;
      return !hasNominee || p.claimContacts.length === 0;
    });
    const latestPolicyReview = activePolicies
      .map((p) => p.lastReviewedDate)
      .filter(Boolean)
      .sort((a, b) => b.localeCompare(a))[0];

    let annualRecurringPremium = 0;
    let singlePaidCount = 0;
    let insuranceReadinessPts = 0;
    for (const pol of activePolicies) {
      annualRecurringPremium += annualizeRecurringPremium(pol.premium, pol.frequency);
      if (pol.frequency === 'single') singlePaidCount += 1;
      const hasNominee =
        (pol.nomineeDetails?.length ?? 0) > 0 || pol.nominees.length > 0;
      const hasContact = pol.claimContacts.length > 0;
      const hasDocs = workspace.documents.some((d) =>
        d.links.some((lnk) => lnk.entityType === 'insurance' && lnk.entityId === pol.id)
      );
      if (hasNominee) insuranceReadinessPts += 1;
      if (hasContact) insuranceReadinessPts += 1;
      if (hasDocs) insuranceReadinessPts += 1;
    }
    const insuranceReadinessPct =
      activePolicies.length > 0
        ? Math.round((insuranceReadinessPts / (activePolicies.length * 3)) * 100)
        : 0;

    // 3. Investments (Live Stocks + Manual Holdings)
    const activeInvestments = workspace.investments.filter((i) => i.status === 'active');
    const resolvedInvestments = activeInvestments.map((inv) => ({
      inv,
      val: resolveInvestmentValuation(inv, quotesBySymbol, usdInrRate),
    }));
    const totalCurrentValue = resolvedInvestments.reduce(
      (sum, item) => sum + item.val.currentValueINR,
      0
    );
    const comparable = resolvedInvestments.filter((item) => item.val.investedINR !== null);
    const comparableInvested = comparable.reduce(
      (sum, item) => sum + (item.val.investedINR ?? 0),
      0
    );
    const comparableCurrent = comparable.reduce(
      (sum, item) => sum + item.val.currentValueINR,
      0
    );
    const gainLoss = comparable.length > 0 ? comparableCurrent - comparableInvested : null;
    const gainPct =
      gainLoss !== null && comparableInvested > 0
        ? (gainLoss / comparableInvested) * 100
        : null;
    const missingCostCount = activeInvestments.length - comparable.length;

    let liveStockCount = 0;
    let liveQuotedStocksCount = 0;
    let totalStocksINR = 0;
    let totalStocksDayChangeINR = 0;
    let hasDayChange = false;

    for (const { inv, val } of resolvedInvestments) {
      if (isLiveStockInvestment(inv)) {
        liveStockCount += 1;
        totalStocksINR += val.currentValueINR;
        if (val.unitPriceSource === 'live') liveQuotedStocksCount += 1;
        if (val.dayChangeINR !== null) {
          totalStocksDayChangeINR += val.dayChangeINR;
          hasDayChange = true;
        }
      }
    }

    const prevStocksBase = totalStocksINR - totalStocksDayChangeINR;
    const stocksDayChangePct =
      hasDayChange && prevStocksBase > 0
        ? (totalStocksDayChangeINR / prevStocksBase) * 100
        : null;

    const latestValDate = activeInvestments
      .map((i) => i.valuationDate)
      .sort((a, b) => b.localeCompare(a))[0];

    const staleInvestments = resolvedInvestments
      .filter(
        ({ inv, val }) =>
          inv.flaggedForReview ||
          (!isLiveStockInvestment(inv) &&
            isStaleDate(inv.valuationDate, staleThresholdDays)) ||
          (val.isStock &&
            val.unitPriceSource !== 'live' &&
            isStaleDate(inv.valuationDate, staleThresholdDays))
      )
      .map(({ inv }) => inv);

    const classTotals = new Map<AssetClass, number>();
    for (const { inv, val } of resolvedInvestments) {
      classTotals.set(
        inv.assetClass,
        (classTotals.get(inv.assetClass) ?? 0) + val.currentValueINR
      );
    }
    const allocation = Array.from(classTotals.entries())
      .map(([assetClass, value]) => ({
        assetClass,
        value,
        pct: totalCurrentValue > 0 ? (value / totalCurrentValue) * 100 : 0,
      }))
      .sort((a, b) => b.value - a.value);

    // Overall Household Readiness Score (freshness + policy completeness + no expired)
    const totalChecks =
      activeLoans.length +
      activeInvestments.length +
      activePolicies.length * 2;
    const passedChecks =
      (activeLoans.length - staleLoans.length) +
      (activeInvestments.length - staleInvestments.length) +
      (activePolicies.length - expiredPolicies.length) +
      (activePolicies.length - missingInfoPolicies.length);
    const householdReadinessPct =
      totalChecks > 0
        ? Math.max(0, Math.min(100, Math.round((passedChecks / totalChecks) * 100)))
        : 100;

    const netFinancialPosition = totalCurrentValue - totalOutstanding;
    const totalRecordsCount =
      workspace.loans.length +
      workspace.investments.length +
      workspace.policies.length;

    return {
      totalRecordsCount,
      netFinancialPosition,
      householdReadinessPct,
      activeLoans,
      totalOutstanding,
      anyLoanEstimated,
      totalRepaid,
      totalEmi,
      paidPercent,
      latestLoanDate,
      staleLoans,
      nextEmi,
      activePolicies,
      personalPolicies,
      employerPolicies,
      expiringPolicies,
      expiredPolicies,
      missingInfoPolicies,
      latestPolicyReview,
      annualRecurringPremium,
      singlePaidCount,
      insuranceReadinessPct,
      activeInvestments,
      totalCurrentValue,
      comparableInvested,
      gainLoss,
      gainPct,
      missingCostCount,
      liveStockCount,
      liveQuotedStocksCount,
      totalStocksINR,
      totalStocksDayChangeINR: hasDayChange ? totalStocksDayChangeINR : null,
      stocksDayChangePct,
      latestValDate,
      staleInvestments,
      allocation,
    };
  }, [workspace, staleThresholdDays, expiryWarningMonths, quotesBySymbol, usdInrRate]);

  // Actionable attention items
  const attentionItems = useMemo(() => {
    const items: Array<{
      id: string;
      tone: 'danger' | 'warn' | 'stale';
      badge: string;
      title: string;
      meta: string;
      actionLabel: string;
      route: AppRoute;
    }> = [];

    for (const p of summary.expiredPolicies) {
      items.push({
        id: `expd_${p.id}`,
        tone: 'danger',
        badge: 'Expired',
        title: p.policyName,
        meta: `${p.provider} · Expired ${formatDate(p.expiryDate)}`,
        actionLabel: 'Review policy',
        route: { page: 'insurance', id: p.id },
      });
    }

    for (const p of summary.expiringPolicies) {
      items.push({
        id: `expg_${p.id}`,
        tone: 'warn',
        badge: 'Expiring soon',
        title: p.policyName,
        meta: `${p.provider} · Expires ${formatDate(p.expiryDate)} (${formatDueCountdown(p.expiryDate)})`,
        actionLabel: 'Review',
        route: { page: 'insurance', id: p.id },
      });
    }

    for (const p of summary.missingInfoPolicies) {
      const hasNominee =
        (p.nomineeDetails?.length ?? 0) > 0 || p.nominees.length > 0;
      const gaps: string[] = [];
      if (!hasNominee) gaps.push('nominee');
      if (p.claimContacts.length === 0) gaps.push('claim contact');
      items.push({
        id: `gap_${p.id}`,
        tone: 'warn',
        badge: 'Needs review',
        title: `${p.policyName} — missing ${gaps.join(' & ')}`,
        meta: `${p.provider}${p.isEmployerProvided ? ' (Employer benefit)' : ''}`,
        actionLabel: 'Complete',
        route: { page: 'insurance', id: p.id },
      });
    }

    for (const l of summary.staleLoans) {
      items.push({
        id: `loan_${l.id}`,
        tone: l.flaggedForReview ? 'warn' : 'stale',
        badge: l.flaggedForReview ? 'Needs review' : 'Stale data',
        title: l.name,
        meta: `Last balance update ${formatDate(l.lastBalanceUpdateDate)} (${formatRelativeAge(l.lastBalanceUpdateDate)})`,
        actionLabel: 'Update balance',
        route: { page: 'loans', id: l.id },
      });
    }

    for (const inv of summary.staleInvestments) {
      items.push({
        id: `inv_${inv.id}`,
        tone: inv.flaggedForReview ? 'warn' : 'stale',
        badge: inv.flaggedForReview ? 'Needs review' : 'Stale data',
        title: inv.name,
        meta: `Last valuation ${formatDate(inv.valuationDate)} (${formatRelativeAge(inv.valuationDate)})`,
        actionLabel: 'Add snapshot',
        route: { page: 'investments', id: inv.id },
      });
    }

    return items;
  }, [summary]);

  const filteredReminders = useMemo(() => {
    return workspace.reminders
      .filter((r) => (reminderFilter === 'all' ? true : r.status === reminderFilter))
      .sort((a, b) => {
        if (a.status !== b.status) return a.status === 'open' ? -1 : 1;
        return a.dueDate.localeCompare(b.dueDate);
      });
  }, [workspace.reminders, reminderFilter]);

  const handleMarkReviewed = () => {
    markHouseholdReviewed();
    setReviewedJustNow(true);
    window.setTimeout(() => setReviewedJustNow(false), 2500);
  };

  // SVG Circular Ring math (r = 34)
  const ringRadius = 34;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset =
    ringCircumference - (summary.householdReadinessPct / 100) * ringCircumference;

  return (
    <div className="home-page stack-lg">
      {/* Top Hero: Welcome Bento when brand new, or Luminous Household Command Hero */}
      {summary.totalRecordsCount === 0 ? (
        <section className="home-empty-bento" aria-label="Welcome to Homefolio">
          <span className="home-empty-icon" aria-hidden="true">
            <TrendingUp size={26} />
          </span>
          <span className="home-hero-eyebrow">{workspace.household.name}</span>
          <h1 className="home-empty-title">
            Your private household finance command centre
          </h1>
          <p className="home-empty-desc">
            Start by adding a loan, a live stock or investment, or an insurance policy.
            Everything stays end-to-end encrypted and neatly organized for your family.
          </p>
          {canWrite ? (
            <div className="home-empty-actions">
              <Button
                variant="primary"
                onClick={() =>
                  onQuickAdd ? onQuickAdd('stock') : onNavigate({ page: 'investments' })
                }
              >
                <Plus size={15} /> Add a stock
              </Button>
              <Button
                variant="secondary"
                onClick={() =>
                  onQuickAdd ? onQuickAdd('loan') : onNavigate({ page: 'loans' })
                }
              >
                <Plus size={15} /> Add a loan
              </Button>
              <Button
                variant="secondary"
                onClick={() =>
                  onQuickAdd ? onQuickAdd('policy') : onNavigate({ page: 'insurance' })
                }
              >
                <Plus size={15} /> Add a policy
              </Button>
            </div>
          ) : null}
        </section>
      ) : (
        <section className="home-hero" aria-label="Household financial overview">
          <div className="home-hero-top">
            <span className="home-hero-eyebrow">
              {workspace.household.name} · Overview
            </span>
            <div className="home-hero-status-row">
              <span
                className="home-health-pill-mobile tabular-nums"
                aria-label={`${summary.householdReadinessPct}% household records healthy`}
              >
                <svg
                  className="home-mini-ring-svg"
                  viewBox="0 0 20 20"
                  aria-hidden="true"
                >
                  <circle className="home-mini-ring-track" cx="10" cy="10" r="7.5" />
                  <circle
                    className="home-mini-ring-progress"
                    cx="10"
                    cy="10"
                    r="7.5"
                    stroke="#0d9488"
                    strokeDasharray={2 * Math.PI * 7.5}
                    strokeDashoffset={
                      2 * Math.PI * 7.5 -
                      (summary.householdReadinessPct / 100) * (2 * Math.PI * 7.5)
                    }
                  />
                </svg>
                {summary.householdReadinessPct}% healthy
              </span>
              {workspace.household.isSampleData ? (
                <Badge tone="neutral">Sample data</Badge>
              ) : null}
              <span className="home-freshness-pill">
                <Clock size={12} aria-hidden="true" />
                Checked{' '}
                {formatRelativeAge(
                  workspace.household.settings.lastHouseholdReviewDate
                )}
              </span>
              {canWrite ? (
                <button
                  type="button"
                  className="home-review-btn"
                  onClick={handleMarkReviewed}
                >
                  {reviewedJustNow ? (
                    <>
                      <Check size={12} /> Reviewed
                    </>
                  ) : (
                    'Mark reviewed'
                  )}
                </button>
              ) : null}
            </div>
          </div>

          <div className="home-hero-main">
            <div className="home-hero-copy">
              <div className="home-hero-dual">
                <button
                  type="button"
                  className="home-hero-stat-btn"
                  onClick={() => onNavigate({ page: 'investments' })}
                  title={`Total investments: ${formatINR(summary.totalCurrentValue)}`}
                >
                  <span className="home-hero-label-row">
                    <span className="home-hero-label">Investments</span>
                    {summary.liveQuotedStocksCount > 0 ? (
                      <span className="home-live-tag">
                        <span className="home-live-dot" aria-hidden="true" />
                        Live
                      </span>
                    ) : null}
                  </span>
                  <span className="home-hero-dual-value is-assets tabular-nums">
                    {formatINR(summary.totalCurrentValue, compactIndianNumbers)}
                  </span>
                  <span className="home-hero-dual-meta">
                    {summary.activeInvestments.length}{' '}
                    {summary.activeInvestments.length === 1 ? 'holding' : 'holdings'}
                    {summary.liveStockCount > 0
                      ? ` · ${summary.liveStockCount} ${
                          summary.liveStockCount === 1 ? 'stock' : 'stocks'
                        }`
                      : ''}
                  </span>
                </button>

                <span className="home-hero-dual-divider" aria-hidden="true" />

                <button
                  type="button"
                  className="home-hero-stat-btn"
                  onClick={() => onNavigate({ page: 'loans' })}
                  title={`Total remaining loans: ${formatINR(summary.totalOutstanding)}`}
                >
                  <span className="home-hero-label-row">
                    <span className="home-hero-label">Loans remaining</span>
                    {summary.anyLoanEstimated ? (
                      <span className="home-est-tag">Est.</span>
                    ) : null}
                  </span>
                  <span className="home-hero-dual-value tabular-nums">
                    {formatINR(summary.totalOutstanding, compactIndianNumbers)}
                  </span>
                  <span className="home-hero-dual-meta tabular-nums">
                    {summary.activeLoans.length}{' '}
                    {summary.activeLoans.length === 1 ? 'active loan' : 'active loans'}
                    {summary.activeLoans.length > 0
                      ? ` · ${formatPercent(summary.paidPercent, 0)} repaid`
                      : ''}
                  </span>
                </button>
              </div>

              <div className="home-hero-sub-row tabular-nums">
                <span
                  className="home-net-chip"
                  title={`Net financial position (Investments minus Loans): ${formatSignedINR(summary.netFinancialPosition)}. Excludes home/property value and insurance cover.`}
                >
                  Net balance{' '}
                  <strong>
                    {formatSignedINR(summary.netFinancialPosition, true)}
                  </strong>
                </span>

                <span className="home-meta-chip">
                  {summary.activePolicies.length}{' '}
                  {summary.activePolicies.length === 1
                    ? 'active policy'
                    : 'active policies'}
                </span>

                {summary.totalStocksDayChangeINR !== null ? (
                  <span
                    className={`home-day-chip ${
                      summary.totalStocksDayChangeINR >= 0 ? 'is-up' : 'is-down'
                    }`}
                  >
                    {summary.totalStocksDayChangeINR >= 0 ? (
                      <ArrowUpRight size={12} />
                    ) : (
                      <ArrowDownRight size={12} />
                    )}
                    Today {formatINR(Math.abs(summary.totalStocksDayChangeINR), true)}
                    {summary.stocksDayChangePct !== null
                      ? ` (${formatPercent(Math.abs(summary.stocksDayChangePct), 2)})`
                      : ''}
                  </span>
                ) : null}
              </div>

              <div className="home-hero-note">
                Net balance compares liquid investments vs. remaining loans — property
                value and insurance cover stay separate.
              </div>
            </div>

            <div
              className="home-hero-ring-wrap"
              aria-label={`${summary.householdReadinessPct}% household records fresh and complete`}
              title="Share of active loans, investments, and insurance policies that are up to date with nominees and contacts"
            >
              <svg className="home-ring-svg" viewBox="0 0 84 84" aria-hidden="true">
                <circle className="home-ring-track" cx="42" cy="42" r={ringRadius} />
                <circle
                  className="home-ring-progress"
                  cx="42"
                  cy="42"
                  r={ringRadius}
                  stroke="#0d9488"
                  strokeDasharray={ringCircumference}
                  strokeDashoffset={ringOffset}
                />
              </svg>
              <div className="home-ring-center">
                <span className="home-ring-pct tabular-nums">
                  {summary.householdReadinessPct}%
                </span>
                <span className="home-ring-caption">healthy</span>
              </div>
            </div>
          </div>

          <div className="home-hero-dock">
            <div className="home-dock-cell">
              <span className="home-dock-label">Combined EMI</span>
              <span className="home-dock-val tabular-nums">
                {summary.totalEmi > 0 ? formatINR(summary.totalEmi) : '₹0'}
              </span>
              <span className="home-dock-sub">
                {summary.activeLoans.length}{' '}
                {summary.activeLoans.length === 1 ? 'active loan' : 'active loans'}
              </span>
            </div>

            <div className="home-dock-cell">
              <span className="home-dock-label">Portfolio return</span>
              <span
                className={`home-dock-val home-dock-val-inline tabular-nums ${
                  summary.gainLoss === null
                    ? ''
                    : summary.gainLoss >= 0
                      ? 'is-positive'
                      : 'is-negative'
                }`.trim()}
              >
                {summary.gainLoss !== null ? (
                  <>
                    {summary.gainLoss >= 0 ? (
                      <ArrowUpRight size={15} className="home-dock-arrow" aria-hidden="true" />
                    ) : (
                      <ArrowDownRight size={15} className="home-dock-arrow" aria-hidden="true" />
                    )}
                    <span>{formatINR(Math.abs(summary.gainLoss), true)}</span>
                  </>
                ) : (
                  '—'
                )}
              </span>
              <span
                className={`home-dock-sub tabular-nums ${
                  summary.gainPct === null
                    ? ''
                    : summary.gainPct >= 0
                      ? 'is-positive'
                      : 'is-negative'
                }`.trim()}
              >
                {summary.gainPct !== null
                  ? `${formatPercent(Math.abs(summary.gainPct), 1)} overall`
                  : `${summary.activeInvestments.length} holdings`}
              </span>
            </div>

            <div className="home-dock-cell">
              <span className="home-dock-label">Annual premium</span>
              <span className="home-dock-val tabular-nums">
                {summary.annualRecurringPremium > 0
                  ? formatINR(summary.annualRecurringPremium)
                  : summary.singlePaidCount > 0
                    ? 'Single-pay'
                    : summary.activePolicies.length > 0
                      ? 'Employer-paid'
                      : '₹0'}
              </span>
              <span className="home-dock-sub">
                {summary.activePolicies.length}{' '}
                {summary.activePolicies.length === 1 ? 'active cover' : 'active covers'}
              </span>
            </div>
          </div>
        </section>
      )}

      {/* Three Matching Pillar Pass Cards: Loans, Investments, Insurance */}
      <section className="stack-sm" aria-label="Core household modules">
        <div className="home-section-head">
          <h2 className="home-section-heading">Your three pillars</h2>
          <span className="home-section-sub">
            Loans · Investments · Insurance
          </span>
        </div>

        <div className="home-pillars-grid">
          {/* PILLAR 1: LOANS */}
          <article
            className="home-pillar-card"
            onClick={() => onNavigate({ page: 'loans' })}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onNavigate({ page: 'loans' });
              }
            }}
          >
            <div
              className="home-pillar-accent"
              style={{ backgroundColor: '#0d9488' }}
              aria-hidden="true"
            />
            <div
              className="home-pillar-header"
              style={{
                background: 'linear-gradient(180deg, #f0fdfa 0%, #ffffff 100%)',
              }}
            >
              <div className="home-pillar-top">
                <div className="home-pillar-id">
                  <span
                    className="home-pillar-medallion"
                    style={{ color: '#0d9488', borderColor: '#99f6e4' }}
                    aria-hidden="true"
                  >
                    <Landmark size={19} />
                  </span>
                  <div style={{ minWidth: 0 }}>
                    <span className="home-pillar-eyebrow" style={{ color: '#0f766e' }}>
                      What we owe
                    </span>
                    <h3 className="home-pillar-title">Loans</h3>
                  </div>
                </div>
                {summary.anyLoanEstimated ? (
                  <span className="home-pillar-pill is-brand">Est.</span>
                ) : (
                  <span className="home-pillar-pill is-neutral">
                    {summary.activeLoans.length} active
                  </span>
                )}
              </div>

              <div className="home-pillar-value-row">
                <div
                  className="home-pillar-value tabular-nums"
                  title={formatINR(summary.totalOutstanding)}
                >
                  {formatINR(summary.totalOutstanding, compactIndianNumbers)}
                </div>
                <span className="home-pillar-pill is-brand tabular-nums">
                  {formatPercent(summary.paidPercent, 0)} repaid
                </span>
              </div>
            </div>

            <div className="home-pillar-body">
              <div className="home-mini-bar-wrap">
                <div className="home-mini-track" aria-hidden="true">
                  <div
                    className="home-mini-fill"
                    style={{
                      width: `${summary.paidPercent}%`,
                      backgroundColor: '#0d9488',
                    }}
                  />
                </div>
                <div className="home-mini-caption tabular-nums">
                  <span>{formatINR(summary.totalRepaid, true)} repaid</span>
                  <span>
                    {summary.activeLoans.length}{' '}
                    {summary.activeLoans.length === 1 ? 'loan' : 'loans'}
                  </span>
                </div>
              </div>

              <div className="home-pillar-metrics">
                <div className="home-pillar-metric">
                  <span className="home-pillar-metric-label">Monthly EMI</span>
                  <span className="home-pillar-metric-val tabular-nums">
                    {formatINR(summary.totalEmi)}
                  </span>
                </div>
                <div className="home-pillar-metric">
                  <span className="home-pillar-metric-label">Next EMI debit</span>
                  <span className="home-pillar-metric-val truncate">
                    {summary.nextEmi
                      ? summary.nextEmi.schedule.countdownLabel
                      : 'None scheduled'}
                  </span>
                </div>
              </div>

              <div className="home-pillar-footer">
                <span>
                  {summary.staleLoans.length > 0 ? (
                    <Badge tone="stale">{summary.staleLoans.length} stale</Badge>
                  ) : summary.latestLoanDate ? (
                    `Updated ${formatRelativeAge(summary.latestLoanDate)}`
                  ) : (
                    'No active loans'
                  )}
                </span>
                <span className="home-pillar-link">
                  Loans <ChevronRight size={14} className="home-pillar-arrow" />
                </span>
              </div>
            </div>
          </article>

          {/* PILLAR 2: INVESTMENTS */}
          <article
            className="home-pillar-card"
            onClick={() => onNavigate({ page: 'investments' })}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onNavigate({ page: 'investments' });
              }
            }}
          >
            <div
              className="home-pillar-accent"
              style={{ backgroundColor: '#2563eb' }}
              aria-hidden="true"
            />
            <div
              className="home-pillar-header"
              style={{
                background: 'linear-gradient(180deg, #eff6ff 0%, #ffffff 100%)',
              }}
            >
              <div className="home-pillar-top">
                <div className="home-pillar-id">
                  <span
                    className="home-pillar-medallion"
                    style={{ color: '#2563eb', borderColor: '#bfdbfe' }}
                    aria-hidden="true"
                  >
                    <TrendingUp size={19} />
                  </span>
                  <div style={{ minWidth: 0 }}>
                    <span className="home-pillar-eyebrow" style={{ color: '#1d4ed8' }}>
                      What we own
                    </span>
                    <h3 className="home-pillar-title">Investments</h3>
                  </div>
                </div>
                {summary.liveQuotedStocksCount > 0 ? (
                  <span className="home-pillar-pill is-up">
                    <Activity size={11} /> Live
                  </span>
                ) : (
                  <span className="home-pillar-pill is-blue">
                    {summary.activeInvestments.length} holdings
                  </span>
                )}
              </div>

              <div className="home-pillar-value-row">
                <div
                  className="home-pillar-value tabular-nums"
                  title={formatINR(summary.totalCurrentValue)}
                >
                  {formatINR(summary.totalCurrentValue, compactIndianNumbers)}
                </div>
                {summary.gainLoss !== null ? (
                  <span
                    className={`home-pillar-pill tabular-nums ${
                      summary.gainLoss >= 0 ? 'is-up' : 'is-down'
                    }`}
                  >
                    {formatSignedINR(summary.gainLoss, true)}
                    {summary.gainPct !== null
                      ? ` (${formatPercent(summary.gainPct, 0)})`
                      : ''}
                  </span>
                ) : (
                  <span className="home-pillar-pill is-neutral">No cost basis</span>
                )}
              </div>
            </div>

            <div className="home-pillar-body">
              <div className="home-mini-bar-wrap">
                <div className="home-mini-track" aria-label="Asset allocation mix">
                  {summary.allocation.length > 0 ? (
                    summary.allocation.map((seg) => (
                      <div
                        key={seg.assetClass}
                        className="home-mini-fill"
                        style={{
                          width: `${Math.max(seg.pct, 3)}%`,
                          backgroundColor: ASSET_CLASS_COLORS[seg.assetClass],
                        }}
                        title={`${ASSET_CLASS_LABELS[seg.assetClass]}: ${formatINR(seg.value)}`}
                      />
                    ))
                  ) : (
                    <div className="home-mini-fill" style={{ width: '0%' }} />
                  )}
                </div>
                <div className="home-mini-caption">
                  <span className="truncate">
                    {summary.allocation.length > 0
                      ? summary.allocation
                          .slice(0, 2)
                          .map(
                            (s) =>
                              `${ASSET_CLASS_LABELS[s.assetClass]} ${formatPercent(s.pct, 0)}`
                          )
                          .join(' · ')
                      : 'Add stocks, MF, EPF or FD'}
                  </span>
                  <span>
                    {summary.liveStockCount > 0
                      ? `${summary.liveStockCount} ${
                          summary.liveStockCount === 1 ? 'stock' : 'stocks'
                        }`
                      : `${summary.activeInvestments.length} items`}
                  </span>
                </div>
              </div>

              <div className="home-pillar-metrics">
                <div className="home-pillar-metric">
                  <span className="home-pillar-metric-label">Invested</span>
                  <span className="home-pillar-metric-val tabular-nums">
                    {formatINR(summary.comparableInvested, compactIndianNumbers)}
                  </span>
                </div>
                <div className="home-pillar-metric">
                  <span className="home-pillar-metric-label">
                    {summary.liveStockCount > 0 ? 'Live stocks' : 'Top asset class'}
                  </span>
                  <span className="home-pillar-metric-val tabular-nums truncate">
                    {summary.liveStockCount > 0
                      ? formatINR(summary.totalStocksINR, compactIndianNumbers)
                      : summary.allocation[0]
                        ? ASSET_CLASS_LABELS[summary.allocation[0].assetClass]
                        : '—'}
                  </span>
                </div>
              </div>

              <div className="home-pillar-footer">
                <span>
                  {summary.staleInvestments.length > 0 ? (
                    <Badge tone="stale">
                      {summary.staleInvestments.length} stale
                    </Badge>
                  ) : summary.liveQuotedStocksCount > 0 ? (
                    'Live stocks synced'
                  ) : summary.latestValDate ? (
                    `Valued ${formatRelativeAge(summary.latestValDate)}`
                  ) : (
                    'No holdings yet'
                  )}
                </span>
                <span className="home-pillar-link">
                  Investments <ChevronRight size={14} className="home-pillar-arrow" />
                </span>
              </div>
            </div>
          </article>

          {/* PILLAR 3: INSURANCE */}
          <article
            className="home-pillar-card"
            onClick={() => onNavigate({ page: 'insurance' })}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onNavigate({ page: 'insurance' });
              }
            }}
          >
            <div
              className="home-pillar-accent"
              style={{ backgroundColor: '#0f766e' }}
              aria-hidden="true"
            />
            <div
              className="home-pillar-header"
              style={{
                background: 'linear-gradient(180deg, #ecfdf5 0%, #ffffff 100%)',
              }}
            >
              <div className="home-pillar-top">
                <div className="home-pillar-id">
                  <span
                    className="home-pillar-medallion"
                    style={{ color: '#0f766e', borderColor: '#a7f3d0' }}
                    aria-hidden="true"
                  >
                    <ShieldCheck size={19} />
                  </span>
                  <div style={{ minWidth: 0 }}>
                    <span className="home-pillar-eyebrow" style={{ color: '#047857' }}>
                      What protects us
                    </span>
                    <h3 className="home-pillar-title">Insurance</h3>
                  </div>
                </div>
                <span className="home-pillar-pill is-neutral">Non-additive</span>
              </div>

              <div className="home-pillar-value-row">
                <div className="home-pillar-value tabular-nums">
                  {summary.activePolicies.length}{' '}
                  <span className="home-pillar-unit">
                    active {summary.activePolicies.length === 1 ? 'policy' : 'policies'}
                  </span>
                </div>
                <span
                  className={`home-pillar-pill tabular-nums ${
                    summary.expiringPolicies.length > 0 ||
                    summary.missingInfoPolicies.length > 0
                      ? 'is-warn'
                      : 'is-brand'
                  }`}
                >
                  {summary.activePolicies.length > 0
                    ? `${summary.insuranceReadinessPct}% ready`
                    : 'No policies'}
                </span>
              </div>
            </div>

            <div className="home-pillar-body">
              <div className="home-mini-bar-wrap">
                <div className="home-mini-track" aria-hidden="true">
                  <div
                    className="home-mini-fill"
                    style={{
                      width: `${summary.insuranceReadinessPct}%`,
                      backgroundColor: '#0f766e',
                    }}
                  />
                </div>
                <div className="home-mini-caption">
                  <span>
                    {summary.personalPolicies.length} personal ·{' '}
                    {summary.employerPolicies.length} employer
                  </span>
                  <span>
                    {summary.missingInfoPolicies.length > 0
                      ? `${summary.missingInfoPolicies.length} gap${
                          summary.missingInfoPolicies.length === 1 ? '' : 's'
                        }`
                      : 'Nominees & contacts set'}
                  </span>
                </div>
              </div>

              <div className="home-pillar-metrics">
                <div className="home-pillar-metric">
                  <span className="home-pillar-metric-label">Annual premium</span>
                  <span className="home-pillar-metric-val tabular-nums">
                    {summary.annualRecurringPremium > 0
                      ? formatINR(summary.annualRecurringPremium)
                      : summary.singlePaidCount > 0
                        ? 'Single-pay'
                        : summary.activePolicies.length > 0
                          ? 'Employer-paid'
                          : '—'}
                  </span>
                </div>
                <div className="home-pillar-metric">
                  <span className="home-pillar-metric-label">
                    Renewals ≤ {expiryWarningMonths} mo
                  </span>
                  <span
                    className={`home-pillar-metric-val ${
                      summary.expiringPolicies.length > 0 ? 'is-warn' : ''
                    }`.trim()}
                  >
                    {summary.expiringPolicies.length === 0
                      ? 'None due'
                      : `${summary.expiringPolicies.length} expiring`}
                  </span>
                </div>
              </div>

              <div className="home-pillar-footer">
                <span>
                  {summary.latestPolicyReview
                    ? `Reviewed ${formatRelativeAge(summary.latestPolicyReview)}`
                    : 'No policies yet'}
                </span>
                <span className="home-pillar-link">
                  Insurance <ChevronRight size={14} className="home-pillar-arrow" />
                </span>
              </div>
            </div>
          </article>
        </div>
      </section>

      {/* Main 2-Column Actionable Body */}
      <div className="grid-dashboard">
        {/* Left Column: Needs Your Attention & Upcoming Reminders */}
        <div className="stack-lg">
          <div className="home-panel-card">
            <CardHeader
              title="Needs your attention"
              subtitle={
                attentionItems.length === 0
                  ? 'All active records are fresh with nominees and claim contacts'
                  : `${attentionItems.length} item${
                      attentionItems.length === 1 ? '' : 's'
                    } expiring, incomplete, or overdue for review`
              }
              action={
                attentionItems.length > 0 ? (
                  <Badge tone="warn">
                    <AlertTriangle size={12} /> {attentionItems.length}
                  </Badge>
                ) : (
                  <Badge tone="active">
                    <CheckCircle2 size={12} /> All clear
                  </Badge>
                )
              }
            />
            {attentionItems.length === 0 ? (
              <div className="card-pad text-muted" style={{ fontSize: '0.86rem' }}>
                No expiring policies, missing nominees, or stale balances right now.
              </div>
            ) : (
              <div className="list-divider">
                {attentionItems.slice(0, 6).map((item) => (
                  <div key={item.id} className="attention-row">
                    <div className="attention-left">
                      <Badge tone={item.tone}>{item.badge}</Badge>
                      <div style={{ minWidth: 0 }}>
                        <div className="attention-title">{item.title}</div>
                        <div className="attention-meta">{item.meta}</div>
                      </div>
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => onNavigate(item.route)}
                    >
                      {item.actionLabel} <ArrowRight size={13} />
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="home-panel-card">
            <CardHeader
              title="Upcoming reminders"
              subtitle="EMIs, premiums, renewals, maturities & periodic reviews"
              action={
                canWrite ? (
                  <Button variant="secondary" size="sm" onClick={onOpenAddReminder}>
                    <Plus size={14} /> Add
                  </Button>
                ) : undefined
              }
            />
            <div
              style={{
                padding: '10px 18px',
                borderBottom: '1px solid var(--border-subtle)',
              }}
            >
              <div className="filter-row">
                {(['open', 'all', 'completed'] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    className={`chip ${reminderFilter === tab ? 'active' : ''}`.trim()}
                    onClick={() => setReminderFilter(tab)}
                  >
                    {tab === 'open'
                      ? `Open (${workspace.reminders.filter((r) => r.status === 'open').length})`
                      : tab === 'completed'
                        ? `Completed (${workspace.reminders.filter((r) => r.status === 'completed').length})`
                        : `All (${workspace.reminders.length})`}
                  </button>
                ))}
              </div>
            </div>

            {filteredReminders.length === 0 ? (
              <EmptyState
                icon={<Bell size={20} />}
                title="No reminders here"
                description="Create a reminder for an upcoming EMI, policy renewal, or quarterly balance check."
              />
            ) : (
              <div className="list-divider">
                {filteredReminders.map((rem) => {
                  const overdue = rem.status === 'open' && daysUntil(rem.dueDate) < 0;
                  const soon =
                    rem.status === 'open' && !overdue && daysUntil(rem.dueDate) <= 10;
                  return (
                    <div
                      key={rem.id}
                      className={`reminder-row ${
                        rem.status === 'completed' ? 'done' : ''
                      }`.trim()}
                    >
                      <button
                        type="button"
                        className={`reminder-check ${
                          rem.status === 'completed' ? 'checked' : ''
                        }`.trim()}
                        disabled={!canWrite}
                        onClick={() => toggleReminderComplete(rem.id)}
                        aria-label={
                          rem.status === 'completed'
                            ? `Reopen reminder: ${rem.title}`
                            : `Mark reminder complete: ${rem.title}`
                        }
                      >
                        {rem.status === 'completed' ? (
                          <Check size={13} strokeWidth={3} />
                        ) : null}
                      </button>

                      <div className="reminder-content">
                        <div className="reminder-title">{rem.title}</div>
                        {rem.notes ? (
                          <p
                            className="text-muted"
                            style={{ fontSize: '0.78rem', marginTop: 2 }}
                          >
                            {rem.notes}
                          </p>
                        ) : null}
                        <div className="reminder-meta">
                          <Badge tone={overdue ? 'danger' : soon ? 'warn' : 'neutral'}>
                            {rem.status === 'completed'
                              ? `Done ${formatDate(rem.completedAt)}`
                              : formatDueCountdown(rem.dueDate)}
                          </Badge>
                          <span>{formatDate(rem.dueDate)}</span>
                          <span>·</span>
                          <span>{REMINDER_TYPE_LABELS[rem.type]}</span>
                          <span>·</span>
                          <span>{REMINDER_RECURRENCE_LABELS[rem.recurrence]}</span>
                          {rem.linkedEntityType && rem.linkedEntityId ? (
                            <button
                              type="button"
                              className="link-chip"
                              onClick={() =>
                                onNavigate({
                                  page:
                                    rem.linkedEntityType === 'loan'
                                      ? 'loans'
                                      : rem.linkedEntityType === 'insurance'
                                        ? 'insurance'
                                        : 'investments',
                                  id: rem.linkedEntityId,
                                })
                              }
                            >
                              Open record
                            </button>
                          ) : null}
                        </div>
                      </div>

                      {canWrite ? (
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`Delete reminder ${rem.title}`}
                          onClick={() => deleteReminder(rem.id)}
                        >
                          <Trash2 size={14} className="text-muted" />
                        </Button>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            )}
            <div className="reminder-disclaimer">
              Checking off a reminder only tracks your checklist — it does not pay an
              EMI, renew a policy, or move funds.
            </div>
          </div>
        </div>

        {/* Right Column: Emergency Guide & Family Access */}
        <div className="stack-lg">
          <div className="home-emergency-card">
            <div className="home-emergency-bar" aria-hidden="true" />
            <div className="home-emergency-head">
              <div className="flex-row" style={{ gap: 10 }}>
                <span className="home-emergency-medallion" aria-hidden="true">
                  <LifeBuoy size={18} />
                </span>
                <div>
                  <div
                    style={{
                      fontSize: '0.66rem',
                      fontWeight: 750,
                      textTransform: 'uppercase',
                      letterSpacing: '0.05em',
                      color: '#b91c1c',
                    }}
                  >
                    Family safety
                  </div>
                  <h2 className="card-title">Emergency Guide</h2>
                </div>
              </div>
              <Badge tone="danger">Read-only</Badge>
            </div>
            <div className="home-emergency-body">
              <p className="text-secondary" style={{ fontSize: '0.84rem' }}>
                Calm, simplified reference of loans, insurance nominees, claim contacts,
                and investment statement locations for your family.
              </p>
              <div
                className="flex-between flex-wrap"
                style={{ fontSize: '0.76rem', color: 'var(--ink-muted)' }}
              >
                <span>
                  Reviewed{' '}
                  <strong>
                    {formatDate(
                      workspace.household.settings.emergencyLastReviewedDate
                    )}
                  </strong>
                </span>
                <Button
                  variant="danger-soft"
                  size="sm"
                  onClick={() => onNavigate({ page: 'emergency' })}
                >
                  Open guide <ArrowRight size={13} />
                </Button>
              </div>
            </div>
          </div>

          <div className="home-panel-card">
            <CardHeader
              title="Family access"
              subtitle={`${workspace.members.length} active · ${
                workspace.invites.filter((i) => i.status === 'pending').length
              } pending`}
              action={
                <Button variant="soft" size="sm" onClick={onOpenShare}>
                  <UserPlus size={14} /> Share
                </Button>
              }
            />
            <div className="card-pad list-divider">
              {workspace.members.map((m) => (
                <div key={m.uid} className="family-member-mini">
                  <span className="flex-row" style={{ minWidth: 0 }}>
                    <span className="avatar-circle" aria-hidden="true">
                      {getInitials(m.displayName)}
                    </span>
                    <div style={{ minWidth: 0 }}>
                      <div className="truncate" style={{ fontWeight: 600 }}>
                        {m.displayName}
                      </div>
                      <div className="text-muted" style={{ fontSize: '0.72rem' }}>
                        {m.relationship}
                      </div>
                    </div>
                  </span>
                  <Badge
                    tone={
                      m.role === 'owner'
                        ? 'goal'
                        : m.role === 'member'
                          ? 'neutral'
                          : 'stale'
                    }
                  >
                    {MEMBER_ROLE_LABELS[m.role]}
                  </Badge>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
