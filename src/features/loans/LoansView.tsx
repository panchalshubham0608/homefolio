import { useMemo, useState } from 'react';
import {
  FolderLock,
  Landmark,
  Plus,
  Search,
  Shield,
  Target,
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
  isStaleDate,
} from '../../utils/format';
import { Badge, OwnerChip } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card, StatTile } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { MaskedField } from '../../components/ui/MaskedField';
import { LoanDetailView } from './LoanDetailView';
import { LoanFormDrawer } from './LoanFormDrawer';
import './LoansView.css';

interface LoansViewProps {
  selectedId?: string;
  onNavigate: (route: AppRoute) => void;
}

export function LoansView({ selectedId, onNavigate }: LoansViewProps) {
  const { workspace, canWrite, getOwnerLabel } = useHousehold();
  const [search, setSearch] = useState('');
  const [ownerFilter, setOwnerFilter] = useState<string>('all');
  const [showArchived, setShowArchived] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);

  const selectedLoan = selectedId
    ? workspace.loans.find((l) => l.id === selectedId)
    : undefined;

  const { staleThresholdDays, compactIndianNumbers } = workspace.household.settings;

  const summary = useMemo(() => {
    const active = workspace.loans.filter((l) => l.status === 'active');
    const totalOutstanding = active.reduce((s, l) => s + l.outstandingPrincipal, 0);
    const totalOriginal = active.reduce((s, l) => s + l.principalOriginal, 0);
    const totalEmi = active.reduce((s, l) => s + l.emi, 0);
    const latestUpdate = active
      .map((l) => l.lastBalanceUpdateDate)
      .sort((a, b) => b.localeCompare(a))[0];
    return {
      count: active.length,
      archivedCount: workspace.loans.length - active.length,
      totalOutstanding,
      totalOriginal,
      totalEmi,
      latestUpdate,
    };
  }, [workspace.loans]);

  const filteredLoans = useMemo(() => {
    const q = search.trim().toLowerCase();
    return workspace.loans.filter((loan) => {
      if (!showArchived && loan.status === 'archived') return false;
      if (ownerFilter !== 'all' && loan.ownerLabelId !== ownerFilter) return false;
      if (
        q &&
        !loan.name.toLowerCase().includes(q) &&
        !loan.lender.toLowerCase().includes(q) &&
        !(loan.assetAssociation ?? '').toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [workspace.loans, showArchived, ownerFilter, search]);

  if (selectedLoan) {
    return <LoanDetailView loan={selectedLoan} onNavigate={onNavigate} />;
  }

  return (
    <div className="stack-lg">
      <div className="page-header">
        <div>
          <h1 className="page-title">Loans</h1>
          <p className="page-desc">
            Track outstanding principal, monthly EMIs, prepayments, and linked loan cover.
          </p>
        </div>
        {canWrite ? (
          <Button variant="primary" onClick={() => setDrawerOpen(true)}>
            <Plus size={16} /> Add loan
          </Button>
        ) : null}
      </div>

      <div className="grid-summary-strip">
        <StatTile
          label="Total outstanding"
          value={formatINR(summary.totalOutstanding, compactIndianNumbers)}
          sub={
            summary.totalOriginal > 0
              ? `of ${formatINR(summary.totalOriginal, true)} original`
              : 'Active loans'
          }
        />
        <StatTile
          label="Combined monthly EMI"
          value={formatINR(summary.totalEmi)}
          sub="Manual register total"
        />
        <StatTile
          label="Active loans"
          value={String(summary.count)}
          sub={summary.archivedCount > 0 ? `${summary.archivedCount} archived` : 'None archived'}
        />
        <StatTile
          label="Latest balance update"
          value={summary.latestUpdate ? formatDate(summary.latestUpdate) : '—'}
          sub={summary.latestUpdate ? formatRelativeAge(summary.latestUpdate) : 'No updates yet'}
        />
      </div>

      <div className="toolbar">
        <div className="search-input-wrap">
          <Search size={15} />
          <input
            type="search"
            placeholder="Filter by lender, name, or property..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Filter loans"
          />
        </div>

        <div className="filter-row">
          <button
            type="button"
            className={`chip ${ownerFilter === 'all' ? 'active' : ''}`.trim()}
            onClick={() => setOwnerFilter('all')}
          >
            All owners
          </button>
          {workspace.ownerLabels.map((owner) => (
            <button
              key={owner.id}
              type="button"
              className={`chip ${ownerFilter === owner.id ? 'active' : ''}`.trim()}
              onClick={() => setOwnerFilter(owner.id)}
            >
              {owner.name}
            </button>
          ))}
          {summary.archivedCount > 0 ? (
            <button
              type="button"
              className={`chip ${showArchived ? 'active' : ''}`.trim()}
              onClick={() => setShowArchived((prev) => !prev)}
            >
              Archived ({summary.archivedCount})
            </button>
          ) : null}
        </div>
      </div>

      {filteredLoans.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Landmark size={22} />}
            title="No loans to display"
            description={
              workspace.loans.length === 0
                ? 'Add your home, top-up, vehicle, or personal loans to monitor balances, EMIs, and linked protection.'
                : 'Try adjusting your search or owner filter.'
            }
            action={
              canWrite && workspace.loans.length === 0 ? (
                <Button variant="primary" onClick={() => setDrawerOpen(true)}>
                  <Plus size={15} /> Add first loan
                </Button>
              ) : undefined
            }
          />
        </Card>
      ) : (
        <div className="stack-md">
          {filteredLoans.map((loan) => {
            const owner = getOwnerLabel(loan.ownerLabelId);
            const stale =
              loan.status === 'active' &&
              isStaleDate(loan.lastBalanceUpdateDate, staleThresholdDays);
            const paidPct =
              loan.principalOriginal > 0
                ? Math.max(
                    0,
                    Math.min(
                      100,
                      ((loan.principalOriginal - loan.outstandingPrincipal) /
                        loan.principalOriginal) *
                        100
                    )
                  )
                : 0;
            const linkedPoliciesCount = workspace.policies.filter(
              (p) => loan.linkedPolicyIds.includes(p.id) || p.linkedLoanIds.includes(loan.id)
            ).length;
            const linkedDocsCount = workspace.documents.filter((d) =>
              d.links.some((lnk) => lnk.entityType === 'loan' && lnk.entityId === loan.id)
            ).length;

            return (
              <Card
                key={loan.id}
                interactive
                className="loan-card"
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
                <div className="loan-card-top">
                  <div style={{ minWidth: 0 }}>
                    <div className="flex-row flex-wrap" style={{ marginBottom: 4 }}>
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
                      {loan.targetClosureDate ? (
                        <Badge tone="goal">
                          <Target size={11} /> Goal: {formatMonthYear(loan.targetClosureDate)}
                        </Badge>
                      ) : null}
                    </div>
                    <h2 className="loan-card-title">{loan.name}</h2>
                    <div className="loan-card-sub">
                      <span>{loan.lender}</span>
                      <MaskedField value={loan.accountRef} label="account reference" />
                      {loan.assetAssociation ? <span>· {loan.assetAssociation}</span> : null}
                    </div>
                  </div>

                  <div className="loan-card-amount">
                    <div className="loan-card-balance">
                      {formatINR(loan.outstandingPrincipal, compactIndianNumbers)}
                    </div>
                    <div className="loan-card-orig">
                      of {formatINR(loan.principalOriginal, compactIndianNumbers)} ·{' '}
                      {formatPercent(paidPct, 0)} repaid
                    </div>
                  </div>
                </div>

                <div className="progress-track" aria-hidden="true">
                  <div className="progress-fill" style={{ width: `${paidPct}%` }} />
                </div>

                <div className="loan-metrics-row">
                  <div>
                    <div className="loan-metric-label">Monthly EMI</div>
                    <div className="loan-metric-val">
                      {formatINR(loan.emi)} · {formatOrdinalDay(loan.dueDay)}
                    </div>
                  </div>
                  <div>
                    <div className="loan-metric-label">Interest rate</div>
                    <div className="loan-metric-val">
                      {loan.interestRate}% ({RATE_TYPE_LABELS[loan.rateType]})
                    </div>
                  </div>
                  <div>
                    <div className="loan-metric-label">Contractual end</div>
                    <div className="loan-metric-val">
                      {formatMonthYear(loan.contractualEndDate)}
                    </div>
                  </div>
                  <div>
                    <div className="loan-metric-label">Last updated</div>
                    <div className="loan-metric-val">
                      {formatDate(loan.lastBalanceUpdateDate)}
                    </div>
                  </div>
                </div>

                <div className="loan-card-footer">
                  <div className="flex-row flex-wrap">
                    <span className="flex-row" style={{ gap: 4 }}>
                      <Shield size={13} />
                      {linkedPoliciesCount}{' '}
                      {linkedPoliciesCount === 1 ? 'linked policy' : 'linked policies'}
                    </span>
                    <span>·</span>
                    <span className="flex-row" style={{ gap: 4 }}>
                      <FolderLock size={13} />
                      {linkedDocsCount} {linkedDocsCount === 1 ? 'document' : 'documents'}
                    </span>
                  </div>
                  <span>Source: {loan.lastBalanceSource}</span>
                </div>
              </Card>
            );
          })}
        </div>
      )}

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
