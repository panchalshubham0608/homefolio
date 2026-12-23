import { useMemo, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  Calendar,
  Check,
  CheckCircle2,
  ChevronRight,
  Circle,
  Copy,
  Edit3,
  FileText,
  Flag,
  Landmark,
  Paperclip,
  Percent,
  Plus,
  RefreshCw,
  Shield,
  Target,
  Trash2,
  TrendingDown,
  Upload,
} from 'lucide-react';
import { useHousehold } from '../../context/HouseholdContext';
import {
  LOAN_EVENT_LABELS,
  LOAN_TYPE_LABELS,
  RATE_TYPE_LABELS,
  REPAYMENT_DEBIT_MODE_LABELS,
} from '../../data/labels';
import type {
  AppRoute,
  HouseholdDocument,
  Loan,
  LoanEvent,
  LoanEventType,
} from '../../types/finance';
import {
  formatDate,
  formatINR,
  formatMonthYear,
  formatOrdinalDay,
  formatPercent,
  formatRelativeAge,
  formatTenure,
  isStaleDate,
  parseISODate,
} from '../../utils/format';
import { Badge, MemberOwnersChip } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card, CardHeader } from '../../components/ui/Card';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import {
  InstitutionMark,
  InstitutionPill,
} from '../../components/ui/InstitutionBadge';
import { resolveInstitutionBrand } from '../../components/ui/institutionPalette';
import { MaskedField } from '../../components/ui/MaskedField';
import { NoticeBanner } from '../../components/ui/NoticeBanner';
import {
  LOAN_VISUAL_META,
  getNextEmiSchedule,
  resolveLoanOwners,
  resolveRepaymentAccountHolders,
} from './loanVisuals';
import {
  buildLoanDriveFolderPath,
  formatFinancialYearLabel,
  getIndianFinancialYearForDate,
  resolveDocumentFinancialYear,
  resolveLoanDocumentChecklist,
  type LoanMustHaveDocSpec,
} from './loanDocuments';
import { estimateCurrentLoanBalance } from '../../utils/loanEstimate';
import { DocumentPreviewModal } from '../documents/DocumentPreviewModal';
import { DriveConnectCard } from '../documents/DriveConnectCard';
import {
  UploadDocumentModal,
  type UploadDocumentPreset,
} from '../documents/UploadDocumentModal';
import { LoanEventModal } from './LoanEventModal';
import { LoanFormDrawer } from './LoanFormDrawer';
import { RepaymentAccountModal } from './RepaymentAccountModal';
import './LoanDetailView.css';

interface LoanDetailViewProps {
  loan: Loan;
  onNavigate: (route: AppRoute) => void;
}

function monthsAhead(targetIso?: string, contractualIso?: string): number | null {
  const t = parseISODate(targetIso);
  const c = parseISODate(contractualIso);
  if (!t || !c) return null;
  return (c.getFullYear() - t.getFullYear()) * 12 + (c.getMonth() - t.getMonth());
}

export function LoanDetailView({ loan, onNavigate }: LoanDetailViewProps) {
  const {
    workspace,
    canWrite,
    clearDriveError,
    updateLoan,
    toggleArchiveLoan,
    deleteLoan,
    attachDocumentToLoanEvent,
  } = useHousehold();

  const [editOpen, setEditOpen] = useState(false);
  const [repaymentModalOpen, setRepaymentModalOpen] = useState(false);
  const [uploadPreset, setUploadPreset] = useState<UploadDocumentPreset | null>(null);
  const [uploadTargetEventId, setUploadTargetEventId] = useState<string | null>(null);
  const [previewDoc, setPreviewDoc] = useState<HouseholdDocument | null>(null);
  const [copiedIfsc, setCopiedIfsc] = useState(false);
  const [eventModalType, setEventModalType] = useState<LoanEventType | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);

  const stale =
    loan.status === 'active' &&
    isStaleDate(loan.lastBalanceUpdateDate, workspace.household.settings.staleThresholdDays);
  const loanOwners = useMemo(
    () => resolveLoanOwners(loan, workspace.members),
    [loan, workspace.members]
  );
  const repaymentHolders = useMemo(
    () => resolveRepaymentAccountHolders(loan.repaymentAccount, workspace.members),
    [loan.repaymentAccount, workspace.members]
  );
  const repaymentBrand = useMemo(
    () =>
      loan.repaymentAccount
        ? resolveInstitutionBrand(loan.repaymentAccount.bankName)
        : null,
    [loan.repaymentAccount]
  );

  const handleCopyIfsc = async () => {
    const code = loan.repaymentAccount?.ifsc;
    if (!code || !navigator.clipboard?.writeText) return;
    try {
      await navigator.clipboard.writeText(code);
      setCopiedIfsc(true);
      window.setTimeout(() => setCopiedIfsc(false), 1800);
    } catch {
      // Clipboard unavailable
    }
  };
  const visual = LOAN_VISUAL_META[loan.type];
  const TypeIcon = visual.Icon;
  const emiSchedule =
    loan.status === 'active' && loan.emi > 0
      ? getNextEmiSchedule(loan.dueDay)
      : null;

  const events = useMemo(
    () =>
      workspace.loanEvents
        .filter((e) => e.loanId === loan.id)
        .sort((a, b) => b.date.localeCompare(a.date)),
    [workspace.loanEvents, loan.id]
  );

  const linkedPolicies = useMemo(
    () =>
      workspace.policies.filter(
        (p) => loan.linkedPolicyIds.includes(p.id) || p.linkedLoanIds.includes(loan.id)
      ),
    [workspace.policies, loan.id, loan.linkedPolicyIds]
  );

  const linkedDocs = useMemo(
    () =>
      workspace.documents.filter((d) =>
        d.links.some((lnk) => lnk.entityType === 'loan' && lnk.entityId === loan.id)
      ),
    [workspace.documents, loan.id]
  );

  const loanDriveFolderPath = useMemo(
    () => buildLoanDriveFolderPath(workspace.household.drive.rootFolderName, loan),
    [workspace.household.drive.rootFolderName, loan]
  );

  const docChecklist = useMemo(
    () => resolveLoanDocumentChecklist(loan.type, linkedDocs),
    [loan.type, linkedDocs]
  );

  const checklistPct =
    docChecklist.totalCount > 0
      ? Math.round((docChecklist.completedCount / docChecklist.totalCount) * 100)
      : 0;

  const openLoanDocUpload = (spec?: LoanMustHaveDocSpec, financialYear?: string) => {
    clearDriveError();
    setUploadTargetEventId(null);
    setUploadPreset({
      loanId: loan.id,
      loanName: loan.name,
      loanStartDate: loan.startDate,
      driveFolder: loanDriveFolderPath,
      issuer: loan.lender,
      category: spec?.category ?? 'loan_statement',
      title:
        spec && !spec.trackByFinancialYear ? `${loan.name} — ${spec.label}` : undefined,
      checklistKey: spec?.key,
      financialYear: spec?.trackByFinancialYear
        ? financialYear ?? getIndianFinancialYearForDate()
        : undefined,
    });
  };

  const openEventProofUpload = (evt: LoanEvent) => {
    clearDriveError();
    setUploadTargetEventId(evt.id);
    const dateLabel = formatDate(evt.date);
    const proofTitle =
      evt.eventType === 'rate_revision' && evt.interestRateAfter !== undefined
        ? `${loan.name} — Rate change to ${formatPercent(evt.interestRateAfter, 2)} (${dateLabel})`
        : evt.eventType === 'prepayment' && evt.amount > 0
          ? `${loan.name} — Prepayment proof ${formatINR(evt.amount, true)} (${dateLabel})`
          : evt.eventType === 'emi_recorded'
            ? `${loan.name} — EMI receipt (${dateLabel})`
            : `${loan.name} — Balance proof (${dateLabel})`;
    setUploadPreset({
      loanId: loan.id,
      loanName: loan.name,
      loanStartDate: loan.startDate,
      driveFolder: loanDriveFolderPath,
      issuer: loan.lender,
      category: 'other',
      checklistKey: 'event_proof',
      title: proofTitle,
      effectiveDate: evt.date,
      notes: `Proof for ${LOAN_EVENT_LABELS[evt.eventType]} (${evt.source})`,
    });
  };

  const estimate = useMemo(
    () => estimateCurrentLoanBalance(loan, events),
    [loan, events]
  );

  const paidAmount = Math.max(0, loan.principalOriginal - estimate.estimatedPrincipal);
  const paidPct =
    loan.principalOriginal > 0
      ? Math.max(0, Math.min(100, (paidAmount / loan.principalOriginal) * 100))
      : 0;
  const savedMonths = monthsAhead(loan.targetClosureDate, loan.contractualEndDate);

  const ringRadius = 34;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference - (paidPct / 100) * ringCircumference;

  return (
    <div className="loan-detail-page stack-lg">
      <div className="loan-detail-topbar">
        <button
          type="button"
          className="back-btn"
          onClick={() => onNavigate({ page: 'loans' })}
        >
          <ArrowLeft size={16} /> Back to Loans
        </button>

        {canWrite ? (
          <div className="loan-topbar-actions">
            <button
              type="button"
              className={`loan-topbar-pill ${loan.flaggedForReview ? 'is-flagged' : ''}`.trim()}
              onClick={() =>
                updateLoan(loan.id, { flaggedForReview: !loan.flaggedForReview })
              }
            >
              <Flag size={13} />
              <span>{loan.flaggedForReview ? 'Flagged' : 'Flag review'}</span>
            </button>
            <button
              type="button"
              className="loan-topbar-pill"
              onClick={() => setEditOpen(true)}
            >
              <Edit3 size={13} />
              <span>Edit</span>
            </button>
          </div>
        ) : null}
      </div>

      {/* Airy Soft-Pastel Loan Detail Hero */}
      <section
        className="loan-detail-hero"
        style={{
          background:
            loan.status === 'archived'
              ? 'linear-gradient(135deg, #f8fafc 0%, #ffffff 100%)'
              : `linear-gradient(135deg, ${visual.softBg} 0%, #ffffff 68%)`,
          borderColor: loan.status === 'archived' ? 'var(--border-subtle)' : visual.border,
        }}
      >
        <div
          className="loan-detail-hero-accent"
          style={{
            backgroundColor: loan.status === 'archived' ? '#cbd5e1' : visual.accent,
          }}
          aria-hidden="true"
        />
        <div className="loan-detail-hero-head">
          <div className="loan-detail-hero-id">
            <span
              className="loan-detail-medallion"
              style={{
                backgroundColor: '#ffffff',
                borderColor: loan.status === 'archived' ? '#e2e8f0' : visual.border,
                color: loan.status === 'archived' ? '#64748b' : visual.accent,
              }}
              aria-hidden="true"
            >
              <TypeIcon size={21} />
            </span>
            <div style={{ minWidth: 0 }}>
              <div className="loan-detail-hero-badges">
                <span className="loan-hero-glass-chip">{LOAN_TYPE_LABELS[loan.type]}</span>
                <MemberOwnersChip
                  owners={loanOwners}
                  allMembers={workspace.members}
                />
                {loan.status === 'archived' ? (
                  <span className="loan-hero-glass-chip is-muted">Archived</span>
                ) : loan.flaggedForReview ? (
                  <span className="loan-hero-glass-chip is-warn">Needs review</span>
                ) : stale ? (
                  <span className="loan-hero-glass-chip is-warn">Stale data</span>
                ) : (
                  <span className="loan-hero-glass-chip is-mint">Active</span>
                )}
              </div>
              <h1 className="loan-detail-title">{loan.name}</h1>
              <div className="loan-detail-sub">
                <InstitutionPill name={loan.lender} size="xs" />
                <MaskedField value={loan.accountRef} label="loan account reference" />
                {loan.assetAssociation ? (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{loan.assetAssociation}</span>
                  </>
                ) : null}
              </div>
            </div>
          </div>
        </div>

        <div className="loan-detail-hero-main">
          <div className="loan-detail-balance-block">
            <div className="loan-detail-balance-label-row">
              <span className="loan-detail-balance-label">
                {estimate.isEstimated
                  ? 'Estimated current principal'
                  : 'Recorded outstanding principal'}
              </span>
              {estimate.isEstimated ? (
                <span
                  className="loan-est-pill"
                  title={`Projected after ${estimate.emisElapsed} ${estimate.emisElapsed === 1 ? 'EMI' : 'EMIs'} since ${formatDate(estimate.anchorDate)}`}
                >
                  Est.
                </span>
              ) : null}
            </div>
            <div className="loan-detail-balance tabular-nums">
              {formatINR(estimate.estimatedPrincipal)}
            </div>
            <div className="loan-detail-balance-sub tabular-nums">
              <strong className="loan-detail-mint-text">
                {formatINR(paidAmount, true)} repaid
              </strong>{' '}
              of {formatINR(loan.principalOriginal, true)} original ({formatPercent(paidPct, 1)})
            </div>
            <div className="loan-detail-verified-note tabular-nums">
              {estimate.isEstimated ? (
                <>
                  Last verified <strong>{formatINR(estimate.anchorPrincipal, true)}</strong> on{' '}
                  {formatDate(estimate.anchorDate)} · After {estimate.emisElapsed}{' '}
                  {estimate.emisElapsed === 1 ? 'EMI' : 'EMIs'}
                </>
              ) : (
                <>
                  Last verified on {formatDate(estimate.anchorDate)} · {loan.lastBalanceSource}
                </>
              )}
            </div>
          </div>

          <div
            className="loan-detail-ring"
            aria-label={`${formatPercent(paidPct, 0)} repaid`}
          >
            <svg viewBox="0 0 84 84" className="loan-detail-ring-svg" aria-hidden="true">
              <circle className="loan-detail-ring-track" cx="42" cy="42" r={ringRadius} />
              <circle
                className="loan-detail-ring-progress"
                cx="42"
                cy="42"
                r={ringRadius}
                stroke={loan.status === 'archived' ? '#94a3b8' : visual.accent}
                strokeDasharray={ringCircumference}
                strokeDashoffset={ringOffset}
              />
            </svg>
            <div className="loan-detail-ring-text">
              <span className="loan-detail-ring-pct tabular-nums">
                {Math.round(paidPct)}%
              </span>
              <span className="loan-detail-ring-cap">paid</span>
            </div>
          </div>
        </div>

        {/* Frosted Metrics Strip */}
        <div className="loan-detail-dock">
          <div className="loan-detail-dock-cell">
            <span className="loan-detail-dock-label">Monthly EMI</span>
            <span className="loan-detail-dock-val tabular-nums">
              {formatINR(loan.emi)}
            </span>
            <span className="loan-detail-dock-sub">
              Due {formatOrdinalDay(loan.dueDay)}
              {emiSchedule ? ` · ${emiSchedule.countdownLabel}` : ''}
            </span>
          </div>
          <div className="loan-detail-dock-cell">
            <span className="loan-detail-dock-label">Interest rate</span>
            <span className="loan-detail-dock-val tabular-nums">
              {formatPercent(loan.interestRate, 2)} p.a.
            </span>
            <span className="loan-detail-dock-sub">
              {RATE_TYPE_LABELS[loan.rateType]} rate
            </span>
          </div>
          <div className="loan-detail-dock-cell">
            <span className="loan-detail-dock-label">Est. remaining</span>
            <span className="loan-detail-dock-val tabular-nums">
              {estimate.estimatedRemainingMonths > 0
                ? formatTenure(estimate.estimatedRemainingMonths)
                : '—'}
            </span>
            <span className="loan-detail-dock-sub">
              Ends {formatMonthYear(loan.contractualEndDate)}
            </span>
          </div>
        </div>
      </section>

      {/* Crisp Paper Bento Quick Action Strip */}
      {canWrite ? (
        <section className="loan-action-strip" aria-label="Loan quick actions">
          <button
            type="button"
            className="loan-action-tile is-balance"
            onClick={() => setEventModalType('balance_update')}
          >
            <span className="loan-action-icon" aria-hidden="true">
              <RefreshCw size={17} />
            </span>
            <span className="loan-action-copy">
              <span className="loan-action-title">Update balance</span>
              <span className="loan-action-sub">Sync statement principal</span>
            </span>
            <ChevronRight size={15} className="loan-action-chevron" aria-hidden="true" />
          </button>

          <button
            type="button"
            className="loan-action-tile is-prepay"
            onClick={() => setEventModalType('prepayment')}
          >
            <span className="loan-action-icon" aria-hidden="true">
              <TrendingDown size={17} />
            </span>
            <span className="loan-action-copy">
              <span className="loan-action-title">Prepayment</span>
              <span className="loan-action-sub">Record extra paydown</span>
            </span>
            <ChevronRight size={15} className="loan-action-chevron" aria-hidden="true" />
          </button>

          <button
            type="button"
            className="loan-action-tile is-rate"
            onClick={() => setEventModalType('rate_revision')}
          >
            <span className="loan-action-icon" aria-hidden="true">
              <Percent size={17} />
            </span>
            <span className="loan-action-copy">
              <span className="loan-action-title">Rate change</span>
              <span className="loan-action-sub">Log revised bank rate</span>
            </span>
            <ChevronRight size={15} className="loan-action-chevron" aria-hidden="true" />
          </button>
        </section>
      ) : null}

      {estimate.negativeAmortization ? (
        <NoticeBanner tone="warn">
          Monthly EMI ({formatINR(loan.emi)}) is at or below monthly interest at{' '}
          {formatPercent(estimate.effectiveRate, 2)} p.a., so automatic paydown is paused. Sync with your
          bank statement via <strong>Update balance</strong>.
        </NoticeBanner>
      ) : estimate.isEstimated ? (
        <NoticeBanner tone="subtle">
          Current principal is estimated using reducing-balance math across{' '}
          <strong>
            {estimate.emisElapsed} {estimate.emisElapsed === 1 ? 'EMI' : 'EMIs'}
          </strong>{' '}
          (~{formatINR(estimate.estimatedPrincipalReduced, true)} principal reduced) since
          your verified balance of <strong>{formatINR(estimate.anchorPrincipal)}</strong> on{' '}
          <strong>{formatDate(estimate.anchorDate)}</strong>. Sync anytime via{' '}
          <strong>Update balance</strong>.
        </NoticeBanner>
      ) : (
        <NoticeBanner tone="subtle">
          Outstanding principal reflects your verified update on{' '}
          <strong>{formatDate(loan.lastBalanceUpdateDate)}</strong> ({loan.lastBalanceSource}
          ). Future EMIs are estimated automatically between statement checks.
        </NoticeBanner>
      )}

      <div className="grid-detail">
        {/* Left: Schedule Comparison, Account Meta & History Timeline */}
        <div className="stack-lg">
          <Card padded className="loan-detail-info-card">
            <div className="loan-dates-compare">
              <div className="date-box">
                <span className="date-box-label">
                  <Calendar size={13} /> Contractual end (Lender)
                </span>
                <div className="date-box-value">
                  {formatDate(loan.contractualEndDate)}
                </div>
                <div className="date-box-sub">
                  Est. remaining: {formatTenure(estimate.estimatedRemainingMonths)}
                </div>
              </div>

              <div className="date-box goal">
                <div className="date-box-top">
                  <span className="date-box-label">
                    <Target size={13} /> Target closure goal
                  </span>
                  {savedMonths !== null && savedMonths > 0 ? (
                    <span className="date-box-ahead-pill">
                      {formatTenure(savedMonths)} ahead
                    </span>
                  ) : null}
                </div>
                <div className="date-box-value">
                  {loan.targetClosureDate
                    ? formatMonthYear(loan.targetClosureDate)
                    : 'Not set'}
                </div>
                <div className="date-box-sub">
                  {loan.targetClosureDate
                    ? 'Household goal · distinct from bank schedule'
                    : 'Set an optional early payoff goal via Edit'}
                </div>
              </div>
            </div>

            <div className="meta-grid">
              <div>
                <div className="meta-item-label">Start date</div>
                <div className="meta-item-value">{formatDate(loan.startDate)}</div>
              </div>
              <div>
                <div className="meta-item-label">Last balance check</div>
                <div className="meta-item-value">
                  {formatDate(loan.lastBalanceUpdateDate)}{' '}
                  <span className="text-muted" style={{ fontWeight: 400, fontSize: '0.8rem' }}>
                    ({formatRelativeAge(loan.lastBalanceUpdateDate)})
                  </span>
                </div>
              </div>
              <div>
                <div className="meta-item-label">
                  {loanOwners.length > 1 ? 'Loan co-owners' : 'Loan owner'}
                </div>
                <div className="meta-item-value">
                  <div className="flex-row flex-wrap" style={{ gap: 6, marginTop: 2 }}>
                    {loanOwners.length > 0 ? (
                      loanOwners.map((member) => (
                        <MemberOwnersChip
                          key={member.uid}
                          owners={[member]}
                          allMembers={workspace.members}
                        />
                      ))
                    ) : (
                      <span className="text-muted">Unassigned</span>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {loan.notes ? (
              <div className="loan-detail-notes-box">
                <div className="meta-item-label">Notes</div>
                <p className="text-secondary" style={{ fontSize: '0.87rem', whiteSpace: 'pre-line' }}>
                  {loan.notes}
                </p>
              </div>
            ) : null}
          </Card>

          {/* Dedicated Repayment Account Card */}
          <Card>
            <CardHeader
              title="Repayment account"
              action={
                canWrite && (loan.repaymentAccount || loan.repaymentAccountNickname) ? (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setRepaymentModalOpen(true)}
                  >
                    <Edit3 size={13} /> Edit
                  </Button>
                ) : undefined
              }
            />
            <div className="card-pad">
              {loan.repaymentAccount && repaymentBrand ? (
                <div
                  className="loan-repay-bankcard"
                  style={{
                    background: `linear-gradient(135deg, ${repaymentBrand.softBg} 0%, #ffffff 72%)`,
                    borderColor: repaymentBrand.borderColor,
                  }}
                >
                  {/* Row 1: Bank Identity + Debit Mode Pill */}
                  <div className="loan-repay-bankcard-top">
                    <div className="loan-repay-bank-id">
                      <InstitutionMark
                        name={loan.repaymentAccount.bankName}
                        size="lg"
                      />
                      <div className="loan-repay-bank-text">
                        <div className="loan-repay-bank-name">
                          {loan.repaymentAccount.bankName}
                        </div>
                        <div className="loan-repay-bank-sub">
                          {loan.repaymentAccount.accountType
                            ? `${loan.repaymentAccount.accountType} account`
                            : 'Linked bank account'}
                        </div>
                      </div>
                    </div>

                    <span
                      className={`loan-repay-mode-pill ${
                        loan.repaymentAccount.debitMode === 'manual'
                          ? 'is-manual'
                          : 'is-auto'
                      }`.trim()}
                    >
                      <span className="loan-repay-mode-dot" aria-hidden="true" />
                      {REPAYMENT_DEBIT_MODE_LABELS[loan.repaymentAccount.debitMode]}
                    </span>
                  </div>

                  {/* Row 2: Account Number, IFSC & Account Holder(s) */}
                  <div className="loan-repay-meta-strip">
                    <div className="loan-repay-meta-item">
                      <span className="loan-repay-micro-label">Account number</span>
                      <div className="loan-repay-meta-val">
                        <MaskedField
                          value={loan.repaymentAccount.accountNumber}
                          label="repayment account number"
                        />
                      </div>
                    </div>

                    {loan.repaymentAccount.ifsc ? (
                      <div className="loan-repay-meta-item">
                        <span className="loan-repay-micro-label">IFSC code</span>
                        <div className="loan-repay-meta-val flex-row" style={{ gap: 6 }}>
                          <span className="mono loan-repay-ifsc">
                            {loan.repaymentAccount.ifsc}
                          </span>
                          <button
                            type="button"
                            className={`loan-repay-copy-btn ${
                              copiedIfsc ? 'is-copied' : ''
                            }`.trim()}
                            onClick={() => void handleCopyIfsc()}
                            aria-label={copiedIfsc ? 'Copied IFSC code' : 'Copy IFSC code'}
                          >
                            {copiedIfsc ? <Check size={12} /> : <Copy size={12} />}
                          </button>
                        </div>
                      </div>
                    ) : null}

                    <div className="loan-repay-meta-item">
                      <span className="loan-repay-micro-label">
                        {repaymentHolders.length > 1 ? 'Joint holders' : 'Account holder'}
                      </span>
                      <div className="loan-repay-meta-val">
                        {repaymentHolders.length > 0 ? (
                          <MemberOwnersChip
                            owners={repaymentHolders}
                            allMembers={workspace.members}
                          />
                        ) : (
                          <span className="text-muted">Not assigned</span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Row 4: Contextual Monthly Funding Cue */}
                  {loan.status === 'active' && loan.emi > 0 ? (
                    <div className="loan-repay-funding-cue tabular-nums">
                      {loan.repaymentAccount.debitMode === 'manual' ? (
                        <>
                          Transfer <strong>{formatINR(loan.emi)}</strong> by the{' '}
                          <strong>{formatOrdinalDay(loan.dueDay)}</strong> of every month
                        </>
                      ) : (
                        <>
                          Keep <strong>{formatINR(loan.emi)}</strong> funded by the{' '}
                          <strong>{formatOrdinalDay(loan.dueDay)}</strong> of every month
                        </>
                      )}
                    </div>
                  ) : null}
                </div>
              ) : loan.repaymentAccountNickname ? (
                <div className="loan-repay-legacy">
                  <div className="loan-repay-legacy-text">
                    <strong>{loan.repaymentAccountNickname}</strong>
                    <span className="text-muted" style={{ fontSize: '0.78rem' }}>
                      Add bank emblem, account number, IFSC, and debit mode for complete
                      family reference.
                    </span>
                  </div>
                  {canWrite ? (
                    <Button
                      variant="soft"
                      size="sm"
                      onClick={() => setRepaymentModalOpen(true)}
                    >
                      Add full details
                    </Button>
                  ) : null}
                </div>
              ) : (
                <div className="loan-repay-empty">
                  <span className="loan-repay-empty-icon" aria-hidden="true">
                    <Landmark size={18} />
                  </span>
                  <div className="loan-repay-empty-copy">
                    <strong className="loan-repay-empty-title">
                      No repayment account added
                    </strong>
                    <p className="loan-repay-empty-desc">
                      Record which bank account handles monthly EMI debits so family
                      members always know which account to keep funded.
                    </p>
                  </div>
                  {canWrite ? (
                    <Button
                      variant="soft"
                      size="sm"
                      className="loan-repay-empty-btn"
                      onClick={() => setRepaymentModalOpen(true)}
                    >
                      <Plus size={14} /> Add account
                    </Button>
                  ) : null}
                </div>
              )}
            </div>
          </Card>

          {/* Balance & Prepayment History */}
          <Card>
            <CardHeader
              title={`Balance & prepayment history (${events.length})`}
              subtitle="Historical snapshots are preserved — never silently overwritten"
            />
            <div className="card-pad">
              {events.length === 0 ? (
                <p className="text-muted" style={{ fontSize: '0.86rem' }}>
                  No balance history logged yet.
                </p>
              ) : (
                <div className="loan-timeline">
                  {events.map((evt) => {
                    const proofDocs = (evt.documentIds ?? [])
                      .map((docId) => workspace.documents.find((d) => d.id === docId))
                      .filter((d): d is HouseholdDocument => Boolean(d));
                    return (
                      <div key={evt.id} className="loan-timeline-item">
                        <span
                          className={`loan-timeline-dot ${evt.eventType}`}
                          aria-hidden="true"
                        />
                        <div className={`loan-timeline-card evt-${evt.eventType}`}>
                          <div className="flex-between flex-wrap" style={{ gap: 6 }}>
                            <div className="flex-row flex-wrap">
                              <Badge
                                tone={
                                  evt.eventType === 'prepayment'
                                    ? 'goal'
                                    : evt.eventType === 'rate_revision'
                                      ? 'warn'
                                      : 'neutral'
                                }
                              >
                                {LOAN_EVENT_LABELS[evt.eventType]}
                              </Badge>
                              <strong style={{ fontSize: '0.88rem' }} className="tabular-nums">
                                Balance: {formatINR(evt.principalAfter)}
                              </strong>
                              {evt.amount > 0 ? (
                                <span className="loan-event-paid-pill tabular-nums">
                                  Paid {formatINR(evt.amount)}
                                </span>
                              ) : null}
                              {evt.interestRateAfter !== undefined ? (
                                <span className="loan-event-rate-pill tabular-nums">
                                  Rate → {formatPercent(evt.interestRateAfter, 2)}
                                </span>
                              ) : null}
                            </div>
                            <span className="text-muted" style={{ fontSize: '0.75rem' }}>
                              {formatDate(evt.date)}
                            </span>
                          </div>
                          <div className="text-muted" style={{ fontSize: '0.77rem', marginTop: 5 }}>
                            Source: {evt.source} · Recorded by {evt.createdBy}
                          </div>
                          {evt.notes ? (
                            <p className="text-secondary" style={{ fontSize: '0.82rem', marginTop: 4 }}>
                              {evt.notes}
                            </p>
                          ) : null}
                          {proofDocs.length > 0 || canWrite ? (
                            <div className="loan-event-proof-bar">
                              {proofDocs.map((doc) => (
                                <button
                                  key={doc.id}
                                  type="button"
                                  className="loan-event-proof-chip"
                                  onClick={() => setPreviewDoc(doc)}
                                >
                                  <Paperclip size={12} aria-hidden="true" />
                                  <span className="truncate">{doc.fileName}</span>
                                  {doc.syncStatus === 'drive_synced' ? (
                                    <span className="loan-doc-drive-tag">Drive</span>
                                  ) : null}
                                </button>
                              ))}
                              {canWrite ? (
                                <button
                                  type="button"
                                  className="loan-event-attach-btn"
                                  onClick={() => openEventProofUpload(evt)}
                                >
                                  <Plus size={11} aria-hidden="true" />
                                  {proofDocs.length > 0 ? 'Add proof' : 'Attach proof'}
                                </button>
                              ) : null}
                            </div>
                          ) : null}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </Card>
        </div>

        {/* Right: Linked Insurance Policies, Linked Drive Docs & Record controls */}
        <div className="stack-lg">
          <Card>
            <CardHeader
              title="Linked insurance policies"
              subtitle="Loan-cover policies associated with this loan"
            />
            <div className="card-pad stack-sm">
              {linkedPolicies.length === 0 ? (
                <p className="text-muted" style={{ fontSize: '0.84rem' }}>
                  No loan-linked policy attached. You can link one via Edit.
                </p>
              ) : (
                linkedPolicies.map((pol) => (
                  <button
                    key={pol.id}
                    type="button"
                    className="linked-record-box"
                    onClick={() => onNavigate({ page: 'insurance', id: pol.id })}
                  >
                    <div className="flex-row" style={{ minWidth: 0 }}>
                      <span className="linked-record-icon is-brand" aria-hidden="true">
                        <Shield size={16} />
                      </span>
                      <div style={{ minWidth: 0 }}>
                        <div className="truncate" style={{ fontWeight: 650, fontSize: '0.86rem' }}>
                          {pol.policyName}
                        </div>
                        <div className="text-muted" style={{ fontSize: '0.75rem' }}>
                          {pol.provider} · Sum {formatINR(pol.sumAssured, true)} · Exp{' '}
                          {formatDate(pol.expiryDate)}
                        </div>
                      </div>
                    </div>
                    <ChevronRight size={15} className="text-muted" style={{ flexShrink: 0 }} />
                  </button>
                ))
              )}
            </div>
          </Card>

          <Card>
            <CardHeader
              title="Loan documents"
              subtitle={`${docChecklist.completedCount} of ${docChecklist.totalCount} essential ${LOAN_TYPE_LABELS[loan.type].toLowerCase()} docs`}
              action={
                canWrite ? (
                  <Button
                    variant="soft"
                    size="sm"
                    onClick={() => openLoanDocUpload()}
                  >
                    <Upload size={13} /> Upload
                  </Button>
                ) : undefined
              }
            />
            <div className="card-pad stack-md">
              {/* Dedicated Google Drive Folder Strip */}
              <DriveConnectCard variant="loan" loan={loan} />

              {/* Must-Have Documents Checklist */}
              <div className="loan-checklist-section">
                <div className="loan-checklist-head">
                  <span className="loan-checklist-label">
                    Must-have for {LOAN_TYPE_LABELS[loan.type]}
                  </span>
                  <span className="loan-checklist-count tabular-nums">
                    {docChecklist.completedCount}/{docChecklist.totalCount}
                  </span>
                </div>
                <div className="loan-checklist-track" aria-hidden="true">
                  <div
                    className="loan-checklist-fill"
                    style={{ width: `${checklistPct}%` }}
                  />
                </div>

                <div className="loan-doc-checklist">
                  {docChecklist.items.map(({ spec, matchedDoc, matchedDocs }) => {
                    if (spec.allowMultiple && matchedDocs.length > 0) {
                      return (
                        <div key={spec.key} className="loan-doc-group">
                          <div className="loan-doc-group-head">
                            <div className="loan-doc-group-id">
                              <span className="loan-doc-status is-done" aria-hidden="true">
                                <CheckCircle2 size={16} />
                              </span>
                              <span className="loan-doc-name">{spec.label}</span>
                              <span className="loan-doc-count-tag tabular-nums">
                                {matchedDocs.length}{' '}
                                {spec.trackByFinancialYear
                                  ? matchedDocs.length === 1
                                    ? 'FY'
                                    : 'FYs'
                                  : matchedDocs.length === 1
                                    ? 'file'
                                    : 'files'}
                              </span>
                            </div>
                            {canWrite ? (
                              <button
                                type="button"
                                className="loan-doc-upload-pill"
                                onClick={() => openLoanDocUpload(spec)}
                              >
                                <Plus size={12} />{' '}
                                {spec.trackByFinancialYear ? 'Add FY' : 'Add'}
                              </button>
                            ) : null}
                          </div>

                          <div className="loan-doc-group-list">
                            {matchedDocs.map((doc) => {
                              const fy = resolveDocumentFinancialYear(doc);
                              return (
                                <button
                                  key={doc.id}
                                  type="button"
                                  className="loan-doc-subrow"
                                  onClick={() => setPreviewDoc(doc)}
                                >
                                  <div className="loan-doc-copy">
                                    <div className="loan-doc-title-row">
                                      {fy ? (
                                        <span className="loan-doc-fy-pill tabular-nums">
                                          {formatFinancialYearLabel(fy)}
                                        </span>
                                      ) : null}
                                      <span className="loan-doc-subrow-title truncate">
                                        {doc.fileName}
                                      </span>
                                      {doc.syncStatus === 'drive_synced' ? (
                                        <span className="loan-doc-drive-tag">Drive</span>
                                      ) : null}
                                    </div>
                                    <span className="loan-doc-sub truncate">
                                      Updated {formatDate(doc.uploadedAt)} · Tap to preview
                                      or replace
                                    </span>
                                  </div>
                                  <ChevronRight
                                    size={14}
                                    className="text-muted"
                                    style={{ flexShrink: 0 }}
                                  />
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    }

                    return matchedDoc ? (
                      <button
                        key={spec.key}
                        type="button"
                        className="loan-doc-row is-done"
                        onClick={() => setPreviewDoc(matchedDoc)}
                      >
                        <span className="loan-doc-status is-done" aria-hidden="true">
                          <CheckCircle2 size={16} />
                        </span>
                        <div className="loan-doc-copy">
                          <div className="loan-doc-title-row">
                            <span className="loan-doc-name">{spec.label}</span>
                            {matchedDoc.syncStatus === 'drive_synced' ? (
                              <span className="loan-doc-drive-tag">Drive</span>
                            ) : null}
                          </div>
                          <span className="loan-doc-sub truncate">
                            {matchedDoc.fileName} · {formatDate(matchedDoc.uploadedAt)}
                          </span>
                        </div>
                        <ChevronRight
                          size={14}
                          className="text-muted"
                          style={{ flexShrink: 0 }}
                        />
                      </button>
                    ) : (
                      <div key={spec.key} className="loan-doc-row is-missing">
                        <span className="loan-doc-status" aria-hidden="true">
                          <Circle size={15} />
                        </span>
                        <div className="loan-doc-copy">
                          <span className="loan-doc-name">{spec.label}</span>
                          <span className="loan-doc-sub">{spec.hint}</span>
                        </div>
                        {canWrite ? (
                          <button
                            type="button"
                            className="loan-doc-upload-pill"
                            onClick={() => openLoanDocUpload(spec)}
                          >
                            <Plus size={12} /> Add
                          </button>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Additional Attached Documents for this Loan */}
              {docChecklist.additionalDocs.length > 0 ? (
                <div className="loan-extra-docs">
                  <div className="loan-checklist-label">
                    Other attached documents ({docChecklist.additionalDocs.length})
                  </div>
                  <div className="loan-doc-checklist">
                    {docChecklist.additionalDocs.map((doc) => (
                      <button
                        key={doc.id}
                        type="button"
                        className="loan-doc-row is-done"
                        onClick={() => setPreviewDoc(doc)}
                      >
                        <span className="loan-doc-status is-extra" aria-hidden="true">
                          <FileText size={15} />
                        </span>
                        <div className="loan-doc-copy">
                          <div className="loan-doc-title-row">
                            <span className="loan-doc-name truncate">{doc.title}</span>
                            {doc.syncStatus === 'drive_synced' ? (
                              <span className="loan-doc-drive-tag">Drive</span>
                            ) : null}
                          </div>
                          <span className="loan-doc-sub truncate">
                            {doc.fileName} · {formatDate(doc.uploadedAt)}
                          </span>
                        </div>
                        <ChevronRight
                          size={14}
                          className="text-muted"
                          style={{ flexShrink: 0 }}
                        />
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          </Card>

          <Card padded>
            <div className="stack-sm">
              <div className="meta-item-label">Audit metadata</div>
              <div className="text-secondary" style={{ fontSize: '0.79rem' }}>
                Created {formatDate(loan.createdAt)} by {loan.createdBy}
                <br />
                Updated {formatDate(loan.updatedAt)} by {loan.updatedBy}
              </div>
              {canWrite ? (
                <div className="flex-row flex-wrap" style={{ paddingTop: 8 }}>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => toggleArchiveLoan(loan.id)}
                  >
                    {loan.status === 'active' ? (
                      <>
                        <Archive size={14} /> Archive loan
                      </>
                    ) : (
                      <>
                        <ArchiveRestore size={14} /> Restore loan
                      </>
                    )}
                  </Button>
                  <Button
                    variant="danger-soft"
                    size="sm"
                    onClick={() => setDeleteOpen(true)}
                  >
                    <Trash2 size={14} /> Delete
                  </Button>
                </div>
              ) : null}
            </div>
          </Card>
        </div>
      </div>

      {editOpen ? (
        <LoanFormDrawer
          open={editOpen}
          onClose={() => setEditOpen(false)}
          editingLoan={loan}
        />
      ) : null}

      {repaymentModalOpen ? (
        <RepaymentAccountModal
          open={repaymentModalOpen}
          onClose={() => setRepaymentModalOpen(false)}
          loan={loan}
        />
      ) : null}

      {uploadPreset ? (
        <UploadDocumentModal
          open={Boolean(uploadPreset)}
          onClose={() => {
            setUploadPreset(null);
            setUploadTargetEventId(null);
          }}
          preset={uploadPreset}
          onUploaded={
            uploadTargetEventId
              ? (doc) => attachDocumentToLoanEvent(uploadTargetEventId, doc.id)
              : undefined
          }
        />
      ) : null}

      {previewDoc ? (
        <DocumentPreviewModal
          document={previewDoc}
          onClose={() => setPreviewDoc(null)}
          onNavigate={onNavigate}
        />
      ) : null}

      {eventModalType ? (
        <LoanEventModal
          open={Boolean(eventModalType)}
          onClose={() => setEventModalType(null)}
          loan={loan}
          defaultType={eventModalType}
        />
      ) : null}

      <ConfirmDialog
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        onConfirm={() => {
          deleteLoan(loan.id);
          onNavigate({ page: 'loans' });
        }}
        title={`Delete "${loan.name}"?`}
        description="This permanently removes the loan and its balance history from the household workspace. Consider archiving instead if the loan was closed."
        confirmLabel="Delete permanently"
      />
    </div>
  );
}
