import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CalendarClock,
  ChevronRight,
  FileEdit,
  FolderLock,
  Landmark,
  Plus,
  Shield,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { useHousehold } from '../../context/HouseholdContext';
import {
  COVER_STRUCTURE_LABELS,
  INSURANCE_TYPE_LABELS,
  LIFE_SUBTYPE_LABELS,
  PREMIUM_FREQUENCY_LABELS,
} from '../../data/labels';
import type {
  AppRoute,
  HouseholdDocument,
  HouseholdMember,
  InsurancePolicy,
  PremiumFrequency,
} from '../../types/finance';
import {
  formatDate,
  formatDueCountdown,
  formatINR,
  formatRelativeAge,
  isExpiredDate,
  isExpiringWithinMonths,
} from '../../utils/format';
import {
  resolvePolicyDocumentChecklist,
  resolvePolicyLifeSubType,
} from './policyDocuments';
import { Badge, MemberOwnersChip, OwnerChip } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { InstitutionMark, InstitutionPill } from '../../components/ui/InstitutionBadge';
import { MaskedField } from '../../components/ui/MaskedField';
import { PolicyDetailView } from './PolicyDetailView';
import { PolicyFormDrawer } from './PolicyFormDrawer';
import './InsuranceView.css';

interface InsuranceViewProps {
  selectedId?: string;
  onNavigate: (route: AppRoute) => void;
}

function annualizeRecurringPremium(premium: number, frequency: PremiumFrequency): number {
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

export function InsuranceView({ selectedId, onNavigate }: InsuranceViewProps) {
  const { workspace, canWrite, getOwnerLabel, hasPolicyDraft } = useHousehold();
  const [showArchived, setShowArchived] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);

  const selectedPolicy = selectedId
    ? workspace.policies.find((p) => p.id === selectedId)
    : undefined;

  const { expiryWarningMonths } = workspace.household.settings;

  const docsByPolicyId = useMemo(() => {
    const map = new Map<string, HouseholdDocument[]>();
    for (const doc of workspace.documents) {
      for (const lnk of doc.links) {
        if (lnk.entityType === 'insurance') {
          const existing = map.get(lnk.entityId) ?? [];
          existing.push(doc);
          map.set(lnk.entityId, existing);
        }
      }
    }
    return map;
  }, [workspace.documents]);

  const summary = useMemo(() => {
    const active = workspace.policies.filter((p) => p.status === 'active');
    const personalCount = active.filter((p) => !p.isEmployerProvided).length;
    const employerCount = active.filter((p) => p.isEmployerProvided).length;
    const expiringCount = active.filter(
      (p) =>
        isExpiredDate(p.expiryDate) ||
        isExpiringWithinMonths(p.expiryDate, expiryWarningMonths)
    ).length;

    let annualRecurringPremium = 0;
    let singlePaidCount = 0;
    let readinessCompleted = 0;
    let totalDocsAttached = 0;
    let totalChecklistCompleted = 0;
    let totalChecklistSlots = 0;
    let gapsCount = 0;

    for (const pol of active) {
      annualRecurringPremium += annualizeRecurringPremium(pol.premium, pol.frequency);
      if (pol.frequency === 'single') singlePaidCount += 1;

      const docs = docsByPolicyId.get(pol.id) ?? [];
      totalDocsAttached += docs.length;
      const checklist = resolvePolicyDocumentChecklist(pol, docs);
      totalChecklistCompleted += checklist.completedCount;
      totalChecklistSlots += checklist.totalCount;

      const hasNominee =
        (pol.nomineeDetails?.length ?? 0) > 0 || pol.nominees.length > 0;
      const hasContact = pol.claimContacts.length > 0;
      const hasDocs = docs.length > 0;

      if (hasNominee) readinessCompleted += 1;
      if (hasContact) readinessCompleted += 1;
      if (hasDocs) readinessCompleted += 1;
      if (!hasNominee || !hasContact) gapsCount += 1;
    }

    const readinessPct =
      active.length > 0
        ? Math.round((readinessCompleted / (active.length * 3)) * 100)
        : 0;

    const latestReview = active
      .map((p) => p.lastReviewedDate)
      .filter(Boolean)
      .sort((a, b) => b.localeCompare(a))[0];

    return {
      activeCount: active.length,
      archivedCount: workspace.policies.length - active.length,
      personalCount,
      employerCount,
      expiringCount,
      gapsCount,
      annualRecurringPremium,
      singlePaidCount,
      readinessPct,
      totalDocsAttached,
      totalChecklistCompleted,
      totalChecklistSlots,
      latestReview,
    };
  }, [workspace.policies, docsByPolicyId, expiryWarningMonths]);

  const effectiveShowArchived =
    showArchived || (summary.activeCount === 0 && summary.archivedCount > 0);

  const visiblePolicies = useMemo(
    () =>
      workspace.policies.filter(
        (pol) => effectiveShowArchived || pol.status !== 'archived'
      ),
    [workspace.policies, effectiveShowArchived]
  );

  const personalList = visiblePolicies.filter((p) => !p.isEmployerProvided);
  const employerList = visiblePolicies.filter((p) => p.isEmployerProvided);

  if (selectedPolicy) {
    return <PolicyDetailView policy={selectedPolicy} onNavigate={onNavigate} />;
  }

  // SVG Circular Claim-Readiness Ring math (r = 34, circumference ≈ 213.63)
  const ringRadius = 34;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset =
    ringCircumference - (summary.readinessPct / 100) * ringCircumference;

  // Clean unified empty state when the household has zero policies recorded
  if (workspace.policies.length === 0) {
    return (
      <div className="insurance-page stack-lg">
        <section className="insurance-empty-bento" aria-label="No policies recorded">
          <span className="insurance-empty-bento-icon" aria-hidden="true">
            <ShieldCheck size={26} />
          </span>
          <span className="insurance-hero-eyebrow">Household protection</span>
          <h2 className="insurance-empty-bento-title">
            No insurance policies tracked yet
          </h2>
          <p className="insurance-empty-bento-desc">
            Keep life, loan-protection, health, and employer covers organized in one
            place with nominees, claim contacts, and dedicated Google Drive folders.
          </p>

          <div className="insurance-empty-highlights" aria-hidden="true">
            <span className="insurance-empty-pill">
              <Users size={13} /> Nominees &amp; shares
            </span>
            <span className="insurance-empty-pill">
              <Landmark size={13} /> Loan cover %
            </span>
            <span className="insurance-empty-pill">
              <FolderLock size={13} /> Policy Drive vault
            </span>
          </div>

          {canWrite ? (
            <div className="insurance-empty-bento-action">
              <Button variant="primary" size="lg" onClick={() => setDrawerOpen(true)}>
                {hasPolicyDraft ? (
                  <>
                    <FileEdit size={16} /> Resume policy draft
                  </>
                ) : (
                  <>
                    <Plus size={16} /> Add your first policy
                  </>
                )}
              </Button>
            </div>
          ) : null}
        </section>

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

  const resolvePolicyOwners = (pol: InsurancePolicy): HouseholdMember[] => {
    if (pol.ownerMemberUids && pol.ownerMemberUids.length > 0) {
      return pol.ownerMemberUids
        .map((uid) => workspace.members.find((m) => m.uid === uid))
        .filter((m): m is HouseholdMember => Boolean(m));
    }
    const matched = workspace.members.find((m) => m.ownerLabelId === pol.ownerLabelId);
    return matched ? [matched] : [];
  };

  const renderPolicyPassCard = (pol: InsurancePolicy) => {
    const owner = getOwnerLabel(pol.ownerLabelId);
    const policyOwners = resolvePolicyOwners(pol);
    const lifeSubType = resolvePolicyLifeSubType(pol);
    const typeLabel = lifeSubType
      ? LIFE_SUBTYPE_LABELS[lifeSubType]
      : INSURANCE_TYPE_LABELS[pol.type];
    const isArchived = pol.status === 'archived';
    const expired = pol.status === 'active' && isExpiredDate(pol.expiryDate);
    const expiringSoon =
      pol.status === 'active' &&
      !expired &&
      isExpiringWithinMonths(pol.expiryDate, expiryWarningMonths);
    const hasNominees =
      (pol.nomineeDetails?.length ?? 0) > 0 || pol.nominees.length > 0;
    const missingNominee = !hasNominees;
    const missingClaim = pol.claimContacts.length === 0;
    const policyDocs = docsByPolicyId.get(pol.id) ?? [];
    const docCount = policyDocs.length;

    const nomineeDisplay =
      pol.nomineeDetails && pol.nomineeDetails.length > 0
        ? pol.nomineeDetails.map((n) => `${n.name} (${n.sharePercent}%)`).join(', ')
        : pol.nominees.length > 0
          ? pol.nominees.join(', ')
          : 'Not recorded';

    const firstLoanCov = pol.loanCoverages?.[0];

    return (
      <article
        key={pol.id}
        className={`policy-modern-card ${isArchived ? 'is-archived' : ''}`.trim()}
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
        <div
          className="policy-pass-accent-bar"
          style={{ backgroundColor: isArchived ? '#cbd5e1' : '#0d9488' }}
          aria-hidden="true"
        />

        {/* Whisper-Soft Tinted Top Header */}
        <div
          className="policy-pass-header"
          style={{
            background: isArchived
              ? '#f8fafc'
              : 'linear-gradient(180deg, #f0fdfa 0%, #ffffff 100%)',
          }}
        >
          <div className="policy-modern-head">
            <div className="policy-modern-identity">
              <span className="policy-type-medallion" aria-hidden="true">
                <InstitutionMark name={pol.provider} size="md" />
              </span>

              <div className="policy-modern-title-col">
                <div className="policy-pass-eyebrow-row">
                  <span
                    className={`policy-pass-type-chip ${
                      pol.isEmployerProvided ? 'is-employer' : ''
                    }`.trim()}
                  >
                    {pol.isEmployerProvided ? (
                      <>
                        <Building2 size={11} /> {typeLabel}
                      </>
                    ) : (
                      typeLabel
                    )}
                  </span>
                  <InstitutionPill name={pol.provider} size="xs" />
                </div>

                <h3 className="policy-modern-title">{pol.policyName}</h3>

                <div className="policy-modern-sub">
                  {pol.employerName ? (
                    <>
                      <span>{pol.employerName}</span>
                      <span aria-hidden="true">·</span>
                    </>
                  ) : null}
                  <MaskedField value={pol.policyNumber} label="policy number" />
                  {pol.memberId ? (
                    <span className="policy-member-inline">
                      · ID <MaskedField value={pol.memberId} label="member ID" />
                    </span>
                  ) : null}
                </div>
              </div>
            </div>

            <div className="policy-modern-cover-col">
              <div className="policy-modern-cover tabular-nums">
                {formatINR(pol.sumAssured, true)}
              </div>
              <span className="policy-modern-cover-tag">
                {pol.coverStructure === 'reducing'
                  ? COVER_STRUCTURE_LABELS.reducing
                  : pol.isAcceleratedBenefit
                    ? 'Incl. accelerated rider'
                    : 'Sum assured'}
              </span>
            </div>
          </div>
        </div>

        {/* Crisp White Pass Body */}
        <div className="policy-pass-body">
          <div className="policy-modern-chips">
            {policyOwners.length > 0 ? (
              <MemberOwnersChip
                owners={policyOwners}
                allMembers={workspace.members}
              />
            ) : (
              <OwnerChip owner={owner} />
            )}
            {isArchived ? (
              <Badge tone="stale">Archived</Badge>
            ) : expired ? (
              <Badge tone="danger">Expired</Badge>
            ) : expiringSoon ? (
              <Badge tone="warn">
                <CalendarClock size={11} /> {formatDueCountdown(pol.expiryDate)}
              </Badge>
            ) : (
              <Badge tone="active">Active</Badge>
            )}
            {pol.mwpActEndorsed ? (
              <Badge tone="active">
                <ShieldCheck size={11} /> MWP Act
              </Badge>
            ) : null}
            {pol.linkedLoanIds.length > 0 ? (
              <span className="policy-card-loan-pill tabular-nums">
                <Landmark size={11} />{' '}
                {firstLoanCov && pol.linkedLoanIds.length === 1
                  ? `${firstLoanCov.sharePercent}% loan share`
                  : `${pol.linkedLoanIds.length} linked loan${
                      pol.linkedLoanIds.length === 1 ? '' : 's'
                    }`}
              </span>
            ) : null}
            {missingNominee ? (
              <Badge tone="danger">
                <AlertTriangle size={11} /> Missing nominee
              </Badge>
            ) : null}
            {missingClaim ? <Badge tone="warn">No claim contact</Badge> : null}
          </div>

          <div className="policy-modern-metrics">
            <div className="policy-modern-metric">
              <span className="policy-metric-label">Cover end / renewal</span>
              <span
                className={`policy-metric-val ${
                  expired ? 'text-danger' : expiringSoon ? 'text-warn' : ''
                }`.trim()}
              >
                {formatDate(pol.expiryDate)}
              </span>
            </div>

            <div className="policy-modern-metric">
              <span className="policy-metric-label">Premium</span>
              <span className="policy-metric-val tabular-nums">
                {pol.frequency === 'employer_paid' ? (
                  'Employer-paid'
                ) : (
                  <>
                    {formatINR(pol.premium)}{' '}
                    <span className="policy-metric-sub">
                      · {PREMIUM_FREQUENCY_LABELS[pol.frequency]}
                    </span>
                  </>
                )}
              </span>
            </div>

            <div className="policy-modern-metric">
              <span className="policy-metric-label">Nominee(s)</span>
              <span className="policy-metric-val truncate" title={nomineeDisplay}>
                {nomineeDisplay}
              </span>
            </div>
          </div>

          <div className="policy-modern-footer">
            <div className="policy-modern-footer-left">
              <span className="policy-footer-pill">
                <Users size={12} />
                {pol.insuredPeople.join(', ') || 'Insured not listed'}
              </span>
              <span className="policy-footer-pill">
                <FolderLock size={12} />
                {docCount} {docCount === 1 ? 'doc' : 'docs'}
              </span>
            </div>
            <div className="policy-modern-footer-right">
              <span>Reviewed {formatRelativeAge(pol.lastReviewedDate)}</span>
              <ChevronRight size={15} className="policy-card-arrow" />
            </div>
          </div>
        </div>
      </article>
    );
  };

  return (
    <div className="insurance-page stack-lg">
      {/* Collective Household Protection Hero (mirrors Loans Hero) */}
      <section className="insurance-hero" aria-label="Household insurance overview">
        {summary.activeCount === 0 ? (
          <div className="insurance-hero-empty">
            <span className="insurance-hero-empty-icon" aria-hidden="true">
              <Shield size={24} />
            </span>
            <div className="insurance-hero-empty-copy">
              <span className="insurance-hero-eyebrow">No active policies</span>
              <h2 className="insurance-hero-empty-title">
                Your household has no active policies right now
              </h2>
              <p className="insurance-hero-empty-desc">
                All {summary.archivedCount}{' '}
                {summary.archivedCount === 1
                  ? 'recorded policy is'
                  : 'recorded policies are'}{' '}
                archived below for household reference.
              </p>
            </div>
          </div>
        ) : (
          <>
            <div className="insurance-hero-top">
              <span className="insurance-hero-eyebrow">
                Household protection · {summary.activeCount}{' '}
                {summary.activeCount === 1 ? 'active policy' : 'active policies'}
              </span>
              {summary.latestReview ? (
                <span className="insurance-hero-freshness">
                  Reviewed {formatRelativeAge(summary.latestReview)}
                </span>
              ) : null}
            </div>

            <div className="insurance-hero-main">
              <div className="insurance-hero-copy-col">
                <span className="insurance-hero-label">
                  Active household covers
                </span>
                <div className="insurance-hero-value tabular-nums">
                  {summary.activeCount}{' '}
                  <span className="insurance-hero-unit">
                    {summary.activeCount === 1 ? 'policy' : 'policies'}
                  </span>
                </div>
                <div className="insurance-hero-sub">
                  <strong className="insurance-hero-accent-text">
                    {summary.personalCount} personal &amp; loan-linked
                  </strong>
                  {summary.employerCount > 0
                    ? ` · ${summary.employerCount} employer group`
                    : ' · Individually owned'}
                </div>
                <div className="insurance-hero-note">
                  Cover limits stay separate per policy and are never combined across
                  riders.
                </div>
              </div>

              <div
                className="insurance-hero-ring-wrap"
                aria-label={`${summary.readinessPct}% claim-readiness across nominees, contacts, and documents`}
                title="Share of active policies with nominees, claim contacts, and policy documents attached"
              >
                <svg className="insurance-ring-svg" viewBox="0 0 84 84" aria-hidden="true">
                  <circle
                    className="insurance-ring-track"
                    cx="42"
                    cy="42"
                    r={ringRadius}
                  />
                  <circle
                    className="insurance-ring-progress"
                    cx="42"
                    cy="42"
                    r={ringRadius}
                    stroke="#0d9488"
                    strokeDasharray={ringCircumference}
                    strokeDashoffset={ringOffset}
                  />
                </svg>
                <div className="insurance-ring-center">
                  <span className="insurance-ring-pct tabular-nums">
                    {summary.readinessPct}%
                  </span>
                  <span className="insurance-ring-caption">ready</span>
                </div>
              </div>
            </div>

            {/* Strictly Collective 3-Metric White Elevated Dock */}
            <div className="insurance-hero-dock">
              <div className="insurance-dock-cell">
                <span className="insurance-dock-label">Annual premium</span>
                <span className="insurance-dock-val tabular-nums">
                  {summary.annualRecurringPremium > 0
                    ? formatINR(summary.annualRecurringPremium)
                    : summary.singlePaidCount > 0
                      ? 'Single-pay'
                      : 'Employer-paid'}
                </span>
              </div>

              <div className="insurance-dock-cell">
                <span className="insurance-dock-label">
                  Renewals ≤ {expiryWarningMonths} mo
                </span>
                <span
                  className={`insurance-dock-val tabular-nums ${
                    summary.expiringCount > 0 ? 'is-warn' : ''
                  }`.trim()}
                >
                  {summary.expiringCount === 0
                    ? 'None due'
                    : `${summary.expiringCount} expiring`}
                </span>
              </div>

              <div className="insurance-dock-cell">
                <span className="insurance-dock-label">Essential docs</span>
                <span className="insurance-dock-val tabular-nums">
                  {summary.totalChecklistCompleted} / {summary.totalChecklistSlots}
                </span>
              </div>
            </div>
          </>
        )}
      </section>

      {/* Unsaved Encrypted Draft Banner */}
      {hasPolicyDraft && canWrite ? (
        <div className="insurance-draft-strip">
          <div className="flex-row" style={{ gap: 8 }}>
            <span className="insurance-draft-dot" aria-hidden="true" />
            <span>
              You have an <strong>encrypted unsaved policy draft</strong> on this device.
              Continue anytime or discard it inside the form.
            </span>
          </div>
          <Button variant="soft" size="sm" onClick={() => setDrawerOpen(true)}>
            <FileEdit size={14} /> Resume draft
          </Button>
        </div>
      ) : null}

      {/* Compact Policies List Header + External Add Policy CTA */}
      <div className="insurance-list-header">
        <h2 className="insurance-list-heading">
          {summary.activeCount === 0
            ? `Archived policies (${visiblePolicies.length})`
            : `Your policies (${visiblePolicies.length})`}
        </h2>
        <div className="flex-row" style={{ gap: 8 }}>
          {summary.activeCount > 0 && summary.archivedCount > 0 ? (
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
              {hasPolicyDraft ? (
                <>
                  <FileEdit size={15} /> Resume draft
                </>
              ) : (
                <>
                  <Plus size={15} /> Add policy
                </>
              )}
            </Button>
          ) : null}
        </div>
      </div>

      {/* Individual Policy Pass Cards (Personal & Employer clearly grouped) */}
      <div className="stack-lg">
        {personalList.length > 0 ? (
          <section className="stack-sm">
            {employerList.length > 0 ? (
              <div className="insurance-section-head">
                <h3 className="insurance-section-title">
                  <Shield size={15} className="text-positive" />
                  Personal &amp; Loan-Linked ({personalList.length})
                </h3>
                <span className="insurance-section-meta">Individually owned</span>
              </div>
            ) : null}
            <div className="insurance-card-list">
              {personalList.map(renderPolicyPassCard)}
            </div>
          </section>
        ) : null}

        {employerList.length > 0 ? (
          <section className="stack-sm">
            <div className="insurance-section-head">
              <h3 className="insurance-section-title">
                <Building2 size={15} className="text-secondary" />
                Employer-Provided / Group ({employerList.length})
              </h3>
              <span className="insurance-section-meta">Dependent on employment</span>
            </div>
            <div className="insurance-card-list">
              {employerList.map(renderPolicyPassCard)}
            </div>
          </section>
        ) : null}
      </div>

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
