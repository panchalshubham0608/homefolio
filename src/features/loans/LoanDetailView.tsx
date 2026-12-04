import { useMemo, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  Calendar,
  ChevronRight,
  Edit3,
  Flag,
  FolderLock,
  Plus,
  RefreshCw,
  Shield,
  Target,
  Trash2,
} from 'lucide-react';
import { useHousehold } from '../../context/HouseholdContext';
import {
  LOAN_EVENT_LABELS,
  LOAN_TYPE_LABELS,
  RATE_TYPE_LABELS,
} from '../../data/labels';
import type { AppRoute, Loan, LoanEventType } from '../../types/finance';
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
import { Badge, OwnerChip } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card, CardHeader } from '../../components/ui/Card';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { MaskedField } from '../../components/ui/MaskedField';
import { NoticeBanner } from '../../components/ui/NoticeBanner';
import { LoanEventModal } from './LoanEventModal';
import { LoanFormDrawer } from './LoanFormDrawer';
import './LoanDetailView.css';

interface LoanDetailViewProps {
  loan: Loan;
  onNavigate: (route: AppRoute) => void;
}

export function LoanDetailView({ loan, onNavigate }: LoanDetailViewProps) {
  const {
    workspace,
    canWrite,
    getOwnerLabel,
    updateLoan,
    toggleArchiveLoan,
    deleteLoan,
  } = useHousehold();

  const [editOpen, setEditOpen] = useState(false);
  const [eventModalType, setEventModalType] = useState<LoanEventType | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);

  const stale =
    loan.status === 'active' &&
    isStaleDate(loan.lastBalanceUpdateDate, workspace.household.settings.staleThresholdDays);
  const owner = getOwnerLabel(loan.ownerLabelId);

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

  const paidAmount = Math.max(0, loan.principalOriginal - loan.outstandingPrincipal);
  const paidPct =
    loan.principalOriginal > 0
      ? Math.min(100, (paidAmount / loan.principalOriginal) * 100)
      : 0;

  return (
    <div className="stack-lg">
      <button
        type="button"
        className="back-btn"
        onClick={() => onNavigate({ page: 'loans' })}
      >
        <ArrowLeft size={16} /> Back to Loans
      </button>

      {/* Header */}
      <div className="page-header">
        <div className="stack-xs">
          <div className="flex-row flex-wrap">
            <Badge tone="neutral">{LOAN_TYPE_LABELS[loan.type]}</Badge>
            <OwnerChip owner={owner} />
            {loan.status === 'archived' ? (
              <Badge tone="stale">Archived</Badge>
            ) : loan.flaggedForReview ? (
              <Badge tone="warn">Needs review</Badge>
            ) : stale ? (
              <Badge tone="stale">Stale data</Badge>
            ) : (
              <Badge tone="active">Active</Badge>
            )}
          </div>
          <h1 className="page-title">{loan.name}</h1>
          <div className="flex-row flex-wrap text-muted" style={{ fontSize: '0.84rem' }}>
            <span>{loan.lender}</span>
            <span>·</span>
            <MaskedField value={loan.accountRef} label="loan account reference" />
            {loan.assetAssociation ? (
              <>
                <span>·</span>
                <span>{loan.assetAssociation}</span>
              </>
            ) : null}
          </div>
        </div>

        {canWrite ? (
          <div className="page-actions">
            <Button
              variant="primary"
              size="sm"
              onClick={() => setEventModalType('balance_update')}
            >
              <RefreshCw size={14} /> Update balance
            </Button>
            <Button
              variant="soft"
              size="sm"
              onClick={() => setEventModalType('prepayment')}
            >
              <Plus size={14} /> Log prepayment
            </Button>
            <Button variant="secondary" size="sm" onClick={() => setEditOpen(true)}>
              <Edit3 size={14} /> Edit
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() =>
                updateLoan(loan.id, { flaggedForReview: !loan.flaggedForReview })
              }
            >
              <Flag size={14} /> {loan.flaggedForReview ? 'Clear flag' : 'Flag review'}
            </Button>
          </div>
        ) : null}
      </div>

      <NoticeBanner tone="subtle">
        Outstanding principal reflects your latest manual update (
        <strong>{formatDate(loan.lastBalanceUpdateDate)}</strong> —{' '}
        {loan.lastBalanceSource}). Homefolio does not auto-calculate balances from EMI and
        tenure alone.
      </NoticeBanner>

      <div className="grid-detail">
        {/* Left: Balance hero, details, and history timeline */}
        <div className="stack-lg">
          <Card padded className="loan-hero-card">
            <div className="flex-between flex-wrap">
              <div>
                <div className="meta-item-label">Recorded outstanding principal</div>
                <div className="loan-hero-balance">
                  {formatINR(loan.outstandingPrincipal)}
                </div>
                <div className="text-muted" style={{ fontSize: '0.8rem', marginTop: 3 }}>
                  {formatINR(paidAmount)} repaid of {formatINR(loan.principalOriginal)}{' '}
                  original principal ({formatPercent(paidPct, 1)})
                </div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div className="meta-item-label">Monthly EMI</div>
                <div style={{ fontSize: '1.35rem', fontWeight: 700 }} className="tabular-nums">
                  {formatINR(loan.emi)}
                </div>
                <div className="text-muted" style={{ fontSize: '0.78rem' }}>
                  Due {formatOrdinalDay(loan.dueDay)} of each month
                </div>
              </div>
            </div>

            <div className="progress-track" aria-label={`Repaid ${formatPercent(paidPct, 0)}`}>
              <div className="progress-fill" style={{ width: `${paidPct}%` }} />
            </div>

            {/* Distinct comparison: Contractual end vs Household target closure goal */}
            <div className="loan-dates-compare">
              <div className="date-box">
                <span className="date-box-label">
                  <Calendar size={13} /> Contractual end date (Lender)
                </span>
                <div className="date-box-value">
                  {formatDate(loan.contractualEndDate)}
                </div>
                <div className="text-muted" style={{ fontSize: '0.74rem' }}>
                  Est. remaining: {formatTenure(loan.remainingTenureMonths)}
                </div>
              </div>

              <div className="date-box goal">
                <span className="date-box-label">
                  <Target size={13} /> Target closure goal (Household)
                </span>
                <div className="date-box-value">
                  {loan.targetClosureDate
                    ? formatMonthYear(loan.targetClosureDate)
                    : 'Not set'}
                </div>
                <div className="text-muted" style={{ fontSize: '0.74rem' }}>
                  {loan.targetClosureDate
                    ? 'Personal goal · distinct from bank schedule'
                    : 'Set an optional early payoff goal via Edit'}
                </div>
              </div>
            </div>

            <div className="meta-grid">
              <div>
                <div className="meta-item-label">Interest rate</div>
                <div className="meta-item-value tabular-nums">
                  {loan.interestRate}% p.a. ({RATE_TYPE_LABELS[loan.rateType]})
                </div>
              </div>
              <div>
                <div className="meta-item-label">Start date</div>
                <div className="meta-item-value">{formatDate(loan.startDate)}</div>
              </div>
              <div>
                <div className="meta-item-label">Repayment account</div>
                <div className="meta-item-value">
                  {loan.repaymentAccountNickname || 'Not recorded'}
                </div>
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
            </div>

            {loan.notes ? (
              <div style={{ paddingTop: 10, borderTop: '1px solid var(--border-subtle)' }}>
                <div className="meta-item-label">Notes</div>
                <p className="text-secondary" style={{ fontSize: '0.87rem', whiteSpace: 'pre-line' }}>
                  {loan.notes}
                </p>
              </div>
            ) : null}
          </Card>

          {/* Balance & Prepayment History */}
          <Card>
            <CardHeader
              title={`Balance & prepayment history (${events.length})`}
              subtitle="Historical snapshots are preserved — never silently overwritten"
              action={
                canWrite ? (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setEventModalType('rate_revision')}
                  >
                    Log rate change
                  </Button>
                ) : undefined
              }
            />
            <div className="card-pad">
              {events.length === 0 ? (
                <p className="text-muted" style={{ fontSize: '0.86rem' }}>
                  No balance history logged yet.
                </p>
              ) : (
                <div className="loan-timeline">
                  {events.map((evt) => (
                    <div key={evt.id} className="loan-timeline-item">
                      <span
                        className={`loan-timeline-dot ${evt.eventType}`}
                        aria-hidden="true"
                      />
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
                            <span className="text-positive tabular-nums" style={{ fontSize: '0.8rem', fontWeight: 600 }}>
                              Paid {formatINR(evt.amount)}
                            </span>
                          ) : null}
                          {evt.interestRateAfter !== undefined ? (
                            <span className="text-warn tabular-nums" style={{ fontSize: '0.8rem', fontWeight: 600 }}>
                              Rate → {evt.interestRateAfter}%
                            </span>
                          ) : null}
                        </div>
                        <span className="text-muted" style={{ fontSize: '0.76rem' }}>
                          {formatDate(evt.date)}
                        </span>
                      </div>
                      <div className="text-muted" style={{ fontSize: '0.78rem', marginTop: 3 }}>
                        Source: {evt.source} · Recorded by {evt.createdBy}
                      </div>
                      {evt.notes ? (
                        <p className="text-secondary" style={{ fontSize: '0.82rem', marginTop: 3 }}>
                          {evt.notes}
                        </p>
                      ) : null}
                    </div>
                  ))}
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
                      <Shield size={16} className="text-positive" style={{ flexShrink: 0 }} />
                      <div style={{ minWidth: 0 }}>
                        <div className="truncate" style={{ fontWeight: 600, fontSize: '0.86rem' }}>
                          {pol.policyName}
                        </div>
                        <div className="text-muted" style={{ fontSize: '0.75rem' }}>
                          {pol.provider} · Sum {formatINR(pol.sumAssured, true)} · Exp{' '}
                          {formatDate(pol.expiryDate)}
                        </div>
                      </div>
                    </div>
                    <ChevronRight size={15} className="text-muted" />
                  </button>
                ))
              )}
            </div>
          </Card>

          <Card>
            <CardHeader
              title="Linked Google Drive documents"
              subtitle="Sanction letters, statements & schedules"
              action={
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => onNavigate({ page: 'documents' })}
                >
                  Open Vault
                </Button>
              }
            />
            <div className="card-pad stack-sm">
              {linkedDocs.length === 0 ? (
                <p className="text-muted" style={{ fontSize: '0.84rem' }}>
                  No documents linked yet. Upload and link from the Documents vault.
                </p>
              ) : (
                linkedDocs.map((doc) => (
                  <button
                    key={doc.id}
                    type="button"
                    className="linked-record-box"
                    onClick={() => onNavigate({ page: 'documents' })}
                  >
                    <div className="flex-row" style={{ minWidth: 0 }}>
                      <FolderLock size={16} className="text-muted" style={{ flexShrink: 0 }} />
                      <div style={{ minWidth: 0 }}>
                        <div className="truncate" style={{ fontWeight: 550, fontSize: '0.85rem' }}>
                          {doc.title}
                        </div>
                        <div className="text-muted truncate" style={{ fontSize: '0.74rem' }}>
                          {doc.driveFolder}/{doc.fileName}
                        </div>
                      </div>
                    </div>
                    <ChevronRight size={15} className="text-muted" />
                  </button>
                ))
              )}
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
