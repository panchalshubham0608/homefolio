import { useState } from 'react';
import {
  Building2,
  Check,
  Edit3,
  FolderLock,
  HardDrive,
  Landmark,
  Lock,
  Mail,
  Phone,
  Printer,
  Shield,
  TrendingUp,
} from 'lucide-react';
import { useHousehold } from '../../context/HouseholdContext';
import { useMarketQuotes } from '../../context/MarketQuotesContext';
import { ASSET_CLASS_LABELS, INSURANCE_TYPE_LABELS } from '../../data/labels';
import type { AppRoute } from '../../types/finance';
import {
  formatDate,
  formatINR,
  formatOrdinalDay,
  formatShares,
} from '../../utils/format';
import { resolveInvestmentValuation } from '../investments/stockMath';
import { toSafeMailtoHref, toSafeTelHref } from '../../utils/validation';
import { Badge, OwnerChip } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card, CardHeader } from '../../components/ui/Card';
import { TextAreaField } from '../../components/ui/Field';
import { MaskedField } from '../../components/ui/MaskedField';
import { Modal } from '../../components/ui/Modal';
import { NoticeBanner } from '../../components/ui/NoticeBanner';
import './EmergencyView.css';

interface EmergencyViewProps {
  onNavigate: (route: AppRoute) => void;
}

export function EmergencyView({ onNavigate }: EmergencyViewProps) {
  const {
    workspace,
    canManageHousehold,
    getOwnerLabel,
    updateEmergencyNote,
    markEmergencyReviewed,
  } = useHousehold();
  const { quotesBySymbol, usdInrRate } = useMarketQuotes();

  const [editNoteOpen, setEditNoteOpen] = useState(false);
  const [draftNote, setDraftNote] = useState(
    workspace.household.settings.emergencyWhatToDoFirst
  );
  const [reviewedDone, setReviewedDone] = useState(false);

  const activeLoans = workspace.loans.filter((l) => l.status === 'active');
  const activePolicies = workspace.policies.filter((p) => p.status === 'active');
  const activeInvestments = workspace.investments.filter((i) => i.status === 'active');

  const handleOpenEdit = () => {
    setDraftNote(workspace.household.settings.emergencyWhatToDoFirst);
    setEditNoteOpen(true);
  };

  const handleSaveNote = () => {
    updateEmergencyNote(draftNote.trim());
    setEditNoteOpen(false);
  };

  const handleMarkReviewed = () => {
    markEmergencyReviewed();
    setReviewedDone(true);
    window.setTimeout(() => setReviewedDone(false), 2500);
  };

  const docsFor = (entityType: 'loan' | 'insurance' | 'investment', entityId: string) =>
    workspace.documents.filter((d) =>
      d.links.some((l) => l.entityType === entityType && l.entityId === entityId)
    );

  return (
    <div className="stack-lg">
      <div className="page-header">
        <div className="stack-xs">
          <div className="flex-row flex-wrap">
            <Badge tone="danger">
              <Lock size={11} /> Authenticated Read-Only View
            </Badge>
            <Badge tone="neutral">{workspace.household.name}</Badge>
          </div>
          <h1 className="page-title">Household Emergency Guide</h1>
          <p className="page-desc">
            A calm, simplified reference for your spouse and invited family members.
            Requires Google sign-in — never exposed via a public link.
          </p>
        </div>

        <div className="page-actions no-print">
          <Button variant="secondary" size="sm" onClick={handleMarkReviewed}>
            {reviewedDone ? (
              <>
                <Check size={14} /> Walkthrough recorded
              </>
            ) : (
              'Confirm walkthrough reviewed'
            )}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => window.print()}
          >
            <Printer size={14} /> Print / Save PDF
          </Button>
        </div>
      </div>

      {/* Prominent Freshness & Security Banner */}
      <NoticeBanner
        tone="emergency"
        title={`Last reviewed ${formatDate(workspace.household.settings.emergencyLastReviewedDate)} by ${workspace.household.settings.emergencyReviewedBy}`}
      >
        All figures below are <strong>manually maintained approximate records</strong> and
        may be out of date. Always confirm exact balances, payouts, and requirements with
        the official bank, insurer, or investment provider listed below.
      </NoticeBanner>

      {/* What to do first note (Owner-editable) */}
      <Card>
        <CardHeader
          title="What to do first"
          subtitle="Plain-language priority steps maintained by the household owner"
          action={
            canManageHousehold ? (
              <Button
                variant="secondary"
                size="sm"
                className="no-print"
                onClick={handleOpenEdit}
              >
                <Edit3 size={14} /> Edit note
              </Button>
            ) : undefined
          }
        />
        <div className="card-pad">
          <div className="emergency-note-box">
            <p className="emergency-note-text">
              {workspace.household.settings.emergencyWhatToDoFirst}
            </p>
          </div>
        </div>
      </Card>

      {/* Key Contacts */}
      <Card>
        <CardHeader
          title={`Important contacts (${workspace.contacts.length})`}
          subtitle="Banks, employer HR, chartered accountant & advisors"
          action={
            <Button
              variant="ghost"
              size="sm"
              className="no-print"
              onClick={() => onNavigate({ page: 'settings', tab: 'contacts' })}
            >
              Manage in Settings
            </Button>
          }
        />
        <div className="card-pad">
          {workspace.contacts.length === 0 ? (
            <p className="text-muted" style={{ fontSize: '0.86rem' }}>
              No contacts added yet. Add your bank RM, employer HR desk, and CA in
              Settings → Contacts.
            </p>
          ) : (
            <div className="grid-2">
              {workspace.contacts.map((c) => {
                const telHref = toSafeTelHref(c.phone);
                const mailHref = toSafeMailtoHref(c.email);
                return (
                  <div key={c.id} className="emergency-contact-card">
                    <div className="flex-between">
                      <strong style={{ fontSize: '0.92rem' }}>{c.name}</strong>
                      {c.priority === 'primary' ? (
                        <Badge tone="danger">Primary</Badge>
                      ) : null}
                    </div>
                    <div className="emergency-contact-role">
                      {c.role} · {c.organisation}
                    </div>
                    <div className="emergency-contact-links">
                      {telHref ? (
                        <a href={telHref} className="flex-row" style={{ gap: 4 }}>
                          <Phone size={13} />
                          <span className="tabular-nums">{c.phone}</span>
                        </a>
                      ) : null}
                      {c.email && mailHref ? (
                        <a href={mailHref} className="flex-row" style={{ gap: 4 }}>
                          <Mail size={13} /> {c.email}
                        </a>
                      ) : null}
                    </div>
                    {c.notes ? (
                      <p className="text-secondary" style={{ fontSize: '0.78rem', marginTop: 4 }}>
                        {c.notes}
                      </p>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </Card>

      {/* Insurance Policies & Claim Instructions */}
      <Card>
        <CardHeader
          title={
            <span className="flex-row">
              <Shield size={16} className="text-positive" />
              Active insurance policies ({activePolicies.length})
            </span>
          }
          subtitle="Insured persons, nominees, expiry dates & claim contact instructions"
        />
        {activePolicies.length === 0 ? (
          <div className="card-pad text-muted" style={{ fontSize: '0.86rem' }}>
            No active insurance policies recorded.
          </div>
        ) : (
          <div className="list-divider">
            {activePolicies.map((pol) => {
              const docs = docsFor('insurance', pol.id);
              return (
                <div key={pol.id} className="emergency-item-row">
                  <div className="flex-between flex-wrap">
                    <div className="flex-row flex-wrap">
                      <strong style={{ fontSize: '0.94rem' }}>{pol.policyName}</strong>
                      <Badge tone={pol.isEmployerProvided ? 'employer' : 'neutral'}>
                        {pol.isEmployerProvided ? (
                          <>
                            <Building2 size={11} /> Employer benefit
                          </>
                        ) : (
                          INSURANCE_TYPE_LABELS[pol.type]
                        )}
                      </Badge>
                      <MaskedField value={pol.policyNumber} label="policy number" />
                    </div>
                    <span className="tabular-nums" style={{ fontWeight: 700, fontSize: '0.92rem' }}>
                      {formatINR(pol.sumAssured)}
                    </span>
                  </div>

                  <div className="emergency-sub-grid">
                    <div>
                      <span className="text-muted">Provider: </span>
                      <strong>{pol.provider}</strong>
                      {pol.employerName ? ` (${pol.employerName})` : ''}
                    </div>
                    <div>
                      <span className="text-muted">Expires: </span>
                      <strong>{formatDate(pol.expiryDate)}</strong>
                    </div>
                    <div>
                      <span className="text-muted">Insured: </span>
                      {pol.insuredPeople.join(', ') || 'Not listed'}
                    </div>
                    <div>
                      <span className="text-muted">Nominee(s): </span>
                      <strong>{pol.nominees.join(', ') || 'Missing — review'}</strong>
                    </div>
                  </div>

                  {pol.claimInstructions ? (
                    <p className="text-secondary" style={{ fontSize: '0.81rem' }}>
                      <strong>How to claim:</strong> {pol.claimInstructions}
                    </p>
                  ) : null}

                  <div className="flex-row flex-wrap" style={{ gap: 8, marginTop: 2 }}>
                    {pol.claimContacts.map((cc, idx) => (
                      <Badge key={idx} tone="neutral">
                        <Phone size={10} /> {cc.label}: {cc.phone || cc.email}
                      </Badge>
                    ))}
                    {docs.map((d) => (
                      <span key={d.id} className="emergency-drive-ref">
                        <HardDrive size={11} /> {d.driveFolder}/{d.fileName}
                      </span>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {/* Active Loans & Linked Cover */}
      <Card>
        <CardHeader
          title={
            <span className="flex-row">
              <Landmark size={16} />
              Active loans ({activeLoans.length})
            </span>
          }
          subtitle="Approximate manually recorded balances, EMI accounts & linked loan cover"
        />
        {activeLoans.length === 0 ? (
          <div className="card-pad text-muted" style={{ fontSize: '0.86rem' }}>
            No active loans recorded.
          </div>
        ) : (
          <div className="list-divider">
            {activeLoans.map((loan) => {
              const docs = docsFor('loan', loan.id);
              const linkedPols = workspace.policies.filter(
                (p) => loan.linkedPolicyIds.includes(p.id) || p.linkedLoanIds.includes(loan.id)
              );
              return (
                <div key={loan.id} className="emergency-item-row">
                  <div className="flex-between flex-wrap">
                    <div className="flex-row flex-wrap">
                      <strong style={{ fontSize: '0.94rem' }}>{loan.name}</strong>
                      <span className="text-muted" style={{ fontSize: '0.8rem' }}>
                        {loan.lender}
                      </span>
                      <MaskedField value={loan.accountRef} label="loan reference" />
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <strong className="tabular-nums" style={{ fontSize: '0.94rem' }}>
                        ~{formatINR(loan.outstandingPrincipal)}
                      </strong>
                      <span className="text-muted" style={{ fontSize: '0.74rem', marginLeft: 6 }}>
                        (as of {formatDate(loan.lastBalanceUpdateDate)})
                      </span>
                    </div>
                  </div>

                  <div className="emergency-sub-grid">
                    <div>
                      <span className="text-muted">Monthly EMI: </span>
                      <strong className="tabular-nums">
                        {formatINR(loan.emi)} ({formatOrdinalDay(loan.dueDay)})
                      </strong>
                    </div>
                    <div>
                      <span className="text-muted">Repayment acct: </span>
                      {loan.repaymentAccountNickname || 'Not recorded'}
                    </div>
                    <div>
                      <span className="text-muted">Linked loan cover: </span>
                      {linkedPols.length > 0
                        ? linkedPols.map((p) => p.policyName).join(', ')
                        : 'None linked'}
                    </div>
                  </div>

                  {docs.length > 0 ? (
                    <div className="flex-row flex-wrap" style={{ marginTop: 2 }}>
                      {docs.map((d) => (
                        <span key={d.id} className="emergency-drive-ref">
                          <HardDrive size={11} /> {d.driveFolder}/{d.fileName}
                        </span>
                      ))}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {/* Investment Providers & Statement Retrieval */}
      <Card>
        <CardHeader
          title={
            <span className="flex-row">
              <TrendingUp size={16} className="text-positive" />
              Investment accounts &amp; statement locations ({activeInvestments.length})
            </span>
          }
          subtitle="Where each holding is held and how to retrieve official statements"
        />
        {activeInvestments.length === 0 ? (
          <div className="card-pad text-muted" style={{ fontSize: '0.86rem' }}>
            No active investments recorded.
          </div>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Holding &amp; Provider</th>
                  <th>Owner / Nominee</th>
                  <th>Where to obtain statement</th>
                  <th className="text-right">Approx. value</th>
                </tr>
              </thead>
              <tbody>
                {activeInvestments.map((inv) => {
                  const owner = getOwnerLabel(inv.ownerLabelId);
                  const val = resolveInvestmentValuation(
                    inv,
                    quotesBySymbol,
                    usdInrRate
                  );
                  return (
                    <tr key={inv.id}>
                      <td>
                        <div style={{ fontWeight: 600 }}>
                          {inv.stock ? `${inv.stock.symbol} · ${inv.name}` : inv.name}
                        </div>
                        <div className="text-muted" style={{ fontSize: '0.75rem' }}>
                          {inv.stock
                            ? `${inv.stock.exchange} · ${formatShares(val.netShares)} shares`
                            : ASSET_CLASS_LABELS[inv.assetClass]}{' '}
                          · {inv.provider}{' '}
                          <MaskedField value={inv.accountFolio} label="folio" />
                        </div>
                      </td>
                      <td>
                        <OwnerChip owner={owner} />
                        <div className="text-muted" style={{ fontSize: '0.75rem', marginTop: 3 }}>
                          {inv.nomineeNotes || 'Nominee not noted'}
                        </div>
                      </td>
                      <td className="text-secondary" style={{ fontSize: '0.8rem' }}>
                        {inv.statementLocation || 'Check platform portal / CAMS CAS'}
                      </td>
                      <td className="text-right tabular-nums">
                        <strong>
                          {val.unitPriceSource === 'live' ? '' : '~'}
                          {formatINR(val.currentValueINR)}
                        </strong>
                        <div className="text-muted" style={{ fontSize: '0.72rem' }}>
                          {val.unitPriceSource === 'live'
                            ? 'Live market'
                            : formatDate(inv.valuationDate)}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Document Directory */}
      <Card>
        <CardHeader
          title={
            <span className="flex-row">
              <FolderLock size={16} />
              Google Drive document directory ({workspace.documents.length})
            </span>
          }
          subtitle={`Private shared root folder: /${workspace.household.drive.rootFolderName}`}
        />
        <div className="card-pad stack-xs">
          {workspace.documents.length === 0 ? (
            <p className="text-muted" style={{ fontSize: '0.85rem' }}>
              No documents registered yet.
            </p>
          ) : (
            workspace.documents.map((doc) => (
              <div
                key={doc.id}
                className="flex-between flex-wrap"
                style={{
                  padding: '8px 0',
                  borderBottom: '1px solid var(--border-subtle)',
                  fontSize: '0.83rem',
                }}
              >
                <div>
                  <strong>{doc.title}</strong>{' '}
                  <span className="text-muted">({doc.issuer})</span>
                </div>
                <span className="emergency-drive-ref">
                  <HardDrive size={11} /> {doc.driveFolder}/{doc.fileName}
                </span>
              </div>
            ))
          )}
        </div>
      </Card>

      {/* Edit 'What to do first' modal (Owner only) */}
      <Modal
        open={editNoteOpen}
        onClose={() => setEditNoteOpen(false)}
        title="Edit 'What to do first' note"
        subtitle="Keep this calm, specific, and easy for family to follow"
        footer={
          <>
            <Button variant="secondary" onClick={() => setEditNoteOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" onClick={handleSaveNote}>
              Save Note
            </Button>
          </>
        }
      >
        <TextAreaField
          id="em-note-edit"
          label="Priority steps for your family"
          value={draftNote}
          onChange={(e) => setDraftNote(e.target.value)}
          style={{ minHeight: 200 }}
          help="Never include internet banking passwords, ATM PINs, OTPs, or CVVs."
        />
      </Modal>
    </div>
  );
}
