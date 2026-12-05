import { useState, type FormEvent } from 'react';
import { Check, Copy, Lock, UserPlus } from 'lucide-react';
import { useHousehold } from '../../context/HouseholdContext';
import { MEMBER_ROLE_DESCRIPTIONS } from '../../data/labels';
import type { MemberRole } from '../../types/finance';
import { isValidEmail } from '../../utils/validation';
import { Button } from '../ui/Button';
import { SelectField, TextField } from '../ui/Field';
import { Modal } from '../ui/Modal';
import { NoticeBanner } from '../ui/NoticeBanner';
import './ShareHouseholdModal.css';

interface ShareHouseholdModalProps {
  open: boolean;
  onClose: () => void;
}

export function ShareHouseholdModal({ open, onClose }: ShareHouseholdModalProps) {
  const { workspace, canManageHousehold, inviteFamilyMember } = useHousehold();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [relationship, setRelationship] = useState('Spouse');
  const [role, setRole] = useState<Exclude<MemberRole, 'owner'>>('member');
  const [grantDriveAccess, setGrantDriveAccess] = useState(true);
  const [formError, setFormError] = useState('');
  const [createdInvite, setCreatedInvite] = useState<{
    id: string;
    inviteeName: string;
    inviteCode: string;
  } | null>(null);
  const [copied, setCopied] = useState(false);

  const pendingInvites = workspace.invites.filter((i) => i.status === 'pending');

  const buildInviteMessage = (inviteCode: string) =>
    `You're invited to join "${workspace.household.name}" on Homefolio. Sign in with Google using your invited email and enter code: ${inviteCode}`;

  const handleCopy = async (inviteCode: string) => {
    try {
      await navigator.clipboard.writeText(buildInviteMessage(inviteCode));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const handleInvite = (e: FormEvent) => {
    e.preventDefault();
    setFormError('');
    setCreatedInvite(null);
    setCopied(false);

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
    setCreatedInvite({
      id: created.id,
      inviteeName: created.inviteeName,
      inviteCode: created.inviteCode,
    });
    setName('');
    setEmail('');
  };

  const handleClose = () => {
    setFormError('');
    setCreatedInvite(null);
    setCopied(false);
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title="Invite a family member"
      subtitle={`Share ${workspace.household.name} privately via invite code`}
      size="md"
    >
      <div className="stack-md">
        <NoticeBanner tone="info" icon={<Lock size={16} />}>
          <strong>Private by invite only.</strong> There are no public links. Family
          members can only join after signing in with Google using the email address you
          invite.
        </NoticeBanner>

        {canManageHousehold ? (
          <form className="share-invite-form" onSubmit={handleInvite} noValidate>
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
                <option value="member">Member — View &amp; edit</option>
                <option value="viewer">Viewer — Read-only &amp; Emergency Guide</option>
              </SelectField>
            </div>

            <p className="field-help" style={{ marginTop: -6 }}>
              {MEMBER_ROLE_DESCRIPTIONS[role]}
            </p>

            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={grantDriveAccess}
                onChange={(e) => setGrantDriveAccess(e.target.checked)}
              />
              <span>
                Also allow access to shared documents (
                <strong>{workspace.household.drive.rootFolderName}</strong>) with matching{' '}
                {role === 'member' ? 'edit' : 'view-only'} permission
              </span>
            </label>

            {formError ? (
              <span className="field-error" role="alert">
                {formError}
              </span>
            ) : null}

            {createdInvite ? (
              <div className="invite-created-box" role="status">
                <div className="flex-row" style={{ fontWeight: 600 }}>
                  <Check size={15} style={{ flexShrink: 0 }} />
                  <span>
                    Invite ready for {createdInvite.inviteeName}. Share this with them so
                    they can join after signing in with Google.
                  </span>
                </div>
                <div className="invite-created-row">
                  <span className="invite-created-code">{createdInvite.inviteCode}</span>
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => void handleCopy(createdInvite.inviteCode)}
                  >
                    {copied ? (
                      <>
                        <Check size={13} /> Copied
                      </>
                    ) : (
                      <>
                        <Copy size={13} /> Copy
                      </>
                    )}
                  </Button>
                </div>
              </div>
            ) : null}

            <div className="share-invite-actions">
              <Button type="submit" variant="primary" fullWidth>
                <UserPlus size={15} /> Create invite
              </Button>
              <p className="share-invite-expiry text-muted">
                Invites expire automatically after 7 days.
              </p>
            </div>
          </form>
        ) : (
          <NoticeBanner tone="subtle">
            Only a <strong>Household Owner</strong> can invite or remove family members.
            Ask the household owner to make changes.
          </NoticeBanner>
        )}
      </div>
    </Modal>
  );
}
