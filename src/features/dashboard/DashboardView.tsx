import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  Check,
  CheckCircle2,
  Clock,
  FolderLock,
  HardDrive,
  Landmark,
  LifeBuoy,
  Plus,
  Shield,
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
import {
  isLiveStockInvestment,
  resolveInvestmentValuation,
} from '../investments/stockMath';
import type { AppRoute, AssetClass } from '../../types/finance';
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
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card, CardHeader } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { NoticeBanner } from '../../components/ui/NoticeBanner';
import './DashboardView.css';

interface DashboardViewProps {
  onNavigate: (route: AppRoute) => void;
  onOpenShare: () => void;
  onOpenAddReminder: () => void;
}

export function DashboardView({
  onNavigate,
  onOpenShare,
  onOpenAddReminder,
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

  // Aggregates computed strictly per PRD business rules
  const summary = useMemo(() => {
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
    const totalEmi = activeLoans.reduce((sum, l) => sum + l.emi, 0);
    const paidPercent =
      totalOriginal > 0
        ? Math.max(0, Math.min(100, ((totalOriginal - totalOutstanding) / totalOriginal) * 100))
        : 0;
    const latestLoanDate = activeLoans
      .map((l) => l.lastBalanceUpdateDate)
      .sort((a, b) => b.localeCompare(a))[0];
    const staleLoans = activeLoans.filter(
      (l) => l.flaggedForReview || isStaleDate(l.lastBalanceUpdateDate, staleThresholdDays)
    );

    const activePolicies = workspace.policies.filter((p) => p.status === 'active');
    const personalPolicies = activePolicies.filter((p) => !p.isEmployerProvided);
    const employerPolicies = activePolicies.filter((p) => p.isEmployerProvided);
    const expiringPolicies = activePolicies.filter((p) =>
      isExpiringWithinMonths(p.expiryDate, expiryWarningMonths)
    );
    const expiredPolicies = activePolicies.filter((p) => isExpiredDate(p.expiryDate));
    const missingInfoPolicies = activePolicies.filter(
      (p) => p.nominees.length === 0 || p.claimContacts.length === 0
    );
    const latestPolicyReview = activePolicies
      .map((p) => p.lastReviewedDate)
      .sort((a, b) => b.localeCompare(a))[0];

    const activeInvestments = workspace.investments.filter((i) => i.status === 'active');
    const resolvedInvestments = activeInvestments.map((inv) => ({
      inv,
      val: resolveInvestmentValuation(inv, quotesBySymbol, usdInrRate),
    }));
    const totalCurrentValue = resolvedInvestments.reduce(
      (sum, item) => sum + item.val.currentValueINR,
      0
    );
    // Calculate gain/loss ONLY for holdings where cost basis exists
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
    const liveQuotedStocksCount = resolvedInvestments.filter(
      (item) => item.val.isStock && item.val.unitPriceSource === 'live'
    ).length;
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

    // Asset class breakdown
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

    return {
      activeLoans,
      totalOutstanding,
      anyLoanEstimated,
      totalEmi,
      paidPercent,
      latestLoanDate,
      staleLoans,
      activePolicies,
      personalPolicies,
      employerPolicies,
      expiringPolicies,
      expiredPolicies,
      missingInfoPolicies,
      latestPolicyReview,
      activeInvestments,
      totalCurrentValue,
      comparableInvested,
      gainLoss,
      gainPct,
      missingCostCount,
      liveQuotedStocksCount,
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
      const gaps: string[] = [];
      if (p.nominees.length === 0) gaps.push('nominee');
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

  return (
    <div className="stack-lg">
      {/* Honest manual-data freshness notice */}
      <NoticeBanner
        tone="info"
        icon={<Clock size={16} />}
        action={
          canWrite ? (
            <Button variant="secondary" size="sm" onClick={handleMarkReviewed}>
              {reviewedJustNow ? (
                <>
                  <Check size={14} /> Marked reviewed
                </>
              ) : (
                'Mark reviewed today'
              )}
            </Button>
          ) : undefined
        }
      >
        <strong>Manually maintained household records.</strong> Values are not live bank,
        insurer, or market feeds. Last household check:{' '}
        <strong>{formatDate(workspace.household.settings.lastHouseholdReviewDate)}</strong>{' '}
        · Stale threshold: {staleThresholdDays} days.
        {workspace.household.isSampleData ? (
          <>
            {' '}
            <Badge tone="neutral">Illustrative sample data</Badge>
          </>
        ) : null}
      </NoticeBanner>

      {/* Primary KPI Strip — strictly separate liabilities, protection & assets */}
      <section className="grid-kpi" aria-label="Household financial snapshot">
        <button
          type="button"
          className="kpi-card"
          onClick={() => onNavigate({ page: 'loans' })}
        >
          <div className="kpi-top">
            <span className="kpi-label flex-row" style={{ gap: 6 }}>
              <span>What we owe · Loans</span>
              {summary.anyLoanEstimated ? <Badge tone="active">Est.</Badge> : null}
            </span>
            <span className="kpi-icon">
              <Landmark size={16} />
            </span>
          </div>
          <div className="kpi-value" title={formatINR(summary.totalOutstanding)}>
            {formatINR(summary.totalOutstanding, compactIndianNumbers)}
          </div>
          <div className="kpi-sub">
            <span className="tabular-nums">
              <strong>{formatINR(summary.totalEmi)}</strong> / mo EMI
            </span>
            <span>·</span>
            <span>{summary.activeLoans.length} active</span>
          </div>
          <div className="progress-track" aria-hidden="true">
            <div className="progress-fill" style={{ width: `${summary.paidPercent}%` }} />
          </div>
          <div className="kpi-footer">
            <span>
              {summary.latestLoanDate
                ? `${summary.anyLoanEstimated ? 'Verified' : 'Updated'} ${formatDate(summary.latestLoanDate)}`
                : 'No loans yet'}
            </span>
            {summary.staleLoans.length > 0 ? (
              <Badge tone="stale">{summary.staleLoans.length} stale</Badge>
            ) : (
              <span className="tabular-nums">{formatPercent(summary.paidPercent, 0)} repaid</span>
            )}
          </div>
        </button>

        <button
          type="button"
          className="kpi-card"
          onClick={() => onNavigate({ page: 'insurance' })}
        >
          <div className="kpi-top">
            <span className="kpi-label">What protects us · Insurance</span>
            <span
              className={`kpi-icon ${summary.expiringPolicies.length > 0 ? 'warn' : 'brand'}`}
            >
              <Shield size={16} />
            </span>
          </div>
          <div className="kpi-value">
            {summary.activePolicies.length}{' '}
            <span style={{ fontSize: '0.98rem', fontWeight: 550, color: 'var(--ink-secondary)' }}>
              active {summary.activePolicies.length === 1 ? 'policy' : 'policies'}
            </span>
          </div>
          <div className="kpi-sub">
            <span>{summary.personalPolicies.length} personal / loan cover</span>
            <span>·</span>
            <span>{summary.employerPolicies.length} employer</span>
          </div>
          <div className="flex-row flex-wrap">
            {summary.expiringPolicies.length > 0 ? (
              <Badge tone="warn">
                {summary.expiringPolicies.length} expiring ≤ {expiryWarningMonths} mo
              </Badge>
            ) : (
              <Badge tone="active">None expiring soon</Badge>
            )}
            {summary.missingInfoPolicies.length > 0 ? (
              <Badge tone="danger">
                {summary.missingInfoPolicies.length} missing details
              </Badge>
            ) : null}
          </div>
          <div className="kpi-footer">
            <span>
              {summary.latestPolicyReview
                ? `Reviewed ${formatDate(summary.latestPolicyReview)}`
                : 'No policies yet'}
            </span>
            <span>Non-additive</span>
          </div>
        </button>

        <button
          type="button"
          className="kpi-card"
          onClick={() => onNavigate({ page: 'investments' })}
        >
          <div className="kpi-top">
            <span className="kpi-label flex-row" style={{ gap: 6 }}>
              <span>What we own · Investments</span>
              {summary.liveQuotedStocksCount > 0 ? (
                <Badge tone="active">Live</Badge>
              ) : null}
            </span>
            <span className="kpi-icon brand">
              <TrendingUp size={16} />
            </span>
          </div>
          <div className="kpi-value" title={formatINR(summary.totalCurrentValue)}>
            {formatINR(summary.totalCurrentValue, compactIndianNumbers)}
          </div>
          <div className="kpi-sub">
            <span className="tabular-nums">
              Invested {formatINR(summary.comparableInvested, compactIndianNumbers)}
            </span>
            {summary.gainLoss !== null ? (
              <span
                className={`tabular-nums ${summary.gainLoss >= 0 ? 'text-positive' : 'text-danger'}`}
                style={{ fontWeight: 600 }}
              >
                {formatSignedINR(summary.gainLoss, true)}
                {summary.gainPct !== null ? ` (${formatPercent(summary.gainPct)})` : ''}
              </span>
            ) : null}
          </div>
          {summary.missingCostCount > 0 ? (
            <div style={{ fontSize: '0.72rem', color: 'var(--ink-muted)' }}>
              Gain/loss excludes {summary.missingCostCount} holding without cost basis
            </div>
          ) : null}
          <div className="kpi-footer">
            <span>
              {summary.latestValDate
                ? `Latest valuation ${formatDate(summary.latestValDate)}`
                : 'No holdings yet'}
            </span>
            {summary.staleInvestments.length > 0 ? (
              <Badge tone="stale">{summary.staleInvestments.length} stale</Badge>
            ) : (
              <Badge tone="active">Fresh</Badge>
            )}
          </div>
        </button>
      </section>

      {/* Main 2-column actionable body */}
      <div className="grid-dashboard">
        {/* Left column: Upcoming Reminders & Needs Attention */}
        <div className="stack-lg">
          {/* Actionable Freshness & Expiry Attention Card */}
          <Card>
            <CardHeader
              title="Needs your attention"
              subtitle={
                attentionItems.length === 0
                  ? 'All active records are up to date with nominees and claim contacts'
                  : `${attentionItems.length} item${attentionItems.length === 1 ? '' : 's'} expiring, incomplete, or overdue for review`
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
          </Card>

          {/* Chronological Reminders */}
          <Card>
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
            <div style={{ padding: '10px 18px', borderBottom: '1px solid var(--border-subtle)' }}>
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
                      className={`reminder-row ${rem.status === 'completed' ? 'done' : ''}`.trim()}
                    >
                      <button
                        type="button"
                        className={`reminder-check ${rem.status === 'completed' ? 'checked' : ''}`.trim()}
                        disabled={!canWrite}
                        onClick={() => toggleReminderComplete(rem.id)}
                        aria-label={
                          rem.status === 'completed'
                            ? `Reopen reminder: ${rem.title}`
                            : `Mark reminder complete: ${rem.title}`
                        }
                      >
                        {rem.status === 'completed' ? <Check size={13} strokeWidth={3} /> : null}
                      </button>

                      <div className="reminder-content">
                        <div className="reminder-title">{rem.title}</div>
                        {rem.notes ? (
                          <p className="text-muted" style={{ fontSize: '0.78rem', marginTop: 2 }}>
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
              Checking off a reminder only tracks your review checklist — it does not pay
              an EMI, renew a policy, or transfer funds.
            </div>
          </Card>
        </div>

        {/* Right column: Emergency Guide, Asset Mix, Google Drive Vault & Family Sharing */}
        <div className="stack-lg">
          {/* Emergency Guide Card */}
          <div className="emergency-quick-card">
            <div className="flex-between">
              <div className="flex-row" style={{ color: 'var(--status-danger-ink)', fontWeight: 700 }}>
                <LifeBuoy size={18} />
                <span>Emergency Guide</span>
              </div>
              <Badge tone="danger">Read-only</Badge>
            </div>
            <p className="text-secondary" style={{ fontSize: '0.83rem' }}>
              Simplified overview of loans, policies, nominees, claim contacts, and Google
              Drive document locations for your spouse and family.
            </p>
            <div className="flex-between" style={{ fontSize: '0.76rem', color: 'var(--ink-muted)' }}>
              <span>
                Last reviewed{' '}
                <strong>{formatDate(workspace.household.settings.emergencyLastReviewedDate)}</strong>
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

          {/* Recorded Investment Mix */}
          <Card padded>
            <div className="flex-between" style={{ marginBottom: 12 }}>
              <div>
                <h2 className="card-title">Investment mix</h2>
                <p className="card-subtitle">
                  {summary.liveQuotedStocksCount > 0
                    ? 'Live stocks + snapshots · excl. insurance'
                    : 'Manual snapshots · excl. insurance cover'}
                </p>
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => onNavigate({ page: 'investments' })}
              >
                View all
              </Button>
            </div>

            {summary.allocation.length === 0 ? (
              <p className="text-muted" style={{ fontSize: '0.84rem' }}>
                Add investments to see your asset class breakdown.
              </p>
            ) : (
              <>
                <div className="alloc-bar" aria-label="Asset allocation bar">
                  {summary.allocation.map((seg) => (
                    <div
                      key={seg.assetClass}
                      className="alloc-segment"
                      style={{
                        width: `${Math.max(seg.pct, 2)}%`,
                        backgroundColor: ASSET_CLASS_COLORS[seg.assetClass],
                      }}
                      title={`${ASSET_CLASS_LABELS[seg.assetClass]}: ${formatINR(seg.value)} (${formatPercent(seg.pct)})`}
                    />
                  ))}
                </div>
                <div className="alloc-legend">
                  {summary.allocation.map((seg) => (
                    <div key={seg.assetClass} className="alloc-legend-item">
                      <span className="flex-row" style={{ gap: 6, minWidth: 0 }}>
                        <span
                          className="alloc-dot"
                          style={{ backgroundColor: ASSET_CLASS_COLORS[seg.assetClass] }}
                        />
                        <span className="truncate">{ASSET_CLASS_LABELS[seg.assetClass]}</span>
                      </span>
                      <span className="tabular-nums text-secondary" style={{ fontWeight: 600 }}>
                        {formatPercent(seg.pct, 0)}
                      </span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </Card>

          {/* Google Drive Document Vault Status */}
          <Card padded className="drive-quick-card">
            <div className="flex-between">
              <div className="flex-row">
                <FolderLock size={17} className="text-positive" />
                <div>
                  <h2 className="card-title">Google Drive Vault</h2>
                  <p className="card-subtitle">
                    /{workspace.household.drive.rootFolderName}
                  </p>
                </div>
              </div>
              <Badge tone={workspace.household.drive.connected ? 'active' : 'warn'}>
                {workspace.household.drive.connected ? 'Private' : 'Not linked'}
              </Badge>
            </div>
            <div className="flex-between text-secondary" style={{ fontSize: '0.83rem' }}>
              <span className="flex-row" style={{ gap: 6 }}>
                <HardDrive size={14} className="text-muted" />
                {workspace.documents.length} linked{' '}
                {workspace.documents.length === 1 ? 'document' : 'documents'}
              </span>
              <span className="text-muted" style={{ fontSize: '0.75rem' }}>
                No public links
              </span>
            </div>
            <Button
              variant="secondary"
              size="sm"
              fullWidth
              onClick={() => onNavigate({ page: 'documents' })}
            >
              Browse documents <ArrowRight size={13} />
            </Button>
          </Card>

          {/* Family Sharing Summary */}
          <Card padded>
            <div className="flex-between" style={{ marginBottom: 12 }}>
              <div>
                <h2 className="card-title">Family access</h2>
                <p className="card-subtitle">
                  {workspace.members.length} active ·{' '}
                  {workspace.invites.filter((i) => i.status === 'pending').length} pending
                </p>
              </div>
              <Button variant="soft" size="sm" onClick={onOpenShare}>
                <UserPlus size={14} /> Share
              </Button>
            </div>
            <div className="stack-sm">
              {workspace.members.map((m) => (
                <div key={m.uid} className="family-member-mini">
                  <span className="flex-row" style={{ minWidth: 0 }}>
                    <span className="avatar-circle" aria-hidden="true">
                      {getInitials(m.displayName)}
                    </span>
                    <span className="truncate" style={{ fontWeight: 550 }}>
                      {m.displayName}
                    </span>
                  </span>
                  <Badge tone={m.role === 'owner' ? 'goal' : m.role === 'member' ? 'neutral' : 'stale'}>
                    {MEMBER_ROLE_LABELS[m.role]}
                  </Badge>
                </div>
              ))}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
