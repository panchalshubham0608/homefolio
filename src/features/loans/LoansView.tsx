import { useMemo, useState } from 'react';
import {
  CalendarClock,
  CheckCircle2,
  ChevronRight,
  FolderLock,
  Plus,
  Shield,
  Target,
  TrendingDown,
} from 'lucide-react';
import { useHousehold } from '../../context/HouseholdContext';
import { LOAN_TYPE_LABELS, RATE_TYPE_LABELS } from '../../data/labels';
import type { AppRoute } from '../../types/finance';
import {
  formatDate,
  formatINR,
  formatMonthYear,
  formatOrdinalDay,
  formatPercent,
  formatRelativeAge,
  formatTenure,
  isStaleDate,
} from '../../utils/format';
import {
  estimateCurrentLoanBalance,
  type LoanBalanceEstimate,
} from '../../utils/loanEstimate';
import { Badge, MemberOwnersChip } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { InstitutionMark, InstitutionPill } from '../../components/ui/InstitutionBadge';
import { MaskedField } from '../../components/ui/MaskedField';
import {
  LOAN_VISUAL_META,
  getNextEmiSchedule,
  resolveLoanOwners,
} from './loanVisuals';
import { LoanDetailView } from './LoanDetailView';
import { LoanFormDrawer } from './LoanFormDrawer';
import './LoansView.css';

interface LoansViewProps {
  selectedId?: string;
  onNavigate: (route: AppRoute) => void;
}

const HERO_SEGMENT_COLORS = [
  '#0d9488',
  '#14b8a6',
  '#2dd4bf',
  '#0f766e',
  '#34d399',
  '#5eead4',
];

export function LoansView({ selectedId, onNavigate }: LoansViewProps) {
  const { workspace, canWrite } = useHousehold();
  const [showArchived, setShowArchived] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);

  const selectedLoan = selectedId
    ? workspace.loans.find((l) => l.id === selectedId)
    : undefined;

  const { staleThresholdDays, compactIndianNumbers } = workspace.household.settings;

  const estimatesByLoanId = useMemo(() => {
    const map = new Map<string, LoanBalanceEstimate>();
    for (const loan of workspace.loans) {
      map.set(loan.id, estimateCurrentLoanBalance(loan, workspace.loanEvents));
    }
    return map;
  }, [workspace.loans, workspace.loanEvents]);

  const summary = useMemo(() => {
    const active = workspace.loans.filter((l) => l.status === 'active');
    const getEst = (loanId: string, fallback: number) =>
      estimatesByLoanId.get(loanId)?.estimatedPrincipal ?? fallback;
    const totalOutstanding = active.reduce(
      (s, l) => s + getEst(l.id, l.outstandingPrincipal),
      0
    );
    const totalAnchorOutstanding = active.reduce(
      (s, l) => s + l.outstandingPrincipal,
      0
    );
    const anyEstimated = active.some(
      (l) => estimatesByLoanId.get(l.id)?.isEstimated
    );
    const totalOriginal = active.reduce((s, l) => s + l.principalOriginal, 0);
    const totalRepaid = Math.max(0, totalOriginal - totalOutstanding);
    const overallPaidPct =
      totalOriginal > 0
        ? Math.max(0, Math.min(100, (totalRepaid / totalOriginal) * 100))
        : 0;
    const totalEmi = active.reduce((s, l) => s + l.emi, 0);
    const latestUpdate = active
      .map((l) => l.lastBalanceUpdateDate)
      .sort((a, b) => b.localeCompare(a))[0];

    const upcomingEmis = active
      .filter((l) => l.emi > 0)
      .map((loan) => ({
        loan,
        schedule: getNextEmiSchedule(loan.dueDay),
      }))
      .sort((a, b) => a.schedule.daysAway - b.schedule.daysAway);

    const composition = active
      .map((loan) => ({
        loan,
        currentBalance: getEst(loan.id, loan.outstandingPrincipal),
      }))
      .filter((item) => item.currentBalance > 0)
      .sort((a, b) => b.currentBalance - a.currentBalance)
      .map((item, idx) => ({
        loan: item.loan,
        sharePct:
          totalOutstanding > 0
            ? (item.currentBalance / totalOutstanding) * 100
            : 0,
        color: HERO_SEGMENT_COLORS[idx % HERO_SEGMENT_COLORS.length],
      }));

    return {
      count: active.length,
      archivedCount: workspace.loans.length - active.length,
      totalOutstanding,
      totalAnchorOutstanding,
      anyEstimated,
      totalOriginal,
      totalRepaid,
      overallPaidPct,
      totalEmi,
      latestUpdate,
      upcomingEmis,
      composition,
    };
  }, [workspace.loans, estimatesByLoanId]);

  const effectiveShowArchived =
    showArchived || (summary.count === 0 && summary.archivedCount > 0);

  const visibleLoans = useMemo(
    () =>
      workspace.loans.filter(
        (loan) => effectiveShowArchived || loan.status !== 'archived'
      ),
    [workspace.loans, effectiveShowArchived]
  );

  if (selectedLoan) {
    return <LoanDetailView loan={selectedLoan} onNavigate={onNavigate} />;
  }

  // SVG Circular Payoff Ring math (r = 34, circumference ≈ 213.63)
  const ringRadius = 34;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset =
    ringCircumference - (summary.overallPaidPct / 100) * ringCircumference;

  // Clean unified empty state when the household has zero loans recorded
  if (workspace.loans.length === 0) {
    return (
      <div className="loans-page stack-lg">
        <section className="loans-empty-bento" aria-label="No loans recorded">
          <span className="loans-empty-bento-icon" aria-hidden="true">
            <CheckCircle2 size={26} />
          </span>
          <span className="loans-hero-eyebrow">No active liabilities</span>
          <h2 className="loans-empty-bento-title">
            Your household has no loans tracked yet
          </h2>
          <p className="loans-empty-bento-desc">
            Add home, vehicle, education, or personal loans whenever you need to monitor
            combined remaining balances, monthly EMIs, prepayments, and linked insurance cover.
          </p>

          <div className="loans-empty-highlights" aria-hidden="true">
            <span className="loans-empty-pill">
              <TrendingDown size={13} /> Payoff progress
            </span>
            <span className="loans-empty-pill">
              <CalendarClock size={13} /> Monthly EMI rail
            </span>
            <span className="loans-empty-pill">
              <Shield size={13} /> Linked loan cover
            </span>
          </div>

          {canWrite ? (
            <div className="loans-empty-bento-action">
              <Button variant="primary" size="lg" onClick={() => setDrawerOpen(true)}>
                <Plus size={16} /> Add your first loan
              </Button>
            </div>
          ) : null}
        </section>

        {drawerOpen ? (
          <LoanFormDrawer
            open={drawerOpen}
            onClose={() => setDrawerOpen(false)}
            onSaved={(id) => onNavigate({ page: 'loans', id })}
          />
        ) : null}
      </div>
    );
  }

  return (
    <div className="loans-page stack-lg">
      {/* Collective Household Liabilities Hero (debt-free message when only archived loans exist) */}
      <section className="loans-hero" aria-label="Household liabilities overview">
        {summary.count === 0 ? (
          <div className="loans-hero-empty">
            <span className="loans-hero-empty-icon" aria-hidden="true">
              <CheckCircle2 size={24} />
            </span>
            <div className="loans-hero-empty-copy">
              <span className="loans-hero-eyebrow">No active liabilities</span>
              <h2 className="loans-hero-empty-title">
                Your household has no active loans right now
              </h2>
              <p className="loans-hero-empty-desc">
                All {summary.archivedCount}{' '}
                {summary.archivedCount === 1 ? 'recorded loan is' : 'recorded loans are'}{' '}
                archived below for household history.
              </p>
            </div>
          </div>
        ) : (
          <>
            <div className="loans-hero-top">
              <span className="loans-hero-eyebrow">
                Active liabilities · {summary.count}{' '}
                {summary.count === 1 ? 'loan' : 'loans'}
              </span>
              {summary.latestUpdate ? (
                <span className="loans-hero-freshness">
                  Updated {formatRelativeAge(summary.latestUpdate)}
                </span>
              ) : null}
            </div>

            <div className="loans-hero-main">
              <div className="loans-hero-balance-col">
                <div className="loans-hero-label-row">
                  <span className="loans-hero-label">
                    {summary.anyEstimated
                      ? 'Estimated remaining principal'
                      : 'Total remaining principal'}
                  </span>
                  {summary.anyEstimated ? (
                    <span
                      className="loans-est-badge"
                      title="Includes reducing-balance EMI projections since your last verified statements"
                    >
                      Est.
                    </span>
                  ) : null}
                </div>
                <div className="loans-hero-value tabular-nums">
                  {formatINR(summary.totalOutstanding, compactIndianNumbers)}
                </div>
                <div className="loans-hero-sub tabular-nums">
                  <strong className="loans-hero-repaid-highlight">
                    {formatINR(summary.totalRepaid, true)} repaid
                  </strong>{' '}
                  of {formatINR(summary.totalOriginal, true)} sanctioned
                </div>
                {summary.anyEstimated && summary.latestUpdate ? (
                  <div className="loans-hero-verified-note tabular-nums">
                    Last verified {formatINR(summary.totalAnchorOutstanding, true)} ·{' '}
                    {formatDate(summary.latestUpdate)}
                  </div>
                ) : null}
              </div>

              <div
                className="loans-hero-ring-wrap"
                aria-label={`${Math.round(summary.overallPaidPct)}% of total principal repaid`}
              >
                <svg className="loans-ring-svg" viewBox="0 0 84 84" aria-hidden="true">
                  <circle
                    className="loans-ring-track"
                    cx="42"
                    cy="42"
                    r={ringRadius}
                  />
                  <circle
                    className="loans-ring-progress"
                    cx="42"
                    cy="42"
                    r={ringRadius}
                    stroke="#0d9488"
                    strokeDasharray={ringCircumference}
                    strokeDashoffset={ringOffset}
                  />
                </svg>
                <div className="loans-ring-center">
                  <span className="loans-ring-pct tabular-nums">
                    {Math.round(summary.overallPaidPct)}%
                  </span>
                  <span className="loans-ring-caption">repaid</span>
                </div>
              </div>
            </div>

            {/* Debt Mix Bar when 2+ active loans exist */}
            {summary.composition.length >= 2 ? (
              <div className="loans-hero-mix">
                <div className="loans-mix-bar" aria-hidden="true">
                  {summary.composition.map((item) => (
                    <button
                      key={item.loan.id}
                      type="button"
                      className="loans-mix-segment"
                      style={{
                        width: `${Math.max(4, item.sharePct)}%`,
                        backgroundColor: item.color,
                      }}
                      title={`${item.loan.name}: ${formatPercent(item.sharePct, 0)}`}
                      onClick={() => onNavigate({ page: 'loans', id: item.loan.id })}
                      aria-label={`Open ${item.loan.name}`}
                    />
                  ))}
                </div>
                <div className="loans-mix-legend">
                  {summary.composition.slice(0, 4).map((item) => (
                    <button
                      key={item.loan.id}
                      type="button"
                      className="loans-mix-pill"
                      onClick={() => onNavigate({ page: 'loans', id: item.loan.id })}
                    >
                      <span
                        className="loans-mix-dot"
                        style={{ backgroundColor: item.color }}
                        aria-hidden="true"
                      />
                      <span className="loans-mix-name truncate">
                        {LOAN_VISUAL_META[item.loan.type].short}
                      </span>
                      <span className="loans-mix-share tabular-nums">
                        {Math.round(item.sharePct)}%
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            {/* Strictly Collective 3-Metric Dock */}
            <div className="loans-hero-dock">
              <div className="loans-dock-cell">
                <span className="loans-dock-label">Combined EMI</span>
                <span className="loans-dock-val tabular-nums">
                  {formatINR(summary.totalEmi)}
                </span>
              </div>
              <div className="loans-dock-cell">
                <span className="loans-dock-label">Total repaid</span>
                <span className="loans-dock-val tabular-nums">
                  {formatINR(summary.totalRepaid, true)}
                </span>
              </div>
              <div className="loans-dock-cell">
                <span className="loans-dock-label">Total sanctioned</span>
                <span className="loans-dock-val tabular-nums">
                  {formatINR(summary.totalOriginal, true)}
                </span>
              </div>
            </div>
          </>
        )}
      </section>

      {/* Interactive Upcoming EMI Calendar Rail */}
      {summary.upcomingEmis.length > 0 ? (
        <section className="loans-emi-section" aria-label="Upcoming EMI schedule">
          <div className="loans-section-head">
            <h2 className="loans-section-title">
              <CalendarClock size={15} aria-hidden="true" />
              Upcoming EMI debits
            </h2>
            <span className="loans-section-meta">
              {summary.upcomingEmis.length}{' '}
              {summary.upcomingEmis.length === 1 ? 'debit' : 'debits'} / mo
            </span>
          </div>
          <div className="loans-emi-rail">
            {summary.upcomingEmis.map(({ loan, schedule }) => {
              const emiVisual = LOAN_VISUAL_META[loan.type];
              const isUrgent =
                schedule.urgency === 'today' || schedule.urgency === 'soon';
              return (
                <button
                  key={loan.id}
                  type="button"
                  className={`loans-emi-tile urgency-${schedule.urgency}`}
                  onClick={() => onNavigate({ page: 'loans', id: loan.id })}
                >
                  <div
                    className="loans-emi-cal"
                    style={
                      isUrgent
                        ? undefined
                        : {
                            backgroundColor: emiVisual.softBg,
                            color: emiVisual.accent,
                            borderColor: emiVisual.border,
                          }
                    }
                  >
                    <span className="loans-emi-cal-month">{schedule.monthShort}</span>
                    <span className="loans-emi-cal-day tabular-nums">
                      {schedule.dayNumber}
                    </span>
                  </div>
                  <div className="loans-emi-info">
                    <div className="loans-emi-title-row">
                      <InstitutionMark name={loan.lender} size="xs" />
                      <span className="loans-emi-name">{loan.name}</span>
                    </div>
                    <div className="loans-emi-row">
                      <strong className="loans-emi-amount tabular-nums">
                        {formatINR(loan.emi)}
                      </strong>
                      <span className={`loans-emi-badge urgency-${schedule.urgency}`}>
                        {schedule.countdownLabel}
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      ) : null}

      {/* Compact Loans List Header + External Add Loan CTA */}
      <div className="loans-list-header">
        <h2 className="loans-list-heading">
          {summary.count === 0
            ? `Archived loans (${visibleLoans.length})`
            : `Your loans (${visibleLoans.length})`}
        </h2>
        <div className="flex-row" style={{ gap: 8 }}>
          {summary.count > 0 && summary.archivedCount > 0 ? (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setShowArchived((prev) => !prev)}
            >
              {showArchived
                ? 'Hide archived'
                : `Archived (${summary.archivedCount})`}
            </Button>
          ) : null}
          {canWrite ? (
            <Button variant="primary" size="sm" onClick={() => setDrawerOpen(true)}>
              <Plus size={15} /> Add loan
            </Button>
          ) : null}
        </div>
      </div>

      {/* Modern Tactile Loan Cards */}
      <div className="loans-card-list">
        {visibleLoans.map((loan) => {
            const loanOwners = resolveLoanOwners(loan, workspace.members);
            const visual = LOAN_VISUAL_META[loan.type];
            const TypeIcon = visual.Icon;
            const estimate =
              estimatesByLoanId.get(loan.id) ??
              estimateCurrentLoanBalance(loan, workspace.loanEvents);
            const stale =
              loan.status === 'active' &&
              isStaleDate(loan.lastBalanceUpdateDate, staleThresholdDays);
            const paidAmount = Math.max(
              0,
              loan.principalOriginal - estimate.estimatedPrincipal
            );
            const paidPct =
              loan.principalOriginal > 0
                ? Math.max(
                    0,
                    Math.min(100, (paidAmount / loan.principalOriginal) * 100)
                  )
                : 0;
            const emiSchedule =
              loan.status === 'active' && loan.emi > 0
                ? getNextEmiSchedule(loan.dueDay)
                : null;
            const linkedPoliciesCount = workspace.policies.filter(
              (p) =>
                loan.linkedPolicyIds.includes(p.id) ||
                p.linkedLoanIds.includes(loan.id)
            ).length;
            const linkedDocsCount = workspace.documents.filter((d) =>
              d.links.some(
                (lnk) => lnk.entityType === 'loan' && lnk.entityId === loan.id
              )
            ).length;

            return (
              <article
                key={loan.id}
                className={`loan-modern-card ${
                  loan.status === 'archived' ? 'is-archived' : ''
                }`.trim()}
                onClick={() => onNavigate({ page: 'loans', id: loan.id })}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onNavigate({ page: 'loans', id: loan.id });
                  }
                }}
              >
                {/* Clean Single-Color Top Accent Strip */}
                <div
                  className="loan-pass-accent-bar"
                  style={{
                    backgroundColor:
                      loan.status === 'archived' ? '#cbd5e1' : visual.accent,
                  }}
                  aria-hidden="true"
                />

                {/* Airy Soft-Tinted Pass Header */}
                <div
                  className="loan-pass-header"
                  style={{
                    background:
                      loan.status === 'archived'
                        ? '#f8fafc'
                        : `linear-gradient(180deg, ${visual.softBg} 0%, #ffffff 100%)`,
                  }}
                >
                  <div className="loan-modern-head">
                    <div className="loan-modern-identity">
                      <span
                        className="loan-type-medallion"
                        style={{
                          backgroundColor: '#ffffff',
                          color:
                            loan.status === 'archived' ? '#64748b' : visual.accent,
                          borderColor:
                            loan.status === 'archived' ? '#e2e8f0' : visual.border,
                        }}
                        aria-hidden="true"
                      >
                        <TypeIcon size={20} />
                      </span>

                      <div className="loan-modern-title-col">
                        <div className="loan-pass-eyebrow-row">
                          <span
                            className="loan-pass-type-chip"
                            style={{
                              backgroundColor: visual.softBg,
                              color: visual.accent,
                              borderColor: visual.border,
                            }}
                          >
                            {LOAN_TYPE_LABELS[loan.type]}
                          </span>
                          <InstitutionPill name={loan.lender} size="xs" />
                        </div>
                        <h2 className="loan-modern-title">{loan.name}</h2>
                        <div className="loan-modern-sub">
                          <MaskedField value={loan.accountRef} label="account reference" />
                          {loan.assetAssociation ? (
                            <span className="loan-pass-asset">
                              · {loan.assetAssociation}
                            </span>
                          ) : null}
                        </div>
                      </div>
                    </div>

                    <div className="loan-modern-balance-col">
                      <div className="loan-modern-balance-row">
                        {estimate.isEstimated ? (
                          <span
                            className="loans-est-badge"
                            title={`Projected after ${estimate.emisElapsed} ${estimate.emisElapsed === 1 ? 'EMI' : 'EMIs'} since ${formatDate(estimate.anchorDate)}`}
                          >
                            Est.
                          </span>
                        ) : null}
                        <div className="loan-modern-balance tabular-nums">
                          {formatINR(estimate.estimatedPrincipal, compactIndianNumbers)}
                        </div>
                      </div>
                      <div className="loan-modern-balance-meta">
                        <span
                          className="loan-modern-repaid-tag tabular-nums"
                          style={{
                            backgroundColor: visual.softBg,
                            color: visual.accent,
                            borderColor: visual.border,
                          }}
                        >
                          {formatPercent(paidPct, 0)} repaid
                        </span>
                        {estimate.isEstimated ? (
                          <span className="loan-modern-verified-sub">
                            Verified {formatDate(estimate.anchorDate)}
                          </span>
                        ) : null}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Crisp White Pass Body */}
                <div className="loan-pass-body">
                  {/* Live Chips: Members, Status, Next EMI, Household Goal */}
                  <div className="loan-modern-chips">
                    <MemberOwnersChip
                      owners={loanOwners}
                      allMembers={workspace.members}
                    />
                    {loan.status === 'archived' ? (
                      <Badge tone="stale">Archived</Badge>
                    ) : loan.flaggedForReview ? (
                      <Badge tone="warn">Needs review</Badge>
                    ) : stale ? (
                      <Badge tone="stale">Stale</Badge>
                    ) : null}
                    {emiSchedule ? (
                      <span
                        className={`loan-due-pill urgency-${emiSchedule.urgency}`}
                      >
                        EMI {formatOrdinalDay(loan.dueDay)} ·{' '}
                        {emiSchedule.countdownLabel}
                      </span>
                    ) : null}
                    {loan.targetClosureDate ? (
                      <Badge tone="goal">
                        <Target size={11} /> Goal:{' '}
                        {formatMonthYear(loan.targetClosureDate)}
                      </Badge>
                    ) : null}
                  </div>

                  {/* Clean Single-Hue Payoff Progress Bar */}
                  <div className="loan-modern-progress-block">
                    <div className="loan-modern-progress-track" aria-hidden="true">
                      <div
                        className="loan-modern-progress-fill"
                        style={{
                          width: `${paidPct}%`,
                          backgroundColor: visual.accent,
                        }}
                      />
                    </div>
                    <div className="loan-modern-progress-meta tabular-nums">
                      <span>
                        <strong className="loan-progress-paid-strong">
                          {formatINR(paidAmount, true)}
                        </strong>{' '}
                        principal paid
                      </span>
                      <span>of {formatINR(loan.principalOriginal, true)}</span>
                    </div>
                  </div>

                  {/* Tactile 3-Column Metrics Dock */}
                  <div className="loan-modern-metrics">
                    <div className="loan-modern-metric">
                      <span className="loan-metric-label">Monthly EMI</span>
                      <span className="loan-metric-val">
                        {formatINR(loan.emi)}
                      </span>
                    </div>
                    <div className="loan-modern-metric">
                      <span className="loan-metric-label">Interest rate</span>
                      <span className="loan-metric-val">
                        {formatPercent(loan.interestRate, 2)}{' '}
                        <span className="loan-metric-sub">
                          {RATE_TYPE_LABELS[loan.rateType]}
                        </span>
                      </span>
                    </div>
                    <div className="loan-modern-metric">
                      <span className="loan-metric-label">Contractual end</span>
                      <span className="loan-metric-val">
                        {formatMonthYear(loan.contractualEndDate)}{' '}
                        {estimate.estimatedRemainingMonths > 0 ? (
                          <span className="loan-metric-sub">
                            · {formatTenure(estimate.estimatedRemainingMonths)}
                          </span>
                        ) : null}
                      </span>
                    </div>
                  </div>

                  {/* Footer with protection/doc badges and tap affordance */}
                  <div className="loan-modern-footer">
                    <div className="loan-modern-footer-left">
                      <span className="loan-footer-pill">
                        <Shield size={12} />
                        {linkedPoliciesCount}{' '}
                        {linkedPoliciesCount === 1 ? 'policy' : 'policies'}
                      </span>
                      <span className="loan-footer-pill">
                        <FolderLock size={12} />
                        {linkedDocsCount}{' '}
                        {linkedDocsCount === 1 ? 'doc' : 'docs'}
                      </span>
                    </div>
                    <div className="loan-modern-footer-right">
                      <span>Updated {formatRelativeAge(loan.lastBalanceUpdateDate)}</span>
                      <ChevronRight size={15} className="loan-card-arrow" />
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>

      {drawerOpen ? (
        <LoanFormDrawer
          open={drawerOpen}
          onClose={() => setDrawerOpen(false)}
          onSaved={(id) => onNavigate({ page: 'loans', id })}
        />
      ) : null}
    </div>
  );
}
