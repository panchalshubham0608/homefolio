import { useState, type MouseEvent } from 'react';
import { Eye, EyeOff } from 'lucide-react';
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
    setRevealed((prev) => !prev);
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
    </span>
  );
}
