import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArchiveRestore,
  ArrowLeft,
  Building2,
  CheckCircle2,
  ChevronRight,
  Circle,
  ClipboardCheck,
  Edit3,
  FileText,
  Landmark,
  Mail,
  Phone,
  Plus,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  UploadCloud,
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
} from '../../types/finance';
import {
  formatDate,
  formatDueCountdown,
  formatINR,
  isExpiredDate,
  isExpiringWithinMonths,
} from '../../utils/format';
import { toSafeMailtoHref, toSafeTelHref } from '../../utils/validation';
import {
  formatFinancialYearLabel,
  getIndianFinancialYearForDate,
  resolveDocumentFinancialYear,
} from '../loans/loanDocuments';
import {
  buildPolicyDriveFolderPath,
  resolvePolicyDocumentChecklist,
  resolvePolicyLifeSubType,
  type PolicyMustHaveDocSpec,
} from './policyDocuments';
import { Badge, MemberOwnersChip, OwnerChip } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card, CardHeader } from '../../components/ui/Card';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { InstitutionMark } from '../../components/ui/InstitutionBadge';
import { MaskedField } from '../../components/ui/MaskedField';
import { NoticeBanner } from '../../components/ui/NoticeBanner';
import { DocumentPreviewModal } from '../documents/DocumentPreviewModal';
import { DriveConnectCard } from '../documents/DriveConnectCard';
import {
  UploadDocumentModal,
  type UploadDocumentPreset,
} from '../documents/UploadDocumentModal';
import { PolicyFormDrawer } from './PolicyFormDrawer';
import { ReviewPolicyModal } from './ReviewPolicyModal';
import './PolicyDetailView.css';

interface PolicyDetailViewProps {
  policy: InsurancePolicy;
  onNavigate: (route: AppRoute) => void;
}

export function PolicyDetailView({ policy, onNavigate }: PolicyDetailViewProps) {
  const {
    workspace,
    canWrite,
    getOwnerLabel,
    clearDriveError,
    toggleArchivePolicy,
    deletePolicy,
  } = useHousehold();
  const [editOpen, setEditOpen] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [uploadPreset, setUploadPreset] = useState<UploadDocumentPreset | null>(null);
  const [previewDoc, setPreviewDoc] = useState<HouseholdDocument | null>(null);

  const owner = getOwnerLabel(policy.ownerLabelId);
  const lifeSubType = resolvePolicyLifeSubType(policy);
  const expired = policy.status === 'active' && isExpiredDate(policy.expiryDate);
  const expiringSoon =
    policy.status === 'active' &&
    !expired &&
    isExpiringWithinMonths(
      policy.expiryDate,
      workspace.household.settings.expiryWarningMonths
    );

  const policyOwners = useMemo((): HouseholdMember[] => {
    if (policy.ownerMemberUids && policy.ownerMemberUids.length > 0) {
      return policy.ownerMemberUids
        .map((uid) => workspace.members.find((m) => m.uid === uid))
        .filter((m): m is HouseholdMember => Boolean(m));
    }
    const matched = workspace.members.find((m) => m.ownerLabelId === policy.ownerLabelId);
    return matched ? [matched] : [];
  }, [policy.ownerMemberUids, policy.ownerLabelId, workspace.members]);

  const linkedLoans = useMemo(
    () =>
      workspace.loans.filter(
        (l) => policy.linkedLoanIds.includes(l.id) || l.linkedPolicyIds.includes(policy.id)
      ),
    [workspace.loans, policy.id, policy.linkedLoanIds]
  );

  const loanCoverageById = useMemo(() => {
    const map = new Map<string, number>();
    for (const cov of policy.loanCoverages ?? []) {
      map.set(cov.loanId, cov.sharePercent);
    }
    return map;
  }, [policy.loanCoverages]);

  const linkedDocs = useMemo(
    () =>
      workspace.documents.filter((d) =>
        d.links.some((lnk) => lnk.entityType === 'insurance' && lnk.entityId === policy.id)
      ),
    [workspace.documents, policy.id]
  );

  const policyDriveFolderPath = useMemo(
    () => buildPolicyDriveFolderPath(workspace.household.drive.rootFolderName, policy),
    [workspace.household.drive.rootFolderName, policy]
  );

  const docChecklist = useMemo(
    () => resolvePolicyDocumentChecklist(policy, linkedDocs),
    [policy, linkedDocs]
  );

  const checklistPct =
    docChecklist.totalCount > 0
      ? Math.round((docChecklist.completedCount / docChecklist.totalCount) * 100)
      : 0;

  const openPolicyDocUpload = (spec?: PolicyMustHaveDocSpec, financialYear?: string) => {
    clearDriveError();
    setUploadPreset({
      policyId: policy.id,
      policyName: policy.policyName,
      policyStartDate: policy.startDate,
      driveFolder: policyDriveFolderPath,
      issuer: policy.provider,
      category: spec?.category ?? 'policy_document',
      title:
        spec && !spec.trackByFinancialYear
          ? `${policy.policyName} — ${spec.label}`
          : undefined,
      checklistKey: spec?.key,
      financialYear: spec?.trackByFinancialYear
        ? financialYear ?? getIndianFinancialYearForDate()
        : undefined,
    });
  };

  const primaryDocSpec = docChecklist.items[0]?.spec;
  const premiumReceiptSpec = docChecklist.items.find(
    (item) => item.spec.key === 'premium_receipt'
  )?.spec;

  const structuredNominees = policy.nomineeDetails ?? [];
  const totalNomineeShare = structuredNominees.reduce(
    (sum, n) => sum + (Number.isFinite(n.sharePercent) ? n.sharePercent : 0),
    0
  );
  const hasAnyNominee = structuredNominees.length > 0 || policy.nominees.length > 0;
  const missingNominee = !hasAnyNominee;
  const missingClaimContact = policy.claimContacts.length === 0;

  const typeLabel = lifeSubType
    ? LIFE_SUBTYPE_LABELS[lifeSubType]
    : INSURANCE_TYPE_LABELS[policy.type];

  return (
    <div className="stack-lg policy-detail-page">
      <div className="policy-detail-nav">
        <button
          type="button"
          className="back-btn"
          onClick={() => onNavigate({ page: 'insurance' })}
        >
          <ArrowLeft size={16} /> Back to Insurance
        </button>

        {canWrite ? (
          <div className="policy-nav-actions">
            <button
              type="button"
              className="policy-nav-pill is-accent"
              onClick={() => setReviewOpen(true)}
            >
              <ClipboardCheck size={14} aria-hidden="true" />
              <span>Record review</span>
            </button>
            <button
              type="button"
              className="policy-nav-pill is-neutral"
              onClick={() => setEditOpen(true)}
            >
              <Edit3 size={14} aria-hidden="true" />
              <span>Edit</span>
            </button>
          </div>
        ) : null}
      </div>

      {/* Airy Luminous Pastel Policy Hero */}
      <section className="policy-detail-hero">
        <div className="policy-hero-accent" aria-hidden="true" />
        <div className="policy-hero-top">
          <div className="policy-hero-identity">
            <span className="policy-hero-medallion" aria-hidden="true">
              <InstitutionMark name={policy.provider} size="lg" />
            </span>
            <div className="policy-hero-title-wrap">
              <div className="flex-row flex-wrap" style={{ gap: 6 }}>
                <Badge tone={policy.isEmployerProvided ? 'employer' : 'active'}>
                  {policy.isEmployerProvided ? (
                    <>
                      <Building2 size={11} /> {typeLabel}
                    </>
                  ) : (
                    typeLabel
                  )}
                </Badge>
                {policy.coverStructure ? (
                  <Badge tone="neutral">
                    {COVER_STRUCTURE_LABELS[policy.coverStructure]}
                  </Badge>
                ) : null}
                {policy.mwpActEndorsed ? (
                  <Badge tone="active">
                    <ShieldCheck size={11} /> MWP Act
                  </Badge>
                ) : null}
                {policyOwners.length > 0 ? (
                  <MemberOwnersChip
                    owners={policyOwners}
                    allMembers={workspace.members}
                  />
                ) : (
                  <OwnerChip owner={owner} />
                )}
                {policy.status === 'archived' ? (
                  <Badge tone="stale">Archived</Badge>
                ) : expired ? (
                  <Badge tone="danger">Expired</Badge>
                ) : expiringSoon ? (
                  <Badge tone="warn">
                    Expiring soon · {formatDueCountdown(policy.expiryDate)}
                  </Badge>
                ) : (
                  <Badge tone="active">Active</Badge>
                )}
                {policy.isAcceleratedBenefit ? (
                  <Badge tone="stale">Accelerated / non-additive</Badge>
                ) : null}
              </div>

              <h1 className="policy-hero-title">{policy.policyName}</h1>

              <div className="policy-hero-meta-line">
                <span className="policy-hero-provider">{policy.provider}</span>
                {policy.employerName ? (
                  <>
                    <span className="policy-hero-sep">·</span>
                    <span>{policy.employerName}</span>
                  </>
                ) : null}
                <span className="policy-hero-sep">·</span>
                <span className="policy-hero-id-chip">
                  <span className="policy-hero-id-lbl">Policy No.</span>
                  <MaskedField value={policy.policyNumber} label="policy number" />
                </span>
                {policy.memberId ? (
                  <>
                    <span className="policy-hero-sep">·</span>
                    <span className="policy-hero-id-chip">
                      <span className="policy-hero-id-lbl">Member ID</span>
                      <MaskedField value={policy.memberId} label="member ID" />
                    </span>
                  </>
                ) : null}
              </div>
            </div>
          </div>
        </div>

        <div className="policy-hero-dock">
          <div className="policy-hero-dock-cell">
            <span className="policy-dock-label">
              {policy.coverStructure === 'reducing'
                ? 'Initial sum insured'
                : 'Sum assured'}
            </span>
            <strong className="policy-dock-value tabular-nums">
              {formatINR(policy.sumAssured)}
            </strong>
            <span className="policy-dock-sub truncate">
              {policy.sumAssuredNote
                ? policy.sumAssuredNote
                : policy.coverStructure
                  ? COVER_STRUCTURE_LABELS[policy.coverStructure]
                  : 'Recorded cover'}
            </span>
          </div>

          <div className="policy-hero-dock-cell">
            <span className="policy-dock-label">Premium</span>
            <strong className="policy-dock-value tabular-nums">
              {policy.frequency === 'employer_paid'
                ? 'Employer-paid'
                : formatINR(policy.premium)}
            </strong>
            <span className="policy-dock-sub truncate">
              {PREMIUM_FREQUENCY_LABELS[policy.frequency]}
              {policy.premiumFinancedInLoan ? ' · Financed in loan' : ''}
              {policy.premiumDueDate ? ` · Due ${formatDate(policy.premiumDueDate)}` : ''}
            </span>
          </div>

          <div className="policy-hero-dock-cell">
            <span className="policy-dock-label">Cover term</span>
            <strong className="policy-dock-value">
              {formatDate(policy.startDate)} – {formatDate(policy.expiryDate)}
            </strong>
            <span className="policy-dock-sub truncate">
              {policy.premiumPaidUntilDate
                ? `Premium paid until ${formatDate(policy.premiumPaidUntilDate)}`
                : `Reviewed ${formatDate(policy.lastReviewedDate)}`}
            </span>
          </div>

          <div className="policy-hero-dock-cell">
            <span className="policy-dock-label">Policy documents</span>
            <strong className="policy-dock-value tabular-nums">
              {docChecklist.completedCount} / {docChecklist.totalCount}{' '}
              <span className="policy-dock-unit">essential</span>
            </strong>
            <span className="policy-dock-sub truncate">
              {linkedDocs.length === 0
                ? 'Ready to attach in Google Drive'
                : `${linkedDocs.length} attached file${linkedDocs.length === 1 ? '' : 's'}`}
            </span>
          </div>
        </div>
      </section>

      {/* Immediate Post-Creation Upload CTA when no policy documents are attached yet */}
      {linkedDocs.length === 0 && canWrite ? (
        <div className="policy-upload-cta-banner">
          <div className="policy-upload-cta-left">
            <span className="policy-upload-cta-icon" aria-hidden="true">
              <UploadCloud size={20} />
            </span>
            <div className="policy-upload-cta-copy">
              <strong className="policy-upload-cta-title">
                Attach your policy bond &amp; schedule
              </strong>
              <p className="policy-upload-cta-desc">
                Upload PDFs directly to this policy’s dedicated Google Drive folder (
                <code>{policyDriveFolderPath}</code>) so family members always have the
                official bond, COI, and premium receipts ready.
              </p>
            </div>
          </div>
          <div className="policy-upload-cta-actions">
            <Button
              variant="primary"
              size="sm"
              onClick={() => openPolicyDocUpload(primaryDocSpec)}
            >
              <Upload size={14} /> Upload policy bond
            </Button>
            {premiumReceiptSpec ? (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => openPolicyDocUpload(premiumReceiptSpec)}
              >
                <Plus size={14} /> Premium receipt
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}

      {missingNominee || missingClaimContact ? (
        <NoticeBanner tone="warn" title="Action recommended for emergency readiness">
          This policy is missing{' '}
          <strong>
            {[
              missingNominee ? 'nominee details' : '',
              missingClaimContact ? 'claim contact information' : '',
            ]
              .filter(Boolean)
              .join(' and ')}
          </strong>
          . Add them via Edit so family members aren’t blocked during a claim.
        </NoticeBanner>
      ) : null}

      <div className="grid-detail">
        <div className="stack-lg">
          {/* Plan Details, Life Assured & Riders */}
          <Card>
            <CardHeader
              title="Coverage & plan details"
              subtitle="Life assured, cover structure, payment schedule & active riders"
            />
            <div className="card-pad stack-md">
              <div className="meta-grid">
                <div>
                  <div className="meta-item-label">Insured person(s)</div>
                  {policy.insuredPeople.length === 0 ? (
                    <span className="text-muted" style={{ fontSize: '0.84rem' }}>
                      Not listed
                    </span>
                  ) : (
                    <div className="flex-row flex-wrap" style={{ marginTop: 4, gap: 6 }}>
                      {policy.insuredPeople.map((person) => (
                        <Badge key={person} tone="neutral">
                          {person}
                        </Badge>
                      ))}
                    </div>
                  )}
                </div>
                <div>
                  <div className="meta-item-label">Cover start date</div>
                  <div className="meta-item-value">{formatDate(policy.startDate)}</div>
                </div>
                <div>
                  <div className="meta-item-label">Cover end / maturity</div>
                  <div className="meta-item-value">{formatDate(policy.expiryDate)}</div>
                </div>
                {policy.premiumPaidUntilDate ? (
                  <div>
                    <div className="meta-item-label">Premium paid until</div>
                    <div className="meta-item-value">
                      {formatDate(policy.premiumPaidUntilDate)}
                    </div>
                  </div>
                ) : null}
                <div>
                  <div className="meta-item-label">Last reviewed</div>
                  <div className="meta-item-value">
                    {formatDate(policy.lastReviewedDate)}
                  </div>
                </div>
              </div>

              {(policy.riders && policy.riders.length > 0) ||
              policy.mwpActEndorsed ||
              policy.premiumFinancedInLoan ? (
                <div className="policy-detail-tags-block">
                  {policy.riders && policy.riders.length > 0 ? (
                    <div className="stack-xs">
                      <div className="meta-item-label">Active riders / add-ons</div>
                      <div className="flex-row flex-wrap" style={{ gap: 6 }}>
                        {policy.riders.map((rider) => (
                          <span key={rider} className="policy-rider-chip">
                            <Sparkles size={11} aria-hidden="true" /> {rider}
                          </span>
                        ))}
                      </div>
                    </div>
                  ) : null}

                  {policy.mwpActEndorsed ? (
                    <div className="policy-flag-callout">
                      <ShieldCheck size={15} className="text-positive" aria-hidden="true" />
                      <span>
                        <strong>MWP Act (Section 6) endorsed:</strong> Claim proceeds are
                        legally ring-fenced for spouse and/or children and cannot be
                        claimed by creditors.
                      </span>
                    </div>
                  ) : null}

                  {policy.premiumFinancedInLoan ? (
                    <div className="policy-flag-callout">
                      <Landmark size={15} className="text-positive" aria-hidden="true" />
                      <span>
                        <strong>Single premium financed in loan:</strong> Premium was
                        funded as part of the linked loan principal rather than paid out
                        of pocket separately.
                      </span>
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>
          </Card>

          {/* Structured Nominees & Beneficiaries */}
          <Card>
            <CardHeader
              title="Nominees & beneficiaries"
              subtitle="Recorded nominee allocation for smooth claim settlement"
              action={
                structuredNominees.length > 0 ? (
                  <Badge tone={totalNomineeShare === 100 ? 'active' : 'warn'}>
                    {totalNomineeShare}% allocated
                  </Badge>
                ) : undefined
              }
            />
            <div className="card-pad stack-sm">
              {structuredNominees.length > 0 ? (
                <div className="policy-nominees-list">
                  {structuredNominees.map((nom, idx) => (
                    <div key={`${nom.name}-${idx}`} className="policy-nominee-row">
                      <div className="policy-nominee-left">
                        <span className="policy-nominee-avatar" aria-hidden="true">
                          {nom.name.trim().charAt(0).toUpperCase() || <Users size={13} />}
                        </span>
                        <div className="policy-nominee-copy">
                          <div className="policy-nominee-name-row">
                            <strong>{nom.name}</strong>
                            <span className="policy-nominee-rel">
                              {nom.relationship}
                            </span>
                          </div>
                          {nom.appointeeName ? (
                            <span className="policy-nominee-appointee">
                              Appointee (minor nominee): {nom.appointeeName}
                            </span>
                          ) : null}
                        </div>
                      </div>
                      <span className="policy-nominee-share tabular-nums">
                        {nom.sharePercent}%
                      </span>
                    </div>
                  ))}
                </div>
              ) : policy.nominees.length > 0 ? (
                <div className="stack-xs">
                  {policy.nominees.map((nom) => (
                    <div key={nom} className="policy-nominee-row">
                      <strong style={{ fontSize: '0.86rem' }}>{nom}</strong>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="flex-row" style={{ gap: 8 }}>
                  <Badge tone="danger">
                    <AlertTriangle size={11} /> Missing nominee
                  </Badge>
                  <span className="text-muted" style={{ fontSize: '0.82rem' }}>
                    Add nominee names and share % via Edit policy.
                  </span>
                </div>
              )}

              {policy.assignmentNotes ? (
                <div className="policy-assignment-box">
                  <div className="meta-item-label">Assignment / beneficiary notes</div>
                  <p className="text-secondary" style={{ fontSize: '0.85rem' }}>
                    {policy.assignmentNotes}
                  </p>
                </div>
              ) : null}
            </div>
          </Card>

          {/* Coverage highlights, exclusions & claim steps */}
          <Card>
            <CardHeader
              title="Coverage terms & claim instructions"
              subtitle="Always verify exact wording in the attached official policy PDF"
            />
            <div className="card-pad stack-md">
              {policy.coverageHighlights.length > 0 ? (
                <div>
                  <div className="meta-item-label" style={{ marginBottom: 6 }}>
                    Recorded highlights
                  </div>
                  <ul className="policy-bullets">
                    {policy.coverageHighlights.map((item, i) => (
                      <li key={i}>{item}</li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {policy.exclusionsAndWaiting ? (
                <div>
                  <div className="meta-item-label">
                    Exclusions, waiting periods &amp; caveats
                  </div>
                  <p
                    className="text-secondary"
                    style={{ fontSize: '0.86rem', whiteSpace: 'pre-line' }}
                  >
                    {policy.exclusionsAndWaiting}
                  </p>
                </div>
              ) : null}

              <div>
                <div className="meta-item-label">Claim instructions</div>
                <p
                  className="text-secondary"
                  style={{ fontSize: '0.87rem', whiteSpace: 'pre-line' }}
                >
                  {policy.claimInstructions || 'No claim instructions recorded yet.'}
                </p>
              </div>
            </div>
          </Card>

          {/* Review history */}
          <Card>
            <CardHeader
              title={`Review history (${policy.reviewNotes.length})`}
              subtitle={`Last reviewed ${formatDate(policy.lastReviewedDate)}`}
            />
            <div className="card-pad stack-sm">
              {policy.reviewNotes.length === 0 ? (
                <p className="text-muted" style={{ fontSize: '0.84rem' }}>
                  No review notes recorded yet. Use “Record review” to log your periodic
                  check.
                </p>
              ) : (
                policy.reviewNotes.map((rn) => (
                  <div key={rn.id} className="review-note-item">
                    <div
                      className="flex-between text-muted"
                      style={{ fontSize: '0.75rem', marginBottom: 4 }}
                    >
                      <strong>{rn.reviewedBy}</strong>
                      <span>{formatDate(rn.date)}</span>
                    </div>
                    <p>{rn.note}</p>
                  </div>
                ))
              )}
            </div>
          </Card>
        </div>

        {/* Right column: Policy Drive Documents, Linked Loans, Claim Contacts & Audit */}
        <div className="stack-lg">
          <Card>
            <CardHeader
              title="Policy documents"
              subtitle={`${docChecklist.completedCount} of ${docChecklist.totalCount} essential docs`}
              action={
                canWrite ? (
                  <Button
                    variant="soft"
                    size="sm"
                    onClick={() => openPolicyDocUpload()}
                  >
                    <Upload size={13} /> Upload
                  </Button>
                ) : undefined
              }
            />
            <div className="card-pad stack-md">
              {/* Dedicated Google Drive Folder Strip */}
              <DriveConnectCard variant="policy" policy={policy} />

              {/* Must-Have Documents Checklist */}
              <div className="policy-checklist-section">
                <div className="policy-checklist-head">
                  <span className="policy-checklist-label">
                    Must-have for {typeLabel}
                  </span>
                  <span className="policy-checklist-count tabular-nums">
                    {docChecklist.completedCount}/{docChecklist.totalCount}
                  </span>
                </div>
                <div className="policy-checklist-track" aria-hidden="true">
                  <div
                    className="policy-checklist-fill"
                    style={{ width: `${checklistPct}%` }}
                  />
                </div>

                <div className="policy-doc-checklist">
                  {docChecklist.items.map(({ spec, matchedDoc, matchedDocs }) => {
                    if (spec.allowMultiple && matchedDocs.length > 0) {
                      return (
                        <div key={spec.key} className="policy-doc-group">
                          <div className="policy-doc-group-head">
                            <div className="policy-doc-group-id">
                              <span
                                className="policy-doc-status is-done"
                                aria-hidden="true"
                              >
                                <CheckCircle2 size={16} />
                              </span>
                              <span className="policy-doc-name">{spec.label}</span>
                              <span className="policy-doc-count-tag tabular-nums">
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
                                className="policy-doc-upload-pill"
                                onClick={() => openPolicyDocUpload(spec)}
                              >
                                <Plus size={12} />{' '}
                                {spec.trackByFinancialYear ? 'Add FY' : 'Add'}
                              </button>
                            ) : null}
                          </div>

                          <div className="policy-doc-group-list">
                            {matchedDocs.map((doc) => {
                              const fy = resolveDocumentFinancialYear(doc);
                              return (
                                <button
                                  key={doc.id}
                                  type="button"
                                  className="policy-doc-subrow"
                                  onClick={() => setPreviewDoc(doc)}
                                >
                                  <div className="policy-doc-copy">
                                    <div className="policy-doc-title-row">
                                      {fy ? (
                                        <span className="policy-doc-fy-pill tabular-nums">
                                          {formatFinancialYearLabel(fy)}
                                        </span>
                                      ) : null}
                                      <span className="policy-doc-subrow-title truncate">
                                        {doc.fileName}
                                      </span>
                                      {doc.syncStatus === 'drive_synced' ? (
                                        <span className="policy-doc-drive-tag">Drive</span>
                                      ) : null}
                                    </div>
                                    <span className="policy-doc-sub truncate">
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
                        className="policy-doc-row is-done"
                        onClick={() => setPreviewDoc(matchedDoc)}
                      >
                        <span className="policy-doc-status is-done" aria-hidden="true">
                          <CheckCircle2 size={16} />
                        </span>
                        <div className="policy-doc-copy">
                          <div className="policy-doc-title-row">
                            <span className="policy-doc-name">{spec.label}</span>
                            {matchedDoc.syncStatus === 'drive_synced' ? (
                              <span className="policy-doc-drive-tag">Drive</span>
                            ) : null}
                          </div>
                          <span className="policy-doc-sub truncate">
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
                      <div key={spec.key} className="policy-doc-row is-missing">
                        <span className="policy-doc-status" aria-hidden="true">
                          <Circle size={15} />
                        </span>
                        <div className="policy-doc-copy">
                          <span className="policy-doc-name">{spec.label}</span>
                          <span className="policy-doc-sub">{spec.hint}</span>
                        </div>
                        {canWrite ? (
                          <button
                            type="button"
                            className="policy-doc-upload-pill"
                            onClick={() => openPolicyDocUpload(spec)}
                          >
                            <Plus size={12} /> Add
                          </button>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Additional Attached Documents */}
              {docChecklist.additionalDocs.length > 0 ? (
                <div className="policy-extra-docs">
                  <div className="policy-checklist-label">
                    Other attached documents ({docChecklist.additionalDocs.length})
                  </div>
                  <div className="policy-doc-checklist">
                    {docChecklist.additionalDocs.map((doc) => (
                      <button
                        key={doc.id}
                        type="button"
                        className="policy-doc-row is-done"
                        onClick={() => setPreviewDoc(doc)}
                      >
                        <span className="policy-doc-status is-extra" aria-hidden="true">
                          <FileText size={15} />
                        </span>
                        <div className="policy-doc-copy">
                          <div className="policy-doc-title-row">
                            <span className="policy-doc-name truncate">{doc.title}</span>
                            {doc.syncStatus === 'drive_synced' ? (
                              <span className="policy-doc-drive-tag">Drive</span>
                            ) : null}
                          </div>
                          <span className="policy-doc-sub truncate">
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

          {/* Linked Loans & Loan Share Covered */}
          <Card>
            <CardHeader
              title="Linked loans & share covered"
              subtitle="Loans covered or referenced by this policy"
            />
            <div className="card-pad stack-sm">
              {linkedLoans.length === 0 ? (
                <p className="text-muted" style={{ fontSize: '0.84rem' }}>
                  Not linked to any loan.
                </p>
              ) : (
                linkedLoans.map((loan) => {
                  const sharePercent = loanCoverageById.get(loan.id);
                  return (
                    <button
                      key={loan.id}
                      type="button"
                      className="policy-linked-btn"
                      onClick={() => onNavigate({ page: 'loans', id: loan.id })}
                    >
                      <div className="flex-row" style={{ minWidth: 0, gap: 10 }}>
                        <span className="policy-linked-icon" aria-hidden="true">
                          <Landmark size={15} />
                        </span>
                        <div style={{ minWidth: 0 }}>
                          <div
                            className="truncate"
                            style={{ fontWeight: 650, fontSize: '0.85rem' }}
                          >
                            {loan.name}
                          </div>
                          <div
                            className="flex-row flex-wrap"
                            style={{ gap: 6, marginTop: 2 }}
                          >
                            <span className="text-muted" style={{ fontSize: '0.74rem' }}>
                              Outstanding {formatINR(loan.outstandingPrincipal, true)}
                            </span>
                            {sharePercent !== undefined ? (
                              <span className="policy-loan-share-pill tabular-nums">
                                {sharePercent}% covered
                              </span>
                            ) : null}
                          </div>
                        </div>
                      </div>
                      <ChevronRight
                        size={15}
                        className="text-muted"
                        style={{ flexShrink: 0 }}
                      />
                    </button>
                  );
                })
              )}
            </div>
          </Card>

          {/* Claim Contacts */}
          <Card>
            <CardHeader
              title="Claims & support contacts"
              subtitle="Official insurer, agent, or HR benefits desk"
            />
            <div className="card-pad stack-sm">
              {policy.claimContacts.length === 0 ? (
                <p className="text-danger" style={{ fontSize: '0.84rem' }}>
                  No claim contact saved yet. Add one via Edit.
                </p>
              ) : (
                policy.claimContacts.map((c, idx) => {
                  const telHref = toSafeTelHref(c.phone);
                  const mailHref = toSafeMailtoHref(c.email);
                  return (
                    <div key={`${c.label}-${idx}`} className="claim-contact-card">
                      <strong style={{ fontSize: '0.86rem' }}>{c.label}</strong>
                      <div className="claim-contact-links">
                        {c.phone && telHref ? (
                          <a href={telHref} className="flex-row" style={{ gap: 4 }}>
                            <Phone size={13} /> {c.phone}
                          </a>
                        ) : null}
                        {c.email && mailHref ? (
                          <a href={mailHref} className="flex-row" style={{ gap: 4 }}>
                            <Mail size={13} /> {c.email}
                          </a>
                        ) : null}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </Card>

          <Card padded className="stack-sm">
            <div className="meta-item-label">Audit metadata</div>
            <div className="text-secondary" style={{ fontSize: '0.79rem' }}>
              Created {formatDate(policy.createdAt)} by {policy.createdBy}
              <br />
              Updated {formatDate(policy.updatedAt)} by {policy.updatedBy}
            </div>
            {canWrite ? (
              <div className="flex-row flex-wrap" style={{ paddingTop: 6 }}>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => toggleArchivePolicy(policy.id)}
                >
                  {policy.status === 'active' ? (
                    <>
                      <Archive size={14} /> Archive
                    </>
                  ) : (
                    <>
                      <ArchiveRestore size={14} /> Restore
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
          </Card>
        </div>
      </div>

      {editOpen ? (
        <PolicyFormDrawer
          open={editOpen}
          onClose={() => setEditOpen(false)}
          editingPolicy={policy}
        />
      ) : null}

      {uploadPreset ? (
        <UploadDocumentModal
          open={Boolean(uploadPreset)}
          onClose={() => setUploadPreset(null)}
          preset={uploadPreset}
        />
      ) : null}

      {previewDoc ? (
        <DocumentPreviewModal
          document={previewDoc}
          onClose={() => setPreviewDoc(null)}
          onNavigate={onNavigate}
        />
      ) : null}

      {reviewOpen ? (
        <ReviewPolicyModal
          open={reviewOpen}
          onClose={() => setReviewOpen(false)}
          policy={policy}
        />
      ) : null}

      <ConfirmDialog
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        onConfirm={() => {
          deletePolicy(policy.id);
          onNavigate({ page: 'insurance' });
        }}
        title={`Delete "${policy.policyName}"?`}
        description="This permanently removes the policy and its review history. Consider archiving expired policies instead to retain claim history."
        confirmLabel="Delete permanently"
      />
    </div>
  );
}
