import { useState, type FormEvent } from 'react';
import { ArrowLeft, ArrowRight, CheckCircle2, Home, KeyRound } from 'lucide-react';
import { useHousehold } from '../../context/HouseholdContext';
import { getInitials } from '../../utils/format';
import { Button } from '../../components/ui/Button';
import { TextField } from '../../components/ui/Field';
import './OnboardingWizard.css';

type SetupMode = 'confirm_name' | 'join_invite';

export function OnboardingWizard() {
  const {
    authUser,
    authBusy,
    authError,
    clearAuthError,
    finishFirstTimeProfile,
    acceptInviteCode,
    signOut,
  } = useHousehold();

  const [mode, setMode] = useState<SetupMode>('confirm_name');
  const [displayName, setDisplayName] = useState(authUser?.displayName ?? '');
  const [inviteCode, setInviteCode] = useState('');
  const [localError, setLocalError] = useState('');

  if (!authUser) {
    return null;
  }

  const trimmedName = displayName.trim();
  const firstName = trimmedName.split(/\s+/)[0] || 'My';
  const autoHouseholdName = `${firstName}’s Household`;
  const activeError = localError || authError;

  const handleConfirmProfile = async (e: FormEvent) => {
    e.preventDefault();
    setLocalError('');
    clearAuthError();

    if (trimmedName.length < 2) {
      setLocalError('Please enter at least 2 characters.');
      return;
    }
    if (trimmedName.length > 80) {
      setLocalError('Please keep your name under 80 characters.');
      return;
    }

    const ok = await finishFirstTimeProfile(trimmedName);
    if (ok) {
      window.location.hash = '#/overview';
    }
  };

  const handleJoinInvite = async (e: FormEvent) => {
    e.preventDefault();
    setLocalError('');
    clearAuthError();

    if (!inviteCode.trim()) {
      setLocalError('Please enter the invite code shared with you.');
      return;
    }

    const ok = await acceptInviteCode(inviteCode, trimmedName || authUser.displayName);
    if (ok) {
      window.location.hash = '#/overview';
    }
  };

  return (
    <div className="onboarding-page">
      <header className="onboarding-top">
        <div className="onboarding-brand">
          <img src={`${import.meta.env.BASE_URL}icons/icon.svg`} alt="" />
          <span>Homefolio</span>
        </div>
        <Button variant="ghost" size="sm" onClick={signOut} disabled={authBusy}>
          Sign out
        </Button>
      </header>

      <main className="onboarding-main">
        <div className="onboarding-card">
          {mode === 'confirm_name' ? (
            <form
              className="onboarding-body"
              onSubmit={(e) => void handleConfirmProfile(e)}
              noValidate
            >
              <div className="signed-in-account">
                <span className="avatar-circle lg" aria-hidden="true">
                  {getInitials(trimmedName || authUser.displayName || authUser.email)}
                </span>
                <div className="signed-in-account-info">
                  <span className="signed-in-badge">
                    <CheckCircle2 size={12} /> Connected with Google
                  </span>
                  <div className="signed-in-email">{authUser.email}</div>
                </div>
              </div>

              <div>
                <h1 className="onboarding-step-title">What should we call you?</h1>
                <p className="onboarding-step-desc">
                  This is the name your family will see across shared records and
                  reminders. You can update it anytime.
                </p>
              </div>

              <TextField
                id="confirm-display-name"
                label="Your name"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                error={activeError || undefined}
                placeholder="Enter your name"
                disabled={authBusy}
                autoFocus
              />

              <div className="household-ready-chip">
                <span className="household-ready-icon" aria-hidden="true">
                  <Home size={16} />
                </span>
                <div style={{ minWidth: 0 }}>
                  <span className="household-ready-title truncate">
                    {autoHouseholdName}
                  </span>
                  <span className="household-ready-sub">
                    Your private space · Rename or invite family anytime
                  </span>
                </div>
              </div>

              <Button
                type="submit"
                variant="primary"
                size="lg"
                fullWidth
                disabled={authBusy}
              >
                {authBusy ? (
                  <>
                    <span className="auth-spinner" aria-hidden="true" />
                    Setting up your space…
                  </>
                ) : (
                  <>
                    Finish setup
                    <ArrowRight size={16} />
                  </>
                )}
              </Button>

              <p className="onboarding-alt-link">
                Joining an existing household?{' '}
                <button
                  type="button"
                  disabled={authBusy}
                  onClick={() => {
                    setLocalError('');
                    clearAuthError();
                    setMode('join_invite');
                  }}
                >
                  <KeyRound size={12} style={{ verticalAlign: '-1px', marginRight: 3 }} />
                  Enter invite code
                </button>
              </p>
            </form>
          ) : (
            <form
              className="onboarding-body"
              onSubmit={(e) => void handleJoinInvite(e)}
              noValidate
            >
              <div>
                <h1 className="onboarding-step-title">Join your family’s household</h1>
                <p className="onboarding-step-desc">
                  Enter the invite code shared with <strong>{authUser.email}</strong> to
                  get access.
                </p>
              </div>

              <TextField
                id="auth-invite-code"
                label="Invite code"
                required
                className="invite-code-input"
                placeholder="HF-XXXX-XXXX"
                value={inviteCode}
                onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                error={activeError || undefined}
                disabled={authBusy}
                autoFocus
              />

              <div className="onboarding-actions-row">
                <Button
                  variant="secondary"
                  disabled={authBusy}
                  onClick={() => {
                    setLocalError('');
                    clearAuthError();
                    setMode('confirm_name');
                  }}
                >
                  <ArrowLeft size={15} /> Back
                </Button>
                <Button type="submit" variant="primary" disabled={authBusy}>
                  {authBusy ? 'Joining…' : 'Join household'}
                  {!authBusy ? <ArrowRight size={15} /> : null}
                </Button>
              </div>
            </form>
          )}
        </div>
      </main>
    </div>
  );
}
