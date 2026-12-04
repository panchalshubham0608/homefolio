import type {
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from 'react';
import { ShieldAlert } from 'lucide-react';
import './Field.css';

interface BaseFieldProps {
  id: string;
  label: string;
  required?: boolean;
  help?: string;
  error?: string;
  warning?: string;
  labelRight?: ReactNode;
}

export function FieldWrapper({
  id,
  label,
  required,
  help,
  error,
  warning,
  labelRight,
  children,
}: BaseFieldProps & { children: ReactNode }) {
  return (
    <div className="field">
      <div className="field-label">
        <label htmlFor={id}>
          {label}
          {required ? (
            <span className="field-required" aria-hidden="true">
              *
            </span>
          ) : null}
        </label>
        {labelRight}
      </div>
      {children}
      {error ? (
        <span className="field-error" role="alert">
          {error}
        </span>
      ) : warning ? (
        <span className="field-warn">
          <ShieldAlert size={13} aria-hidden="true" />
          {warning}
        </span>
      ) : help ? (
        <span className="field-help">{help}</span>
      ) : null}
    </div>
  );
}

export function TextField({
  id,
  label,
  required,
  help,
  error,
  warning,
  labelRight,
  className = '',
  ...rest
}: BaseFieldProps & Omit<InputHTMLAttributes<HTMLInputElement>, 'id'>) {
  return (
    <FieldWrapper
      id={id}
      label={label}
      required={required}
      help={help}
      error={error}
      warning={warning}
      labelRight={labelRight}
    >
      <input
        id={id}
        className={`field-input ${error ? 'has-error' : ''} ${className}`.trim()}
        aria-invalid={Boolean(error)}
        {...rest}
      />
    </FieldWrapper>
  );
}

export function SelectField({
  id,
  label,
  required,
  help,
  error,
  labelRight,
  children,
  className = '',
  ...rest
}: BaseFieldProps &
  Omit<SelectHTMLAttributes<HTMLSelectElement>, 'id'> & { children: ReactNode }) {
  return (
    <FieldWrapper
      id={id}
      label={label}
      required={required}
      help={help}
      error={error}
      labelRight={labelRight}
    >
      <select
        id={id}
        className={`field-select ${error ? 'has-error' : ''} ${className}`.trim()}
        aria-invalid={Boolean(error)}
        {...rest}
      >
        {children}
      </select>
    </FieldWrapper>
  );
}

export function TextAreaField({
  id,
  label,
  required,
  help,
  error,
  warning,
  labelRight,
  className = '',
  ...rest
}: BaseFieldProps & Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'id'>) {
  return (
    <FieldWrapper
      id={id}
      label={label}
      required={required}
      help={help}
      error={error}
      warning={warning}
      labelRight={labelRight}
    >
      <textarea
        id={id}
        className={`field-textarea ${error ? 'has-error' : ''} ${className}`.trim()}
        aria-invalid={Boolean(error)}
        {...rest}
      />
    </FieldWrapper>
  );
}
