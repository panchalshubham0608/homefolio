import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  CheckSquare,
  Compass,
  Edit3,
  ExternalLink,
  FolderLock,
  HardDrive,
  Info,
  Landmark,
  LifeBuoy,
  Lock,
  Mail,
  Phone,
  Printer,
  Shield,
  ShieldCheck,
  TrendingUp,
  Users,
} from 'lucide-react';
import { useHousehold } from '../../context/HouseholdContext';
import type { AppRoute } from '../../types/finance';
import { formatDate, formatINR, getInitials } from '../../utils/format';
import {
  containsSensitiveCredentialHint,
  toSafeMailtoHref,
  toSafeTelHref,
} from '../../utils/validation';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { TextAreaField } from '../../components/ui/Field';
import { Modal } from '../../components/ui/Modal';
import './EmergencyView.css';

interface EmergencyViewProps {
  onNavigate: (route: AppRoute) => void;
}

const SAFE_DRIVE_ID_RE = /^[A-Za-z0-9_-]{8,128}$/;

function buildSafeDriveFolderUrl(folderId?: string): string | null {
  if (!folderId || !SAFE_DRIVE_ID_RE.test(folderId.trim())) return null;
  return `https://drive.google.com/drive/folders/${encodeURIComponent(folderId.trim())}`;
}

export function EmergencyView({ onNavigate }: EmergencyViewProps) {
  const {
    workspace,
    canManageHousehold,
    updateEmergencyNote,
    markEmergencyReviewed,
  } = useHousehold();

  const [editNoteOpen, setEditNoteOpen] = useState(false);
  const [draftNote, setDraftNote] = useState(
    workspace.household.settings.emergencyWhatToDoFirst
  );
  const [reviewedDone, setReviewedDone] = useState(false);

  const activeLoans = useMemo(
    () => workspace.loans.filter((l) => l.status === 'active'),
    [workspace.loans]
  );
  const activePolicies = useMemo(
    () => workspace.policies.filter((p) => p.status === 'active'),
    [workspace.policies]
  );
  const activeInvestments = useMemo(
    () => workspace.investments.filter((i) => i.status === 'active'),
    [workspace.investments]
  );
  const openTasksCount = useMemo(
    () => workspace.reminders.filter((r) => r.status === 'open').length,
    [workspace.reminders]
  );

  const primaryContacts = useMemo(() => {
    const sorted = [...workspace.contacts].sort((a, b) => {
      if (a.priority !== b.priority) return a.priority === 'primary' ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
    const primaries = sorted.filter((c) => c.priority === 'primary');
    return primaries.length > 0 ? primaries.slice(0, 4) : sorted.slice(0, 2);
  }, [workspace.contacts]);

  const policySummary = useMemo(() => {
    const personal = activePolicies.filter((p) => !p.isEmployerProvided).length;
    const employer = activePolicies.length - personal;
    const missingNominee = activePolicies.filter(
      (p) => (p.nomineeDetails?.length ?? 0) === 0 && p.nominees.length === 0
    ).length;
    return { personal, employer, missingNominee };
  }, [activePolicies]);

  const loanSummary = useMemo(() => {
    const totalEmi = activeLoans.reduce((sum, l) => sum + l.emi, 0);
    const coveredCount = activeLoans.filter((loan) =>
      workspace.policies.some(
        (p) =>
          p.status === 'active' &&
          (loan.linkedPolicyIds.includes(p.id) || p.linkedLoanIds.includes(loan.id))
      )
    ).length;
    return { totalEmi, coveredCount };
  }, [activeLoans, workspace.policies]);

  const investmentPlatforms = useMemo(() => {
    const unique = new Set(
      activeInvestments.map((i) => i.provider.trim()).filter(Boolean)
    );
    return Array.from(unique).sort((a, b) => a.localeCompare(b));
  }, [activeInvestments]);

  const hasFirstStepsNote = Boolean(
    workspace.household.settings.emergencyWhatToDoFirst?.trim()
  );

  const driveFolderUrl = buildSafeDriveFolderUrl(
    workspace.household.drive.rootFolderId
  );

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

  return (
    <div className="emergency-page stack-lg">
      {/* Calm Luminous Pastel Hero */}
      <section className="emergency-hero" aria-label="Household Emergency Guide">
        <div className="emergency-hero-accent" aria-hidden="true" />

        <div className="emergency-hero-top">
          <div className="emergency-hero-badges">
            <span className="emergency-eyebrow">
              <LifeBuoy size={13} aria-hidden="true" />
              Emergency Playbook · {workspace.household.name}
            </span>
            <Badge tone="neutral">
              <Lock size={10} /> Family-only access
            </Badge>
          </div>

          <div className="emergency-hero-actions no-print">
            <Button variant="secondary" size="sm" onClick={handleMarkReviewed}>
              {reviewedDone ? (
                <>
                  <Check size={14} /> Reviewed
                </>
              ) : (
                <>
                  <CheckCircle2 size={14} /> Mark reviewed
                </>
              )}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => window.print()}
            >
              <Printer size={14} /> Print / PDF
            </Button>
          </div>
        </div>

        <div className="emergency-hero-copy">
          <h1 className="emergency-hero-title">Household Emergency Guide</h1>
          <p className="emergency-hero-desc">
            Follow these 5 calm steps to locate key contacts, insurance claims, active
            loans, investments, and original documents inside Homefolio.
          </p>
          <div className="emergency-review-meta">
            Last reviewed{' '}
            <strong>
              {formatDate(workspace.household.settings.emergencyLastReviewedDate)}
            </strong>{' '}
            by <strong>{workspace.household.settings.emergencyReviewedBy}</strong>
          </div>
        </div>

        <div className="emergency-disclaimer">
          <Info size={14} aria-hidden="true" />
          <span>
            This guide helps you navigate to each record safely. Always confirm final
            balances, payouts, and claim requirements directly with the official bank,
            insurer, or platform.
          </span>
        </div>
      </section>

      {/* Owner's Personal First-Steps Note */}
      <section className="emergency-note-card" aria-label="Personal note from owner">
        <div className="emergency-note-head">
          <div className="emergency-note-title-row">
            <span className="emergency-note-icon" aria-hidden="true">
              <Compass size={16} />
            </span>
            <div>
              <h2 className="emergency-note-title">Read this first</h2>
              <p className="emergency-note-sub">
                Personal instructions left by the household owner
              </p>
            </div>
          </div>

          {canManageHousehold ? (
            <Button
              variant="secondary"
              size="sm"
              className="no-print"
              onClick={handleOpenEdit}
            >
              <Edit3 size={14} /> {hasFirstStepsNote ? 'Edit note' : 'Add note'}
            </Button>
          ) : null}
        </div>

        {hasFirstStepsNote ? (
          <p className="emergency-note-text">
            {workspace.household.settings.emergencyWhatToDoFirst}
          </p>
        ) : (
          <p className="text-muted" style={{ fontSize: '0.85rem' }}>
            No personal note added yet. Leave calm pointers here — like who to call first,
            where physical originals are kept, or how family members should coordinate.
          </p>
        )}
      </section>

      {/* 5-Step Guided Navigation Playbook */}
      <div className="emergency-playbook" aria-label="Step-by-step emergency walkthrough">
        {/* STEP 1: Contacts */}
        <article className="emergency-step-card">
          <div className="emergency-step-rail">
            <span className="emergency-step-num is-rose">1</span>
            <span className="emergency-step-line" aria-hidden="true" />
          </div>

          <div className="emergency-step-content">
            <div className="emergency-step-head">
              <div>
                <span className="emergency-step-kicker">Step 1 · Reach out</span>
                <h2 className="emergency-step-title">
                  Call your primary family &amp; financial contacts
                </h2>
              </div>
              <span className="emergency-step-badge-icon is-rose" aria-hidden="true">
                <Users size={17} />
              </span>
            </div>

            <p className="emergency-step-desc">
              Start with your trusted contacts — bank relationship manager, employer HR
              desk, or chartered accountant — so you don&apos;t have to navigate paperwork
              alone.
            </p>

            {primaryContacts.length > 0 ? (
              <div className="emergency-quick-contacts">
                {primaryContacts.map((c) => {
                  const telHref = toSafeTelHref(c.phone);
                  const mailHref = toSafeMailtoHref(c.email);
                  return (
                    <div key={c.id} className="emergency-quick-contact-row">
                      <span className="emergency-contact-avatar" aria-hidden="true">
                        {getInitials(c.name)}
                      </span>
                      <div className="emergency-quick-contact-info">
                        <div className="emergency-quick-contact-name">
                          <strong>{c.name}</strong>
                          {c.priority === 'primary' ? (
                            <Badge tone="danger">Primary</Badge>
                          ) : null}
                        </div>
                        <span className="emergency-quick-contact-role">
                          {c.role} · {c.organisation}
                        </span>
                      </div>
                      <div className="emergency-quick-contact-links">
                        {telHref ? (
                          <a href={telHref} className="emergency-contact-pill is-call">
                            <Phone size={12} aria-hidden="true" />
                            <span className="tabular-nums">{c.phone}</span>
                          </a>
                        ) : null}
                        {c.email && mailHref ? (
                          <a href={mailHref} className="emergency-contact-pill">
                            <Mail size={12} aria-hidden="true" />
                            <span>Email</span>
                          </a>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="emergency-step-summary-row">
                <Badge tone="warn">No contacts saved yet</Badge>
              </div>
            )}

            <div className="emergency-step-footer no-print">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => onNavigate({ page: 'settings', tab: 'contacts' })}
              >
                {workspace.contacts.length > 0
                  ? `View all ${workspace.contacts.length} contacts`
                  : 'Add contacts in Settings'}
                <ArrowRight size={14} />
              </Button>
            </div>
          </div>
        </article>

        {/* STEP 2: Insurance */}
        <article className="emergency-step-card">
          <div className="emergency-step-rail">
            <span className="emergency-step-num is-emerald">2</span>
            <span className="emergency-step-line" aria-hidden="true" />
          </div>

          <div className="emergency-step-content">
            <div className="emergency-step-head">
              <div>
                <span className="emergency-step-kicker">Step 2 · Protection &amp; Claims</span>
                <h2 className="emergency-step-title">
                  Review Insurance policies &amp; claim steps
                </h2>
              </div>
              <span className="emergency-step-badge-icon is-emerald" aria-hidden="true">
                <Shield size={17} />
              </span>
            </div>

            <p className="emergency-step-desc">
              Open the <strong>Insurance</strong> section and tap any policy to see its
              policy number (tap to unmask), nominee details, claim contact desk, claim
              instructions, and attached policy bond.
            </p>

            <div className="emergency-step-summary-row">
              <Badge tone="active">
                {activePolicies.length} active{' '}
                {activePolicies.length === 1 ? 'policy' : 'policies'}
              </Badge>
              {policySummary.personal > 0 ? (
                <Badge tone="neutral">{policySummary.personal} personal</Badge>
              ) : null}
              {policySummary.employer > 0 ? (
                <Badge tone="employer">{policySummary.employer} employer group</Badge>
              ) : null}
              {policySummary.missingNominee > 0 ? (
                <Badge tone="warn">
                  <AlertTriangle size={10} /> {policySummary.missingNominee} missing
                  nominee
                </Badge>
              ) : null}
            </div>

            {activePolicies.length > 0 ? (
              <div className="emergency-shortcuts-wrap no-print">
                <span className="emergency-shortcuts-label">Jump directly to a policy:</span>
                <div className="emergency-shortcut-chips">
                  {activePolicies.map((pol) => (
                    <button
                      key={pol.id}
                      type="button"
                      className="emergency-shortcut-chip"
                      onClick={() => onNavigate({ page: 'insurance', id: pol.id })}
                    >
                      <span>{pol.policyName}</span>
                      <ArrowRight size={12} aria-hidden="true" />
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            <div className="emergency-step-footer no-print">
              <Button
                variant="primary"
                size="sm"
                onClick={() => onNavigate({ page: 'insurance' })}
              >
                Open Insurance <ArrowRight size={14} />
              </Button>
            </div>
          </div>
        </article>

        {/* STEP 3: Loans */}
        <article className="emergency-step-card">
          <div className="emergency-step-rail">
            <span className="emergency-step-num is-indigo">3</span>
            <span className="emergency-step-line" aria-hidden="true" />
          </div>

          <div className="emergency-step-content">
            <div className="emergency-step-head">
              <div>
                <span className="emergency-step-kicker">Step 3 · Liabilities &amp; EMIs</span>
                <h2 className="emergency-step-title">
                  Check active Loans, EMIs &amp; linked loan cover
                </h2>
              </div>
              <span className="emergency-step-badge-icon is-indigo" aria-hidden="true">
                <Landmark size={17} />
              </span>
            </div>

            <p className="emergency-step-desc">
              Open <strong>Loans</strong> to check which bank account pays each monthly
              EMI, whether a credit-life policy covers the loan, and where the sanction
              letter and List of Original Papers (LOD) are stored.
            </p>

            <div className="emergency-step-summary-row">
              <Badge tone={activeLoans.length > 0 ? 'neutral' : 'active'}>
                {activeLoans.length > 0
                  ? `${activeLoans.length} active ${activeLoans.length === 1 ? 'loan' : 'loans'}`
                  : 'No active loans'}
              </Badge>
              {loanSummary.totalEmi > 0 ? (
                <Badge tone="neutral">
                  EMIs ~{formatINR(loanSummary.totalEmi)}/mo
                </Badge>
              ) : null}
              {loanSummary.coveredCount > 0 ? (
                <Badge tone="active">
                  <ShieldCheck size={10} /> {loanSummary.coveredCount} with loan cover
                </Badge>
              ) : null}
            </div>

            {activeLoans.length > 0 ? (
              <div className="emergency-shortcuts-wrap no-print">
                <span className="emergency-shortcuts-label">Jump directly to a loan:</span>
                <div className="emergency-shortcut-chips">
                  {activeLoans.map((loan) => (
                    <button
                      key={loan.id}
                      type="button"
                      className="emergency-shortcut-chip"
                      onClick={() => onNavigate({ page: 'loans', id: loan.id })}
                    >
                      <span>{loan.name}</span>
                      <ArrowRight size={12} aria-hidden="true" />
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            <div className="emergency-step-footer no-print">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => onNavigate({ page: 'loans' })}
              >
                Open Loans <ArrowRight size={14} />
              </Button>
            </div>
          </div>
        </article>

        {/* STEP 4: Investments */}
        <article className="emergency-step-card">
          <div className="emergency-step-rail">
            <span className="emergency-step-num is-teal">4</span>
            <span className="emergency-step-line" aria-hidden="true" />
          </div>

          <div className="emergency-step-content">
            <div className="emergency-step-head">
              <div>
                <span className="emergency-step-kicker">Step 4 · Accounts &amp; Statements</span>
                <h2 className="emergency-step-title">
                  Locate Investment platforms &amp; nominees
                </h2>
              </div>
              <span className="emergency-step-badge-icon is-teal" aria-hidden="true">
                <TrendingUp size={17} />
              </span>
            </div>

            <p className="emergency-step-desc">
              Open <strong>Investments</strong> to see every brokerage, mutual fund AMC,
              bank FD, or retirement account (EPF/PPF/NPS), along with each holding&apos;s
              masked folio reference, nominee note, and how to download official statements.
            </p>

            <div className="emergency-step-summary-row">
              <Badge tone="neutral">
                {activeInvestments.length} active{' '}
                {activeInvestments.length === 1 ? 'holding' : 'holdings'}
              </Badge>
              {investmentPlatforms.length > 0 ? (
                <Badge tone="neutral">
                  {investmentPlatforms.length}{' '}
                  {investmentPlatforms.length === 1 ? 'platform' : 'platforms'}
                  {investmentPlatforms.length <= 3
                    ? `: ${investmentPlatforms.join(', ')}`
                    : ''}
                </Badge>
              ) : null}
            </div>

            <div className="emergency-step-footer no-print">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => onNavigate({ page: 'investments' })}
              >
                Open Investments <ArrowRight size={14} />
              </Button>
            </div>
          </div>
        </article>

        {/* STEP 5: Documents Vault & Follow-ups */}
        <article className="emergency-step-card is-last">
          <div className="emergency-step-rail">
            <span className="emergency-step-num is-slate">5</span>
          </div>

          <div className="emergency-step-content">
            <div className="emergency-step-head">
              <div>
                <span className="emergency-step-kicker">Step 5 · Original PDFs &amp; Follow-ups</span>
                <h2 className="emergency-step-title">
                  Open original documents in Google Drive
                </h2>
              </div>
              <span className="emergency-step-badge-icon is-slate" aria-hidden="true">
                <FolderLock size={17} />
              </span>
            </div>

            <p className="emergency-step-desc">
              Uploaded PDFs (policy bonds, loan sanction letters, LODs, and receipts) are
              attached inside each Loan and Insurance detail page — and backed up inside
              your shared Google Drive folder below.
            </p>

            <div className="emergency-drive-summary-box">
              <div className="flex-row" style={{ gap: 8, minWidth: 0 }}>
                <HardDrive size={15} className="text-positive" aria-hidden="true" />
                <span className="emergency-drive-path-label">
                  /{workspace.household.drive.rootFolderName}
                </span>
              </div>
              <div className="flex-row flex-wrap" style={{ gap: 6 }}>
                <Badge
                  tone={workspace.household.drive.connected ? 'active' : 'stale'}
                >
                  {workspace.household.drive.connected
                    ? 'Drive connected'
                    : 'Not connected'}
                </Badge>
                <Badge tone="neutral">
                  {workspace.documents.length}{' '}
                  {workspace.documents.length === 1 ? 'file linked' : 'files linked'}
                </Badge>
              </div>
            </div>

            <div className="emergency-step-footer no-print">
              {driveFolderUrl ? (
                <a
                  href={driveFolderUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-secondary btn-sm"
                >
                  <HardDrive size={14} /> Open Google Drive folder
                  <ExternalLink size={12} />
                </a>
              ) : (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => onNavigate({ page: 'settings', tab: 'integrations' })}
                >
                  Drive settings <ArrowRight size={14} />
                </Button>
              )}

              {openTasksCount > 0 ? (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => onNavigate({ page: 'tasks' })}
                >
                  <CheckSquare size={14} /> Check {openTasksCount} open{' '}
                  {openTasksCount === 1 ? 'task' : 'tasks'}
                </Button>
              ) : null}
            </div>
          </div>
        </article>
      </div>

      {/* Edit 'Read this first' note modal (Owner only) */}
      <Modal
        open={editNoteOpen}
        onClose={() => setEditNoteOpen(false)}
        title="Edit 'Read this first' note"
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
          label="Personal instructions for your family"
          value={draftNote}
          onChange={(e) => setDraftNote(e.target.value)}
          style={{ minHeight: 200 }}
          help="Never include internet banking passwords, ATM PINs, OTPs, or CVVs."
          warning={
            containsSensitiveCredentialHint(draftNote)
              ? 'Possible password, PIN, or OTP detected — remove credentials before saving.'
              : undefined
          }
        />
      </Modal>
    </div>
  );
}
