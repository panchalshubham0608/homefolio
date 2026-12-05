import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { Check, Copy, Eye, EyeOff } from 'lucide-react';
import { maskEmail, maskIdentifier, maskPhone } from '../../utils/mask';
import './MaskedField.css';

interface MaskedFieldProps {
  value: string;
  kind?: 'identifier' | 'email' | 'phone';
  label: string;
  allowReveal?: boolean;
}

export function MaskedField({
  value,
  kind = 'identifier',
  label,
  allowReveal = true,
}: MaskedFieldProps) {
  const [revealed, setRevealed] = useState(false);
  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  if (!value.trim()) {
    return <span className="text-muted">Not recorded</span>;
  }

  const maskedText =
    kind === 'email'
      ? maskEmail(value)
      : kind === 'phone'
        ? maskPhone(value)
        : maskIdentifier(value);

  const toggle = (e: MouseEvent) => {
    e.stopPropagation();
    setRevealed((prev) => {
      const next = !prev;
      if (!next) setCopied(false);
      return next;
    });
  };

  const handleCopy = async (e: MouseEvent) => {
    e.stopPropagation();
    if (!navigator.clipboard?.writeText) return;
    try {
      await navigator.clipboard.writeText(value.trim());
      setCopied(true);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopied(false);
        copyTimerRef.current = null;
      }, 1600);
    } catch {
      // Clipboard access denied or unavailable in current browser context
    }
  };

  return (
    <span className="masked-field">
      <span className="masked-value">{revealed ? value : maskedText}</span>
      {allowReveal ? (
        <button
          type="button"
          className="masked-toggle"
          onClick={toggle}
          aria-label={revealed ? `Hide ${label}` : `Reveal ${label}`}
          title={revealed ? `Hide ${label}` : `Reveal ${label}`}
        >
          {revealed ? <EyeOff size={13} /> : <Eye size={13} />}
        </button>
      ) : null}
      {allowReveal && revealed ? (
        <button
          type="button"
          className={`masked-toggle ${copied ? 'is-copied' : ''}`.trim()}
          onClick={handleCopy}
          aria-label={copied ? `Copied ${label}` : `Copy ${label}`}
          title={copied ? 'Copied' : `Copy ${label}`}
        >
          {copied ? <Check size={13} /> : <Copy size={13} />}
        </button>
      ) : null}
    </span>
  );
}
