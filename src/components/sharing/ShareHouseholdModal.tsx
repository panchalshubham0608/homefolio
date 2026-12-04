import { useState, type FormEvent } from 'react';
import {
  Check,
  Copy,
  HardDrive,
  Lock,
  Trash2,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import { useHousehold } from '../../context/HouseholdContext';
import { MEMBER_ROLE_DESCRIPTIONS, MEMBER_ROLE_LABELS } from '../../data/labels';
import type { HouseholdMember, MemberRole } from '../../types/finance';
import { formatDate, getInitials } from '../../utils/format';
import { maskEmail } from '../../utils/mask';
import { isValidEmail } from '../../utils/validation';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { SelectField, TextField } from '../ui/Field';
import { Modal } from '../ui/Modal';
import { NoticeBanner } from '../ui/NoticeBanner';
import './ShareHouseholdModal.css';

interface ShareHouseholdModalProps {
  open: boolean;
  onClose: () => void;
}

export function ShareHouseholdModal({ open, onClose }: ShareHouseholdModalProps) {
  const {
    workspace,
    currentMember,
    canManageHousehold,
    inviteFamilyMember,
    revokeInvite,
    simulateAcceptInvite,
    updateMemberRole,
    toggleMemberDriveAccess,
    removeMember,
    switchActiveMember,
  } = useHousehold();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [relationship, setRelationship] = useState('Spouse');
  const [role, setRole] = useState<Exclude<MemberRole, 'owner'>>('member');
  const [grantDriveAccess, setGrantDriveAccess] = useState(true);
  const [formError, setFormError] = useState('');
  const [createdNotice, setCreatedNotice] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [memberToRemove, setMemberToRemove] = useState<HouseholdMember | null>(null);

  const pendingInvites = workspace.invites.filter((i) => i.status === 'pending');

  const handleInvite = (e: FormEvent) => {
    e.preventDefault();
    setFormError('');
    setCreatedNotice('');

    if (!name.trim()) {
      setFormError('Please enter your family member’s name.');
      return;
    }
    if (!isValidEmail(email)) {
      setFormError('Please enter a valid Google email address.');
      return;
    }
    const normalized = email.trim().toLowerCase();
    if (workspace.members.some((m) => m.email.toLowerCase() === normalized)) {
      setFormError('This email already belongs to an active household member.');
      return;
    }
    if (pendingInvites.some((i) => i.email.toLowerCase() === normalized)) {
      setFormError('An active invitation is already pending for this email.');
      return;
    }

    const created = inviteFamilyMember({
      inviteeName: name,
      email: normalized,
      relationship,
      role,
      grantDriveAccess,
    });
    setCreatedNotice(
      `Invitation created for ${created.inviteeName} (code ${created.inviteCode}). They will need to sign in with Google using this invited email.`
    );
    setName('');
    setEmail('');
  };

  const copyInviteText = async (inviteId: string, inviteCode: string) => {
    const shareText = `You're invited to join "${workspace.household.name}" on Homefolio. Sign in with Google using your invited email and enter code: ${inviteCode}`;
    try {
      await navigator.clipboard.writeText(shareText);
      setCopiedId(inviteId);
      window.setTimeout(() => setCopiedId(null), 2000);
    } catch {
      setCopiedId(null);
    }
  };

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        title={`Share ${workspace.household.name}`}
        subtitle="Invite your spouse or family members with authenticated Google access"
        size="lg"
      >
        <div className="stack-lg">
          <NoticeBanner tone="info" icon={<Lock size={16} />}>
            <strong>Authenticated access only.</strong> There is no public or anonymous
            link. Invited family members must sign in with Google using the exact invited
            email. In production, Firestore Security Rules &amp; Google Drive folder ACLs
            enforce these roles server-side.
          </NoticeBanner>

          {/* Invite form (Owner only) */}
          {canManageHousehold ? (
            <form className="share-invite-form" onSubmit={handleInvite} noValidate>
              <div className="flex-row" style={{ fontWeight: 650, fontSize: '0.9rem' }}>
                <UserPlus size={16} />
                Invite a family member
              </div>

              <div className="form-grid-2">
                <TextField
                  id="share-invite-name"
                  label="Full name"
                  required
                  placeholder="e.g. Meera Sharma"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
                <TextField
                  id="share-invite-email"
                  label="Google email address"
                  type="email"
                  required
                  placeholder="name@gmail.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>

              <div className="form-grid-2">
                <SelectField
                  id="share-invite-rel"
                  label="Relationship"
                  value={relationship}
                  onChange={(e) => setRelationship(e.target.value)}
                >
                  <option value="Spouse">Spouse / Partner</option>
                  <option value="Parent">Parent</option>
                  <option value="Sibling">Sibling</option>
                  <option value="Adult Child">Adult Child</option>
                  <option value="Trusted Family">Other Trusted Family</option>
                </SelectField>

                <SelectField
                  id="share-invite-role"
                  label="Access level"
                  value={role}
                  onChange={(e) => setRole(e.target.value as Exclude<MemberRole, 'owner'>)}
                >
                  <option value="member">Member — Read &amp; Write</option>
                  <option value="viewer">Viewer — Read-Only &amp; Emergency</option>
                </SelectField>
              </div>

              <p className="field-help" style={{ marginTop: -4 }}>
                {MEMBER_ROLE_DESCRIPTIONS[role]}
              </p>

              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={grantDriveAccess}
                  onChange={(e) => setGrantDriveAccess(e.target.checked)}
                />
                <span>
                  <strong>Also share private Google Drive folder</strong> (
                  <code>/{workspace.household.drive.rootFolderName}</code>) with matching{' '}
                  {role === 'member' ? 'Editor' : 'Viewer'} permission
                </span>
              </label>

              {formError ? (
                <span className="field-error" role="alert">
                  {formError}
                </span>
              ) : null}

              {createdNotice ? (
                <div className="badge badge-active" style={{ padding: '6px 10px', whiteSpace: 'normal', borderRadius: 8 }}>
                  <Check size={14} style={{ flexShrink: 0 }} />
                  <span>{createdNotice}</span>
                </div>
              ) : null}

              <div className="flex-between">
                <span className="text-muted" style={{ fontSize: '0.75rem' }}>
                  Invite expires automatically in 7 days.
                </span>
                <Button type="submit" variant="primary" size="sm">
                  <UserPlus size={14} /> Create Invitation
                </Button>
              </div>
            </form>
          ) : (
            <NoticeBanner tone="subtle">
              Only a <strong>Household Owner</strong> can invite or remove members and
              change roles. Contact the household owner to adjust access.
            </NoticeBanner>
          )}

          {/* Active Members */}
          <div>
            <div className="share-section-heading">
              Active family members ({workspace.members.length})
            </div>
            <div className="stack-sm">
              {workspace.members.map((member) => {
                const isSelf = member.uid === currentMember.uid;
                return (
                  <div key={member.uid} className="share-member-row">
                    <div className="share-member-left">
                      <span className="avatar-circle lg" aria-hidden="true">
                        {getInitials(member.displayName)}
                      </span>
                      <div style={{ minWidth: 0 }}>
                        <div className="share-member-name">
                          <span>{member.displayName}</span>
                          {isSelf ? <Badge tone="active">You</Badge> : null}
                          <Badge
                            tone={
                              member.role === 'owner'
                                ? 'goal'
                                : member.role === 'member'
                                  ? 'neutral'
                                  : 'stale'
                            }
                          >
                            {MEMBER_ROLE_LABELS[member.role]}
                          </Badge>
                        </div>
                        <div className="share-member-meta">
                          <span>{maskEmail(member.email)}</span>
                          <span>·</span>
                          <span>{member.relationship}</span>
                          <span>·</span>
                          <span className="flex-row" style={{ gap: 3 }}>
                            <HardDrive size={11} />
                            {member.driveAccessGranted ? 'Drive shared' : 'No Drive access'}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="share-member-actions">
                      {!isSelf ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => switchActiveMember(member.uid)}
                          title="Switch view to check this member's permissions"
                        >
                          View as
                        </Button>
                      ) : null}

                      {canManageHousehold && member.role !== 'owner' ? (
                        <>
                          <select
                            className="share-role-select"
                            aria-label={`Role for ${member.displayName}`}
                            value={member.role}
                            onChange={(e) =>
                              updateMemberRole(member.uid, e.target.value as MemberRole)
                            }
                          >
                            <option value="member">Member</option>
                            <option value="viewer">Viewer</option>
                            <option value="owner">Co-Owner</option>
                          </select>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => toggleMemberDriveAccess(member.uid)}
                            title="Toggle Google Drive folder sharing"
                          >
                            {member.driveAccessGranted ? 'Unshare Drive' : 'Share Drive'}
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label={`Remove ${member.displayName}`}
                            onClick={() => setMemberToRemove(member)}
                          >
                            <Trash2 size={15} className="text-danger" />
                          </Button>
                        </>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Pending Invitations */}
          {pendingInvites.length > 0 ? (
            <div>
              <div className="share-section-heading">
                Pending invitations ({pendingInvites.length})
              </div>
              <div className="stack-sm">
                {pendingInvites.map((inv) => (
                  <div key={inv.id} className="share-member-row">
                    <div className="share-member-left">
                      <div style={{ minWidth: 0 }}>
                        <div className="share-member-name">
                          <span>{inv.inviteeName}</span>
                          <Badge tone="warn">Pending</Badge>
                          <span className="invite-code-pill">{inv.inviteCode}</span>
                        </div>
                        <div className="share-member-meta">
                          <span>{maskEmail(inv.email)}</span>
                          <span>·</span>
                          <span>
                            {inv.relationship} ({MEMBER_ROLE_LABELS[inv.role]})
                          </span>
                          <span>·</span>
                          <span>Expires {formatDate(inv.expiresAt)}</span>
                        </div>
                      </div>
                    </div>

                    <div className="share-member-actions">
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => copyInviteText(inv.id, inv.inviteCode)}
                      >
                        {copiedId === inv.id ? (
                          <>
                            <Check size={13} /> Copied
                          </>
                        ) : (
                          <>
                            <Copy size={13} /> Copy invite
                          </>
                        )}
                      </Button>
                      {canManageHousehold ? (
                        <>
                          <Button
                            variant="soft"
                            size="sm"
                            onClick={() => simulateAcceptInvite(inv.id)}
                            title="Accept this invitation to test member access"
                          >
                            <UserCheck size={13} /> Simulate join
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => revokeInvite(inv.id)}
                          >
                            Revoke
                          </Button>
                        </>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(memberToRemove)}
        onClose={() => setMemberToRemove(null)}
        onConfirm={() => {
          if (memberToRemove) removeMember(memberToRemove.uid);
        }}
        title={`Remove ${memberToRemove?.displayName ?? 'member'}?`}
        description="They will lose access to this household workspace, active sessions will be invalidated, and their Google Drive folder permission will be revoked once live sync is enabled."
        confirmLabel="Remove access"
        tone="danger"
      />
    </>
  );
}
