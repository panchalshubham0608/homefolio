import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  FolderLock,
  Landmark,
  Plus,
  Search,
  Shield,
} from 'lucide-react';
import { useHousehold } from '../../context/HouseholdContext';
import {
  INSURANCE_TYPE_LABELS,
  PREMIUM_FREQUENCY_LABELS,
} from '../../data/labels';
import type { AppRoute, InsurancePolicy } from '../../types/finance';
import {
  formatDate,
  formatDueCountdown,
  formatINR,
  isExpiredDate,
  isExpiringWithinMonths,
} from '../../utils/format';
import { Badge, OwnerChip } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card, StatTile } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { MaskedField } from '../../components/ui/MaskedField';
import { NoticeBanner } from '../../components/ui/NoticeBanner';
import { PolicyDetailView } from './PolicyDetailView';
import { PolicyFormDrawer } from './PolicyFormDrawer';
import './InsuranceView.css';

interface InsuranceViewProps {
  selectedId?: string;
  onNavigate: (route: AppRoute) => void;
}

type PolicyFilter = 'all' | 'personal' | 'loan_linked' | 'employer' | 'expiring' | 'gaps';

export function InsuranceView({ selectedId, onNavigate }: InsuranceViewProps) {
  const { workspace, canWrite, getOwnerLabel } = useHousehold();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<PolicyFilter>('all');
  const [showArchived, setShowArchived] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);

  const selectedPolicy = selectedId
    ? workspace.policies.find((p) => p.id === selectedId)
    : undefined;

  const { expiryWarningMonths } = workspace.household.settings;

  const stats = useMemo(() => {
    const active = workspace.policies.filter((p) => p.status === 'active');
    const personal = active.filter((p) => !p.isEmployerProvided);
    const employer = active.filter((p) => p.isEmployerProvided);
    const expiring = active.filter((p) =>
      isExpiringWithinMonths(p.expiryDate, expiryWarningMonths)
    );
    const gaps = active.filter(
      (p) => p.nominees.length === 0 || p.claimContacts.length === 0
    );
    return {
      total: active.length,
      personalCount: personal.length,
      employerCount: employer.length,
      expiringCount: expiring.length,
      gapsCount: gaps.length,
      archivedCount: workspace.policies.length - active.length,
    };
  }, [workspace.policies, expiryWarningMonths]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return workspace.policies.filter((p) => {
      if (!showArchived && p.status === 'archived') return false;
      if (filter === 'personal' && p.isEmployerProvided) return false;
      if (filter === 'loan_linked' && p.type !== 'loan_linked' && p.linkedLoanIds.length === 0) {
        return false;
      }
      if (filter === 'employer' && !p.isEmployerProvided) return false;
      if (
        filter === 'expiring' &&
        !isExpiringWithinMonths(p.expiryDate, expiryWarningMonths) &&
        !isExpiredDate(p.expiryDate)
      ) {
        return false;
      }
      if (filter === 'gaps' && p.nominees.length > 0 && p.claimContacts.length > 0) {
        return false;
      }
      if (
        q &&
        !p.policyName.toLowerCase().includes(q) &&
        !p.provider.toLowerCase().includes(q) &&
        !(p.employerName ?? '').toLowerCase().includes(q) &&
        !p.nominees.some((n) => n.toLowerCase().includes(q))
      ) {
        return false;
      }
      return true;
    });
  }, [workspace.policies, showArchived, filter, search, expiryWarningMonths]);

  const personalList = filtered.filter((p) => !p.isEmployerProvided);
  const employerList = filtered.filter((p) => p.isEmployerProvided);

  if (selectedPolicy) {
    return <PolicyDetailView policy={selectedPolicy} onNavigate={onNavigate} />;
  }

  const renderPolicyCard = (pol: InsurancePolicy) => {
    const owner = getOwnerLabel(pol.ownerLabelId);
    const expired = pol.status === 'active' && isExpiredDate(pol.expiryDate);
    const expiringSoon =
      pol.status === 'active' &&
      !expired &&
      isExpiringWithinMonths(pol.expiryDate, expiryWarningMonths);
    const missingNominee = pol.nominees.length === 0;
    const missingClaim = pol.claimContacts.length === 0;
    const docCount = workspace.documents.filter((d) =>
      d.links.some((lnk) => lnk.entityType === 'insurance' && lnk.entityId === pol.id)
    ).length;

    return (
      <Card
        key={pol.id}
        interactive
        className="policy-card"
        onClick={() => onNavigate({ page: 'insurance', id: pol.id })}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onNavigate({ page: 'insurance', id: pol.id });
          }
        }}
      >
        <div className="policy-card-head">
          <div style={{ minWidth: 0 }}>
            <div className="flex-row flex-wrap" style={{ marginBottom: 4 }}>
              <Badge tone={pol.isEmployerProvided ? 'employer' : 'neutral'}>
                {INSURANCE_TYPE_LABELS[pol.type]}
              </Badge>
              <OwnerChip owner={owner} />
              {pol.status === 'archived' ? (
                <Badge tone="stale">Archived</Badge>
              ) : expired ? (
                <Badge tone="danger">Expired</Badge>
              ) : expiringSoon ? (
                <Badge tone="warn">Expiring soon</Badge>
              ) : (
                <Badge tone="active">Active</Badge>
              )}
              {missingNominee ? (
                <Badge tone="danger">
                  <AlertTriangle size={11} /> No nominee
                </Badge>
              ) : null}
              {missingClaim ? (
                <Badge tone="warn">No claim contact</Badge>
              ) : null}
            </div>
            <h3 className="policy-card-name">{pol.policyName}</h3>
            <div className="policy-card-provider">
              <span>{pol.provider}</span>
              {pol.employerName ? <span>· {pol.employerName}</span> : null}
              <MaskedField value={pol.policyNumber} label="policy number" />
            </div>
          </div>

          <div className="policy-sum-box">
            <div className="policy-sum-value">{formatINR(pol.sumAssured, true)}</div>
            <div className="policy-sum-label">
              {pol.isAcceleratedBenefit ? 'Incl. accelerated rider' : 'Sum assured'}
            </div>
          </div>
        </div>

        <div className="policy-meta-strip">
          <div>
            <div className="policy-meta-label">Expiry / renewal</div>
            <div className={`policy-meta-val ${expired ? 'text-danger' : expiringSoon ? 'text-warn' : ''}`.trim()}>
              {formatDate(pol.expiryDate)}
              {expiringSoon || expired ? (
                <span style={{ display: 'block', fontSize: '0.69rem', fontWeight: 500 }}>
                  {formatDueCountdown(pol.expiryDate)}
                </span>
              ) : null}
            </div>
          </div>
          <div>
            <div className="policy-meta-label">Premium</div>
            <div className="policy-meta-val tabular-nums">
              {pol.frequency === 'employer_paid'
                ? 'Employer-paid'
                : `${formatINR(pol.premium)} · ${PREMIUM_FREQUENCY_LABELS[pol.frequency]}`}
            </div>
          </div>
          <div>
            <div className="policy-meta-label">Nominee(s)</div>
            <div className="policy-meta-val truncate">
              {pol.nominees.length > 0 ? pol.nominees.join(', ') : 'Not recorded'}
            </div>
          </div>
        </div>

        <div className="policy-card-foot">
          <div className="flex-row flex-wrap">
            <span>Insured: {pol.insuredPeople.join(', ') || 'Not listed'}</span>
            {pol.linkedLoanIds.length > 0 ? (
              <span className="flex-row" style={{ gap: 3 }}>
                · <Landmark size={12} /> {pol.linkedLoanIds.length} linked loan
              </span>
            ) : null}
            <span className="flex-row" style={{ gap: 3 }}>
              · <FolderLock size={12} /> {docCount} doc{docCount === 1 ? '' : 's'}
            </span>
          </div>
          <span>Reviewed {formatDate(pol.lastReviewedDate)}</span>
        </div>
      </Card>
    );
  };

  return (
    <div className="stack-lg">
      <div className="page-header">
        <div>
          <h1 className="page-title">Insurance</h1>
          <p className="page-desc">
            Personal, loan-linked, and employer-provided policies kept clearly separate.
          </p>
        </div>
        {canWrite ? (
          <Button variant="primary" onClick={() => setDrawerOpen(true)}>
            <Plus size={16} /> Add policy
          </Button>
        ) : null}
      </div>

      <NoticeBanner tone="subtle">
        Sum assured amounts are user-maintained references and are{' '}
        <strong>not combined</strong> across riders or evaluated for coverage adequacy.
        Check each policy schedule PDF for exact terms.
      </NoticeBanner>

      <div className="grid-summary-strip">
        <StatTile
          label="Active policies"
          value={String(stats.total)}
          sub={`${stats.personalCount} personal · ${stats.employerCount} employer`}
        />
        <StatTile
          label={`Expiring within ${expiryWarningMonths} mo`}
          value={String(stats.expiringCount)}
          tone={stats.expiringCount > 0 ? 'warn' : undefined}
          sub={stats.expiringCount > 0 ? 'Review renewals early' : 'None soon'}
        />
        <StatTile
          label="Missing nominee / contact"
          value={String(stats.gapsCount)}
          tone={stats.gapsCount > 0 ? 'danger' : undefined}
          sub={stats.gapsCount > 0 ? 'Complete for claims' : 'All complete'}
        />
        <StatTile
          label="Employer group covers"
          value={String(stats.employerCount)}
          sub="Active while employed"
        />
      </div>

      <div className="toolbar">
        <div className="search-input-wrap">
          <Search size={15} />
          <input
            type="search"
            placeholder="Search insurer, policy, nominee, employer..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Filter insurance policies"
          />
        </div>

        <div className="filter-row">
          {(
            [
              ['all', 'All'],
              ['personal', 'Personal'],
              ['loan_linked', 'Loan-linked'],
              ['employer', 'Employer'],
              ['expiring', `Expiring ≤ ${expiryWarningMonths}m`],
              ['gaps', 'Missing info'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={`chip ${filter === key ? 'active' : ''}`.trim()}
              onClick={() => setFilter(key)}
            >
              {label}
            </button>
          ))}
          {stats.archivedCount > 0 ? (
            <button
              type="button"
              className={`chip ${showArchived ? 'active' : ''}`.trim()}
              onClick={() => setShowArchived((prev) => !prev)}
            >
              Archived ({stats.archivedCount})
            </button>
          ) : null}
        </div>
      </div>

      {filtered.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Shield size={22} />}
            title="No insurance policies match"
            description={
              workspace.policies.length === 0
                ? 'Record life, health, loan-protection, and employer group benefits with nominees and claim instructions.'
                : 'Try changing the active filter or search term.'
            }
            action={
              canWrite && workspace.policies.length === 0 ? (
                <Button variant="primary" onClick={() => setDrawerOpen(true)}>
                  <Plus size={15} /> Add first policy
                </Button>
              ) : undefined
            }
          />
        </Card>
      ) : (
        <div className="stack-lg">
          {personalList.length > 0 ? (
            <section>
              <div className="insurance-section-head">
                <h2 className="insurance-section-title">
                  <Shield size={16} className="text-positive" />
                  Personal &amp; Loan-Linked Policies ({personalList.length})
                </h2>
                <span className="text-muted" style={{ fontSize: '0.76rem' }}>
                  Individually owned
                </span>
              </div>
              <div className="grid-2">{personalList.map(renderPolicyCard)}</div>
            </section>
          ) : null}

          {employerList.length > 0 ? (
            <section>
              <div className="insurance-section-head">
                <h2 className="insurance-section-title">
                  <Building2 size={16} className="text-secondary" />
                  Employer-Provided / Group Benefits ({employerList.length})
                </h2>
                <span className="text-muted" style={{ fontSize: '0.76rem' }}>
                  Dependent on employment
                </span>
              </div>
              <div className="grid-2">{employerList.map(renderPolicyCard)}</div>
            </section>
          ) : null}
        </div>
      )}

      {drawerOpen ? (
        <PolicyFormDrawer
          open={drawerOpen}
          onClose={() => setDrawerOpen(false)}
          onSaved={(id) => onNavigate({ page: 'insurance', id })}
        />
      ) : null}
    </div>
  );
}
