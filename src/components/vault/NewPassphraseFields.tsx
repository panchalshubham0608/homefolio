import { useState } from 'react';
import {
  Check,
  Copy,
  Eye,
  EyeOff,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import {
  MIN_VAULT_PASSPHRASE_LENGTH,
  evaluatePassphraseStrength,
  generateStrongPassphrase,
} from '../../services/vaultCrypto';
import './NewPassphraseFields.css';

interface NewPassphraseFieldsProps {
  idPrefix: string;
  label?: string;
  confirmLabel?: string;
  value: string;
  onChange: (value: string) => void;
  confirmValue?: string;
  onConfirmChange?: (value: string) => void;
  disabled?: boolean;
  autoFocus?: boolean;
  error?: string;
  help?: string;
}

export function NewPassphraseFields({
  idPrefix,
  label = 'Household vault passphrase',
  confirmLabel = 'Confirm vault passphrase',
  value,
  onChange,
  confirmValue,
  onConfirmChange,
  disabled = false,
  autoFocus = false,
  error,
  help,
}: NewPassphraseFieldsProps) {
  const [showPassphrase, setShowPassphrase] = useState(false);
  const [generatedValue, setGeneratedValue] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const hasConfirmField =
    confirmValue !== undefined && onConfirmChange !== undefined;
  const isShowingGenerated = generatedValue !== null && value === generatedValue;
  const strength = evaluatePassphraseStrength(value);

  const handleGenerate = () => {
    const next = generateStrongPassphrase();
    setGeneratedValue(next);
    setShowPassphrase(true);
    setCopied(false);
    onChange(next);
    if (onConfirmChange) {
      onConfirmChange(next);
    }
  };

  const handlePrimaryChange = (nextValue: string) => {
    if (generatedValue !== null && nextValue !== generatedValue) {
      setGeneratedValue(null);
      setCopied(false);
    }
    onChange(nextValue);
  };

  const handleCopy = async () => {
    if (!value || !navigator.clipboard?.writeText) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  const primaryId = `${idPrefix}-pass`;
  const confirmId = `${idPrefix}-confirm-pass`;
  const showErrorOnPrimary = Boolean(error) && !hasConfirmField;
  const showErrorOnConfirm = Boolean(error) && hasConfirmField;

  return (
    <div className="new-pass-group">
      <div className="field">
        <div className="field-label new-pass-label-row">
          <label htmlFor={primaryId}>
            {label}
            <span className="field-required" aria-hidden="true">
              *
            </span>
          </label>
          <button
            type="button"
            className="new-pass-gen-trigger"
            onClick={handleGenerate}
            disabled={disabled}
            aria-label={
              isShowingGenerated
                ? 'Suggest another strong passphrase'
                : 'Suggest a strong passphrase'
            }
          >
            {isShowingGenerated ? <RefreshCw size={12} /> : <Sparkles size={12} />}
            {isShowingGenerated ? 'Another' : 'Auto Suggest'}
          </button>
        </div>

        <div className="new-pass-input-wrap">
          <input
            id={primaryId}
            name="new-password"
            type={showPassphrase ? 'text' : 'password'}
            autoComplete="new-password"
            spellCheck={false}
            className={`field-input new-pass-input ${
              showPassphrase && isShowingGenerated ? 'mono' : ''
            } ${showErrorOnPrimary ? 'has-error' : ''}`.trim()}
            placeholder={`At least ${MIN_VAULT_PASSPHRASE_LENGTH} characters (or tap Auto Suggest)`}
            value={value}
            onChange={(e) => handlePrimaryChange(e.target.value)}
            disabled={disabled}
            autoFocus={autoFocus}
            required
          />
          <button
            type="button"
            className="new-pass-eye-btn"
            onClick={() => setShowPassphrase((prev) => !prev)}
            aria-label={showPassphrase ? 'Hide passphrase' : 'Show passphrase'}
            disabled={disabled}
          >
            {showPassphrase ? <EyeOff size={16} /> : <Eye size={16} />}
          </button>
        </div>

        {strength.score > 0 ? (
          <div className="new-pass-strength" aria-live="polite">
            <div className="new-pass-bars" aria-hidden="true">
              {[1, 2, 3, 4].map((step) => (
                <span
                  key={step}
                  className={`new-pass-bar ${
                    step <= strength.score ? `is-${strength.level}` : ''
                  }`.trim()}
                />
              ))}
            </div>
            <span className={`new-pass-strength-label is-${strength.level}`}>
              {strength.label}
            </span>
          </div>
        ) : null}

        {isShowingGenerated ? (
          <div className="new-pass-gen-tray">
            <div className="new-pass-gen-row">
              <span className="new-pass-gen-kicker">
                {hasConfirmField
                  ? 'Strong passphrase · auto-filled below'
                  : 'Strong passphrase ready'}
              </span>
              <div className="new-pass-tray-actions">
                <button
                  type="button"
                  className="new-pass-mini-btn"
                  disabled={disabled}
                  onClick={() => void handleCopy()}
                >
                  {copied ? <Check size={13} /> : <Copy size={13} />}
                  {copied ? 'Copied' : 'Copy'}
                </button>
                <button
                  type="button"
                  className="new-pass-mini-btn"
                  disabled={disabled}
                  onClick={handleGenerate}
                  aria-label="Generate another passphrase"
                >
                  <RefreshCw size={13} />
                  New
                </button>
              </div>
            </div>
            <p className="new-pass-gen-note">
              Generated locally on your device. Copy or save this in your password
              manager before continuing.
            </p>
          </div>
        ) : null}

        {showErrorOnPrimary ? (
          <span className="field-error" role="alert">
            {error}
          </span>
        ) : !hasConfirmField && help ? (
          <span className="field-help">{help}</span>
        ) : null}
      </div>

      {hasConfirmField ? (
        <div className="field">
          <label className="field-label" htmlFor={confirmId}>
            <span>
              {confirmLabel}
              <span className="field-required" aria-hidden="true">
                *
              </span>
            </span>
          </label>
          <input
            id={confirmId}
            name="confirm-password"
            type={showPassphrase ? 'text' : 'password'}
            autoComplete="new-password"
            spellCheck={false}
            className={`field-input ${
              showPassphrase && isShowingGenerated ? 'mono' : ''
            } ${showErrorOnConfirm ? 'has-error' : ''}`.trim()}
            placeholder="Re-enter your passphrase"
            value={confirmValue}
            onChange={(e) => onConfirmChange(e.target.value)}
            disabled={disabled}
            required
          />
          {showErrorOnConfirm ? (
            <span className="field-error" role="alert">
              {error}
            </span>
          ) : help ? (
            <span className="field-help">{help}</span>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
