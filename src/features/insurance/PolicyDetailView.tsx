import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArchiveRestore,
  ArrowLeft,
  Building2,
  ChevronRight,
  ClipboardCheck,
  Edit3,
  FolderLock,
  Landmark,
  Mail,
  Phone,
  Trash2,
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
import { toSafeMailtoHref, toSafeTelHref } from '../../utils/validation';
import { Badge, OwnerChip } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card, CardHeader } from '../../components/ui/Card';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { MaskedField } from '../../components/ui/MaskedField';
import { NoticeBanner } from '../../components/ui/NoticeBanner';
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
    toggleArchivePolicy,
    deletePolicy,
  } = useHousehold();
  const [editOpen, setEditOpen] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);

  const owner = getOwnerLabel(policy.ownerLabelId);
  const expired = policy.status === 'active' && isExpiredDate(policy.expiryDate);
  const expiringSoon =
    policy.status === 'active' &&
    !expired &&
    isExpiringWithinMonths(policy.expiryDate, workspace.household.settings.expiryWarningMonths);

  const linkedLoans = useMemo(
    () =>
      workspace.loans.filter(
        (l) => policy.linkedLoanIds.includes(l.id) || l.linkedPolicyIds.includes(policy.id)
      ),
    [workspace.loans, policy.id, policy.linkedLoanIds]
  );

  const linkedDocs = useMemo(
    () =>
      workspace.documents.filter((d) =>
        d.links.some((lnk) => lnk.entityType === 'insurance' && lnk.entityId === policy.id)
      ),
    [workspace.documents, policy.id]
  );

  const missingNominee = policy.nominees.length === 0;
  const missingClaimContact = policy.claimContacts.length === 0;

  return (
    <div className="stack-lg">
      <button
        type="button"
        className="back-btn"
        onClick={() => onNavigate({ page: 'insurance' })}
      >
        <ArrowLeft size={16} /> Back to Insurance
      </button>

      <div className="page-header">
        <div className="stack-xs">
          <div className="flex-row flex-wrap">
            <Badge tone={policy.isEmployerProvided ? 'employer' : 'neutral'}>
              {policy.isEmployerProvided ? (
                <>
                  <Building2 size={11} /> Employer benefit
                </>
              ) : (
                INSURANCE_TYPE_LABELS[policy.type]
              )}
            </Badge>
            <OwnerChip owner={owner} />
            {policy.status === 'archived' ? (
              <Badge tone="stale">Archived</Badge>
            ) : expired ? (
              <Badge tone="danger">Expired</Badge>
            ) : expiringSoon ? (
              <Badge tone="warn">Expiring soon · {formatDueCountdown(policy.expiryDate)}</Badge>
            ) : (
              <Badge tone="active">Active</Badge>
            )}
            {policy.isAcceleratedBenefit ? (
              <Badge tone="stale">Accelerated / non-additive benefit</Badge>
            ) : null}
          </div>
          <h1 className="page-title">{policy.policyName}</h1>
          <div className="flex-row flex-wrap text-muted" style={{ fontSize: '0.84rem' }}>
            <span>{policy.provider}</span>
            {policy.employerName ? (
              <>
                <span>·</span>
                <span>{policy.employerName}</span>
              </>
            ) : null}
            <span>·</span>
            <MaskedField value={policy.policyNumber} label="policy number" />
          </div>
        </div>

        {canWrite ? (
          <div className="page-actions">
            <Button variant="primary" size="sm" onClick={() => setReviewOpen(true)}>
              <ClipboardCheck size={14} /> Record review
            </Button>
            <Button variant="secondary" size="sm" onClick={() => setEditOpen(true)}>
              <Edit3 size={14} /> Edit policy
            </Button>
          </div>
        ) : null}
      </div>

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
          <Card padded className="stack-md">
            <div className="flex-between flex-wrap">
              <div>
                <div className="meta-item-label">Recorded sum assured / cover limit</div>
                <div className="policy-detail-sum">{formatINR(policy.sumAssured)}</div>
                {policy.sumAssuredNote ? (
                  <p className="text-muted" style={{ fontSize: '0.78rem', marginTop: 4, maxWidth: 480 }}>
                    {policy.sumAssuredNote}
                  </p>
                ) : null}
              </div>
              <div style={{ textAlign: 'right' }}>
                <div className="meta-item-label">Premium</div>
                <div style={{ fontSize: '1.18rem', fontWeight: 700 }} className="tabular-nums">
                  {policy.frequency === 'employer_paid'
                    ? 'Employer-paid'
                    : formatINR(policy.premium)}
                </div>
                <div className="text-muted" style={{ fontSize: '0.76rem' }}>
                  {PREMIUM_FREQUENCY_LABELS[policy.frequency]}
                  {policy.premiumDueDate ? ` · Due ${formatDate(policy.premiumDueDate)}` : ''}
                </div>
              </div>
            </div>

            <div className="meta-grid" style={{ paddingTop: 12, borderTop: '1px solid var(--border-subtle)' }}>
              <div>
                <div className="meta-item-label">Start date</div>
                <div className="meta-item-value">{formatDate(policy.startDate)}</div>
              </div>
              <div>
                <div className="meta-item-label">Expiry / maturity date</div>
                <div className="meta-item-value">{formatDate(policy.expiryDate)}</div>
              </div>
              <div>
                <div className="meta-item-label">Last reviewed</div>
                <div className="meta-item-value">{formatDate(policy.lastReviewedDate)}</div>
              </div>
            </div>

            <div className="grid-2" style={{ paddingTop: 12, borderTop: '1px solid var(--border-subtle)' }}>
              <div>
                <div className="meta-item-label">Insured person(s)</div>
                {policy.insuredPeople.length === 0 ? (
                  <span className="text-muted" style={{ fontSize: '0.84rem' }}>Not listed</span>
                ) : (
                  <div className="flex-row flex-wrap" style={{ marginTop: 4 }}>
                    {policy.insuredPeople.map((person) => (
                      <Badge key={person} tone="neutral">
                        {person}
                      </Badge>
                    ))}
                  </div>
                )}
              </div>
              <div>
                <div className="meta-item-label">Nominee(s)</div>
                {policy.nominees.length === 0 ? (
                  <Badge tone="danger">
                    <AlertTriangle size={11} /> Missing nominee
                  </Badge>
                ) : (
                  <div className="stack-xs" style={{ marginTop: 4 }}>
                    {policy.nominees.map((nom) => (
                      <span key={nom} style={{ fontSize: '0.85rem', fontWeight: 550 }}>
                        {nom}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {policy.assignmentNotes ? (
              <div style={{ paddingTop: 10, borderTop: '1px solid var(--border-subtle)' }}>
                <div className="meta-item-label">Assignment / beneficiary notes</div>
                <p className="text-secondary" style={{ fontSize: '0.86rem' }}>
                  {policy.assignmentNotes}
                </p>
              </div>
            ) : null}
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
                  <div className="meta-item-label">Exclusions, waiting periods &amp; caveats</div>
                  <p className="text-secondary" style={{ fontSize: '0.86rem', whiteSpace: 'pre-line' }}>
                    {policy.exclusionsAndWaiting}
                  </p>
                </div>
              ) : null}

              <div>
                <div className="meta-item-label">Claim instructions</div>
                <p className="text-secondary" style={{ fontSize: '0.87rem', whiteSpace: 'pre-line' }}>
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
                  No review notes recorded yet. Use “Record review” to log your periodic check.
                </p>
              ) : (
                policy.reviewNotes.map((rn) => (
                  <div key={rn.id} className="review-note-item">
                    <div className="flex-between text-muted" style={{ fontSize: '0.75rem', marginBottom: 4 }}>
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

        {/* Right column: Claim contacts, linked loans, linked Drive docs */}
        <div className="stack-lg">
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

          <Card>
            <CardHeader
              title="Linked loans"
              subtitle="Loans covered or referenced by this policy"
            />
            <div className="card-pad stack-sm">
              {linkedLoans.length === 0 ? (
                <p className="text-muted" style={{ fontSize: '0.84rem' }}>
                  Not linked to any loan.
                </p>
              ) : (
                linkedLoans.map((loan) => (
                  <button
                    key={loan.id}
                    type="button"
                    className="policy-linked-btn"
                    onClick={() => onNavigate({ page: 'loans', id: loan.id })}
                  >
                    <div className="flex-row" style={{ minWidth: 0 }}>
                      <Landmark size={16} className="text-muted" style={{ flexShrink: 0 }} />
                      <div style={{ minWidth: 0 }}>
                        <div className="truncate" style={{ fontWeight: 600, fontSize: '0.85rem' }}>
                          {loan.name}
                        </div>
                        <div className="text-muted" style={{ fontSize: '0.75rem' }}>
                          Outstanding {formatINR(loan.outstandingPrincipal, true)}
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
              subtitle="Policy bond, e-cards & schedules"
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
                  No documents linked yet.
                </p>
              ) : (
                linkedDocs.map((doc) => (
                  <button
                    key={doc.id}
                    type="button"
                    className="policy-linked-btn"
                    onClick={() => onNavigate({ page: 'documents' })}
                  >
                    <div className="flex-row" style={{ minWidth: 0 }}>
                      <FolderLock size={16} className="text-muted" style={{ flexShrink: 0 }} />
                      <div style={{ minWidth: 0 }}>
                        <div className="truncate" style={{ fontWeight: 550, fontSize: '0.84rem' }}>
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
