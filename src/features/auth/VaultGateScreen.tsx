import { useState, type FormEvent } from 'react';
import {
  Check,
  Copy,
  Download,
  Eye,
  EyeOff,
  Fingerprint,
  KeyRound,
  Lock,
  ShieldCheck,
  Unlock,
} from 'lucide-react';
import { useHousehold } from '../../context/HouseholdContext';
import { validateVaultPassphrase } from '../../services/vaultCrypto';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { TextField } from '../../components/ui/Field';
import { NewPassphraseFields } from '../../components/vault/NewPassphraseFields';
import './VaultGateScreen.css';

export function VaultGateScreen() {
  const {
    workspace,
    userHouseholds,
    canManageHousehold,
    vaultStatus,
    vaultBusy,
    vaultError,
    clearVaultError,
    pendingRecoveryKey,
    passkeySupported,
    householdPasskeys,
    passkeyEnrollment,
    setupHouseholdVault,
    acknowledgeRecoveryKey,
    unlockVault,
    unlockWithPasskey,
    runPasskeyEnrollmentStep,
    cancelPasskeyEnrollment,
    unlockWithRecoveryKey,
    switchHousehold,
    signOut,
  } = useHousehold();

  // Setup state
  const [newPassphrase, setNewPassphrase] = useState('');
  const [confirmPassphrase, setConfirmPassphrase] = useState('');
  const [showPassphrase, setShowPassphrase] = useState(false);
  const [savedChecked, setSavedChecked] = useState(false);
  const [copiedRecovery, setCopiedRecovery] = useState(false);

  // Unlock state
  const [unlockPassphrase, setUnlockPassphrase] = useState('');
  const [enrollPasskeyOnUnlock, setEnrollPasskeyOnUnlock] = useState(false);
  const [useRecoveryMode, setUseRecoveryMode] = useState(false);
  const [recoveryInput, setRecoveryInput] = useState('');
  const [resetPassphraseOnRecover, setResetPassphraseOnRecover] = useState(false);
  const [recoveredNewPassphrase, setRecoveredNewPassphrase] = useState('');
  const [localError, setLocalError] = useState('');

  const activeError = localError || vaultError;
  const householdId = workspace.household.id;
  const householdName = workspace.household.name || 'Your Household';
  const passwordManagerUsername = `homefolio-vault:${householdId}`;

  const handleCopyRecovery = async () => {
    if (!pendingRecoveryKey || !navigator.clipboard?.writeText) return;
    try {
      await navigator.clipboard.writeText(pendingRecoveryKey);
      setCopiedRecovery(true);
      window.setTimeout(() => setCopiedRecovery(false), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  const handleDownloadRecoveryKit = () => {
    if (!pendingRecoveryKey) return;
    const text = [
      'HOMEFOLIO — HOUSEHOLD VAULT RECOVERY KEY',
      '========================================',
      `Household: ${householdName}`,
      `Generated: ${new Date().toISOString().slice(0, 10)}`,
      '',
      `Recovery Key: ${pendingRecoveryKey}`,
      '',
      'IMPORTANT:',
      '- Keep this recovery key in a family password manager or printed in your physical emergency folder.',
      '- Homefolio uses zero-knowledge AES-256-GCM encryption. If both your Vault Passphrase',
      '  and this Recovery Key are lost, encrypted records cannot be recovered.',
      '',
    ].join('\n');

    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `homefolio-recovery-key-${new Date().toISOString().slice(0, 10)}.txt`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleSetupSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLocalError('');
    clearVaultError();

    const err = validateVaultPassphrase(newPassphrase);
    if (err) {
      setLocalError(err);
      return;
    }
    if (newPassphrase !== confirmPassphrase) {
      setLocalError('Passphrases do not match.');
      return;
    }

    const ok = await setupHouseholdVault(newPassphrase);
    if (ok) {
      setNewPassphrase('');
      setConfirmPassphrase('');
    }
  };

  const handleUnlockSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLocalError('');
    clearVaultError();

    if (useRecoveryMode) {
      if (!recoveryInput.trim()) {
        setLocalError('Enter your Household Recovery Key.');
        return;
      }
      if (resetPassphraseOnRecover && canManageHousehold) {
        const err = validateVaultPassphrase(recoveredNewPassphrase);
        if (err) {
          setLocalError(err);
          return;
        }
      }
      const ok = await unlockWithRecoveryKey(
        recoveryInput,
        resetPassphraseOnRecover && canManageHousehold
          ? recoveredNewPassphrase
          : undefined
      );
      if (ok) {
        setRecoveryInput('');
        setRecoveredNewPassphrase('');
      }
      return;
    }

    if (!unlockPassphrase) {
      setLocalError('Enter your Household Vault Passphrase.');
      return;
    }
    const ok = await unlockVault(unlockPassphrase, {
      enrollPasskey: enrollPasskeyOnUnlock,
    });
    if (ok) {
      setUnlockPassphrase('');
      setEnrollPasskeyOnUnlock(false);
    }
  };

  const handlePasskeyUnlock = async () => {
    setLocalError('');
    clearVaultError();
    await unlockWithPasskey();
  };

  const hasPasskeyAvailable = passkeySupported && householdPasskeys.length > 0;

  return (
    <div className="vault-gate-page">
      <header className="vault-gate-top">
        <div className="vault-gate-brand">
          <img src={`${import.meta.env.BASE_URL}icons/icon.svg`} alt="" />
          <span>Homefolio</span>
        </div>

        <div className="vault-gate-top-actions">
          {userHouseholds.length > 1 ? (
            <select
              className="vault-household-select"
              aria-label="Switch household"
              value={householdId}
              disabled={vaultBusy}
              onChange={(e) => void switchHousehold(e.target.value)}
            >
              {userHouseholds.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.name}
                </option>
              ))}
            </select>
          ) : null}
          <Button variant="ghost" size="sm" onClick={signOut} disabled={vaultBusy}>
            Sign out
          </Button>
        </div>
      </header>

      <main className="vault-gate-main">
        <div className="vault-gate-card">
          {/* STATE 1: Loading household metadata */}
          {vaultStatus === 'loading' ? (
            <div className="vault-gate-body vault-gate-center" role="status">
              <span className="vault-icon-medallion">
                <ShieldCheck size={24} />
              </span>
              <h1 className="vault-gate-title">Checking household vault…</h1>
              <p className="vault-gate-desc">
                Preparing zero-knowledge encryption for {householdName}.
              </p>
            </div>
          ) : null}

          {/* STATE 2A: Show one-time Recovery Key right after enabling vault */}
          {vaultStatus === 'needs_setup' && pendingRecoveryKey ? (
            <div className="vault-gate-body">
              <div className="vault-gate-head">
                <span className="vault-icon-medallion is-active">
                  <ShieldCheck size={24} />
                </span>
                <Badge tone="active">AES-256-GCM Enabled</Badge>
              </div>

              <div>
                <h1 className="vault-gate-title">Save your Recovery Key</h1>
                <p className="vault-gate-desc">
                  Your household vault is now end-to-end encrypted. Save this one-time
                  Recovery Key in your family password manager or physical emergency folder
                  before continuing.
                </p>
              </div>

              <div className="vault-recovery-box">
                <div className="vault-recovery-label">Household Recovery Key</div>
                <code className="vault-recovery-code">{pendingRecoveryKey}</code>
                <div className="vault-recovery-actions">
                  <Button variant="secondary" size="sm" onClick={() => void handleCopyRecovery()}>
                    {copiedRecovery ? <Check size={14} /> : <Copy size={14} />}
                    {copiedRecovery ? 'Copied' : 'Copy key'}
                  </Button>
                  <Button variant="secondary" size="sm" onClick={handleDownloadRecoveryKit}>
                    <Download size={14} /> Download .txt
                  </Button>
                </div>
              </div>

              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={savedChecked}
                  onChange={(e) => setSavedChecked(e.target.checked)}
                />
                <span>
                  I have saved this Recovery Key. I understand Homefolio cannot recover my
                  encrypted records if both the passphrase and Recovery Key are lost.
                </span>
              </label>

              <Button
                variant="primary"
                size="lg"
                fullWidth
                disabled={!savedChecked}
                onClick={acknowledgeRecoveryKey}
              >
                Enter Encrypted Workspace
              </Button>
            </div>
          ) : null}

          {/* STATE 2B: Owner sets up Household Vault Passphrase */}
          {vaultStatus === 'needs_setup' && !pendingRecoveryKey && canManageHousehold ? (
            <form
              className="vault-gate-body"
              onSubmit={(e) => void handleSetupSubmit(e)}
              noValidate
            >
              <div className="vault-gate-head">
                <span className="vault-icon-medallion">
                  <Lock size={23} />
                </span>
                <Badge tone="active">Zero-Knowledge E2EE</Badge>
              </div>

              <div>
                <h1 className="vault-gate-title">Protect {householdName}</h1>
                <p className="vault-gate-desc">
                  Create a Household Vault Passphrase. Every loan, account number, policy,
                  investment, and note is encrypted with <strong>AES-256-GCM</strong> on
                  your device before syncing to Firestore.
                </p>
              </div>

              {/* Hidden username hint so browser/OS password managers save & autofill cleanly */}
              <input
                type="text"
                name="username"
                autoComplete="username"
                value={passwordManagerUsername}
                readOnly
                className="sr-only"
                tabIndex={-1}
                aria-hidden="true"
              />

              <NewPassphraseFields
                idPrefix="vault-setup"
                label="Household vault passphrase"
                confirmLabel="Confirm vault passphrase"
                value={newPassphrase}
                onChange={setNewPassphrase}
                confirmValue={confirmPassphrase}
                onConfirmChange={setConfirmPassphrase}
                disabled={vaultBusy}
                autoFocus
                error={activeError || undefined}
                help="Save this passphrase in iCloud Keychain or Google Password Manager for 1-tap Face ID / Fingerprint unlock across all devices."
              />

              <Button
                type="submit"
                variant="primary"
                size="lg"
                fullWidth
                disabled={vaultBusy}
              >
                {vaultBusy ? 'Encrypting vault…' : 'Enable End-to-End Encryption'}
              </Button>
            </form>
          ) : null}

          {/* STATE 2C: Non-owner waiting for owner to initialize E2EE */}
          {vaultStatus === 'needs_setup' && !pendingRecoveryKey && !canManageHousehold ? (
            <div className="vault-gate-body vault-gate-center">
              <span className="vault-icon-medallion">
                <Lock size={23} />
              </span>
              <h1 className="vault-gate-title">Waiting for vault setup</h1>
              <p className="vault-gate-desc">
                The owner of <strong>{householdName}</strong> hasn&apos;t initialized
                End-to-End Vault Encryption yet. Ask them to sign in and set the Household
                Vault Passphrase, then share it with you.
              </p>
            </div>
          ) : null}

          {/* STATE 3A: Fresh-gesture Passkey Enrollment right after passphrase unlock */}
          {vaultStatus === 'locked' && passkeyEnrollment?.source === 'gate' ? (
            <div className="vault-gate-body">
              <div className="vault-gate-head">
                <span className="vault-icon-medallion is-active">
                  <Fingerprint size={24} />
                </span>
                <Badge tone="active">
                  {passkeyEnrollment.stage === 'verify'
                    ? 'Step 2 of 2'
                    : 'Passkey Quick Unlock'}
                </Badge>
              </div>

              <div>
                <h1 className="vault-gate-title">
                  {passkeyEnrollment.stage === 'verify'
                    ? 'Verify your new passkey'
                    : 'Create your synced passkey'}
                </h1>
                <p className="vault-gate-desc">
                  {passkeyEnrollment.stage === 'verify'
                    ? 'Your passkey was created. Tap once more to verify with Face ID / Touch ID so Homefolio can wrap your household key.'
                    : 'Your vault is unlocked. Tap below to create a synced passkey using Face ID, Touch ID, or device lock for instant unlocks across your devices.'}
                </p>
              </div>

              {activeError ? (
                <div className="vault-gate-error" role="alert">
                  {activeError}
                </div>
              ) : null}

              <div className="vault-passkey-actions">
                <Button
                  type="button"
                  variant="primary"
                  size="lg"
                  fullWidth
                  disabled={vaultBusy}
                  onClick={() => {
                    setLocalError('');
                    clearVaultError();
                    void runPasskeyEnrollmentStep();
                  }}
                >
                  <Fingerprint size={18} />
                  {vaultBusy
                    ? passkeyEnrollment.stage === 'verify'
                      ? 'Verifying passkey…'
                      : 'Waiting for passkey…'
                    : passkeyEnrollment.stage === 'verify'
                      ? 'Verify Passkey'
                      : 'Create Passkey'}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  fullWidth
                  disabled={vaultBusy}
                  onClick={() => {
                    setLocalError('');
                    cancelPasskeyEnrollment();
                  }}
                >
                  Skip &amp; enter workspace
                </Button>
              </div>
            </div>
          ) : null}

          {/* STATE 3B: Vault Locked — Unlock on this device */}
          {vaultStatus === 'locked' && passkeyEnrollment?.source !== 'gate' ? (
            <form
              className="vault-gate-body"
              onSubmit={(e) => void handleUnlockSubmit(e)}
              noValidate
            >
              <div className="vault-gate-head">
                <span className="vault-icon-medallion">
                  {useRecoveryMode ? <KeyRound size={22} /> : <Lock size={22} />}
                </span>
                <Badge tone="active">End-to-End Encrypted</Badge>
              </div>

              <div>
                <h1 className="vault-gate-title">
                  {useRecoveryMode
                    ? `Recover ${householdName}`
                    : `Unlock ${householdName}`}
                </h1>
                <p className="vault-gate-desc">
                  {useRecoveryMode
                    ? 'Enter your Household Recovery Key to decrypt records on this device.'
                    : 'Enter your Household Vault Passphrase to decrypt records into memory on this device.'}
                </p>
              </div>

              {!useRecoveryMode ? (
                <>
                  {hasPasskeyAvailable ? (
                    <div className="vault-passkey-box">
                      <Button
                        type="button"
                        variant="primary"
                        size="lg"
                        fullWidth
                        disabled={vaultBusy}
                        onClick={() => void handlePasskeyUnlock()}
                      >
                        <Fingerprint size={18} />
                        {vaultBusy ? 'Verifying passkey…' : 'Unlock with Passkey'}
                      </Button>
                      <span className="vault-passkey-hint">
                        Face ID, Touch ID, or synced device passkey
                      </span>
                      <div className="vault-divider" aria-hidden="true">
                        <span>or enter passphrase</span>
                      </div>
                    </div>
                  ) : null}

                  <input
                    type="text"
                    name="username"
                    autoComplete="username"
                    value={passwordManagerUsername}
                    readOnly
                    className="sr-only"
                    tabIndex={-1}
                    aria-hidden="true"
                  />
                  <div className="field">
                    <label className="field-label" htmlFor="vault-unlock-pass">
                      Vault passphrase
                    </label>
                    <div className="vault-pass-wrap">
                      <input
                        id="vault-unlock-pass"
                        name="password"
                        type={showPassphrase ? 'text' : 'password'}
                        autoComplete="current-password"
                        className={`field-input vault-pass-input ${
                          activeError ? 'has-error' : ''
                        }`.trim()}
                        placeholder="Enter your Household Vault Passphrase"
                        value={unlockPassphrase}
                        onChange={(e) => setUnlockPassphrase(e.target.value)}
                        disabled={vaultBusy}
                        autoFocus={!hasPasskeyAvailable}
                        required
                      />
                      <button
                        type="button"
                        className="vault-eye-btn"
                        onClick={() => setShowPassphrase((prev) => !prev)}
                        aria-label={showPassphrase ? 'Hide passphrase' : 'Show passphrase'}
                      >
                        {showPassphrase ? <EyeOff size={16} /> : <Eye size={16} />}
                      </button>
                    </div>
                    {activeError ? (
                      <span className="field-error" role="alert">
                        {activeError}
                      </span>
                    ) : null}
                  </div>

                  {passkeySupported && !hasPasskeyAvailable ? (
                    <label className="checkbox-row">
                      <input
                        type="checkbox"
                        checked={enrollPasskeyOnUnlock}
                        onChange={(e) => setEnrollPasskeyOnUnlock(e.target.checked)}
                        disabled={vaultBusy}
                      />
                      <span>
                        Set up Passkey quick unlock (Face ID / Touch ID synced across
                        your devices)
                      </span>
                    </label>
                  ) : null}
                </>
              ) : (
                <>
                  <TextField
                    id="vault-recovery-input"
                    label="Household Recovery Key"
                    required
                    className="mono"
                    placeholder="HFVK-XXXX-XXXX-XXXX-XXXX-XXXX-XX"
                    autoComplete="off"
                    spellCheck={false}
                    value={recoveryInput}
                    onChange={(e) => setRecoveryInput(e.target.value.toUpperCase())}
                    disabled={vaultBusy}
                    error={
                      !resetPassphraseOnRecover ? activeError || undefined : undefined
                    }
                    autoFocus
                  />

                  {canManageHousehold ? (
                    <div className="stack-sm">
                      <label className="checkbox-row">
                        <input
                          type="checkbox"
                          checked={resetPassphraseOnRecover}
                          onChange={(e) => setResetPassphraseOnRecover(e.target.checked)}
                        />
                        <span>Also set a new Household Vault Passphrase</span>
                      </label>
                      {resetPassphraseOnRecover ? (
                        <>
                          <input
                            type="text"
                            name="username"
                            autoComplete="username"
                            value={passwordManagerUsername}
                            readOnly
                            className="sr-only"
                            tabIndex={-1}
                            aria-hidden="true"
                          />
                          <NewPassphraseFields
                            idPrefix="vault-recover-reset"
                            label="New vault passphrase"
                            value={recoveredNewPassphrase}
                            onChange={setRecoveredNewPassphrase}
                            disabled={vaultBusy}
                            error={activeError || undefined}
                          />
                        </>
                      ) : null}
                    </div>
                  ) : null}
                </>
              )}

              <Button
                type="submit"
                variant={!useRecoveryMode && hasPasskeyAvailable ? 'secondary' : 'primary'}
                size="lg"
                fullWidth
                disabled={vaultBusy}
              >
                <Unlock size={16} />
                {vaultBusy
                  ? 'Deriving key & decrypting…'
                  : useRecoveryMode
                    ? 'Unlock with Recovery Key'
                    : hasPasskeyAvailable
                      ? 'Unlock with Passphrase'
                      : 'Unlock Vault'}
              </Button>

              <p className="vault-gate-switch">
                <button
                  type="button"
                  disabled={vaultBusy}
                  onClick={() => {
                    setLocalError('');
                    clearVaultError();
                    setUseRecoveryMode((prev) => !prev);
                  }}
                >
                  {useRecoveryMode
                    ? 'Back to Vault Passphrase'
                    : 'Forgot passphrase? Unlock with Recovery Key'}
                </button>
              </p>
            </form>
          ) : null}
        </div>
      </main>
    </div>
  );
}
