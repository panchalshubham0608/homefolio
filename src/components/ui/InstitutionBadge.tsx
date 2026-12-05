import type { ReactNode } from 'react';
import {
  resolveInstitutionBrand,
  type InstitutionBrandMeta,
} from './institutionPalette';
import './InstitutionBadge.css';

export type InstitutionSize = 'xs' | 'sm' | 'md' | 'lg';

function renderInstitutionGraphic(meta: InstitutionBrandMeta): ReactNode {
  switch (meta.id) {
    case 'sbi':
      return (
        <svg viewBox="0 0 32 32" className="inst-svg" aria-hidden="true">
          <rect width="32" height="32" rx="8" fill="#1c64b0" />
          <circle cx="16" cy="15.5" r="8.5" fill="#2ea8e6" />
          <circle cx="16" cy="15.5" r="3.1" fill="#ffffff" />
          <rect x="14.7" y="17.5" width="2.6" height="6.8" rx="1" fill="#ffffff" />
        </svg>
      );
    case 'hdfc':
      return (
        <svg viewBox="0 0 32 32" className="inst-svg" aria-hidden="true">
          <rect width="32" height="32" rx="8" fill="#004c8f" />
          <rect x="7" y="7" width="18" height="18" rx="2.5" fill="#ed232a" />
          <rect x="14.5" y="7" width="3" height="18" fill="#ffffff" />
          <rect x="7" y="14.5" width="18" height="3" fill="#ffffff" />
          <rect x="12" y="12" width="8" height="8" rx="1" fill="#004c8f" />
        </svg>
      );
    case 'icici':
      return (
        <svg viewBox="0 0 32 32" className="inst-svg" aria-hidden="true">
          <rect width="32" height="32" rx="8" fill="#9e1b32" />
          <path d="M0 18 C8 12, 24 12, 32 18 L32 32 L0 32 Z" fill="#f37021" />
          <circle cx="16" cy="9.8" r="2.6" fill="#ffffff" />
          <rect x="13.8" y="14.2" width="4.4" height="10.8" rx="2.2" fill="#ffffff" />
        </svg>
      );
    case 'axis':
      return (
        <svg viewBox="0 0 32 32" className="inst-svg" aria-hidden="true">
          <rect width="32" height="32" rx="8" fill="#97144d" />
          <path d="M16 7 L24.5 23.5 H19.5 L16 16.4 L12.5 23.5 H7.5 Z" fill="#ffffff" />
          <path d="M16 19.2 L18.4 23.5 H13.6 Z" fill="#f5b8d0" />
        </svg>
      );
    case 'kotak':
      return (
        <svg viewBox="0 0 32 32" className="inst-svg" aria-hidden="true">
          <rect width="32" height="32" rx="8" fill="#ed1c24" />
          <circle cx="11.8" cy="16" r="5" fill="none" stroke="#ffffff" strokeWidth="2.8" />
          <circle cx="20.2" cy="16" r="5" fill="none" stroke="#ffffff" strokeWidth="2.8" />
          <circle cx="16" cy="16" r="2.2" fill="#003366" />
        </svg>
      );
    case 'lic':
      return (
        <svg viewBox="0 0 32 32" className="inst-svg" aria-hidden="true">
          <rect width="32" height="32" rx="8" fill="#00529c" />
          <path d="M16 6.5 C19.2 10.5 19.5 14 16 17.5 C12.5 14 12.8 10.5 16 6.5 Z" fill="#f5b800" />
          <path d="M8.5 18.5 C11.5 22.8 20.5 22.8 23.5 18.5" fill="none" stroke="#ffffff" strokeWidth="2.6" strokeLinecap="round" />
          <path d="M11 23.2 H21" stroke="#f5b800" strokeWidth="2.2" strokeLinecap="round" />
        </svg>
      );
    case 'bob':
      return (
        <svg viewBox="0 0 32 32" className="inst-svg" aria-hidden="true">
          <rect width="32" height="32" rx="8" fill="#f26522" />
          <path d="M9.5 10.5 H18.5 C21 10.5 22.5 12 22.5 14 C22.5 15.8 21 17 18.5 17 H9.5" fill="none" stroke="#ffffff" strokeWidth="2.6" strokeLinecap="round" />
          <path d="M9.5 17 H19.5 C22 17 23.5 18.5 23.5 20.5 C23.5 22.5 22 23.8 19.5 23.8 H9.5" fill="none" stroke="#ffffff" strokeWidth="2.6" strokeLinecap="round" />
        </svg>
      );
    case 'pnb':
      return (
        <svg viewBox="0 0 32 32" className="inst-svg" aria-hidden="true">
          <rect width="32" height="32" rx="8" fill="#a20e37" />
          <path d="M16 7 L23 16 L16 25 L9 16 Z" fill="none" stroke="#f6b21a" strokeWidth="2.6" strokeLinejoin="round" />
          <circle cx="16" cy="16" r="3" fill="#ffffff" />
        </svg>
      );
    case 'bajaj':
      return (
        <svg viewBox="0 0 32 32" className="inst-svg" aria-hidden="true">
          <rect width="32" height="32" rx="8" fill="#0072bc" />
          <path d="M11 8.5 H18.5 L22 12.2 L19 15.6 L22.5 19.3 L18.5 23.5 H11 Z" fill="none" stroke="#ffffff" strokeWidth="2.5" strokeLinejoin="round" />
          <path d="M11 15.8 H18.8" stroke="#7dd3fc" strokeWidth="2.2" />
        </svg>
      );
    case 'idfc':
      return (
        <svg viewBox="0 0 32 32" className="inst-svg" aria-hidden="true">
          <rect width="32" height="32" rx="8" fill="#9c1d26" />
          <rect x="8.5" y="9" width="15" height="3" rx="1.5" fill="#ffffff" />
          <rect x="8.5" y="14.5" width="11.5" height="3" rx="1.5" fill="#ffffff" />
          <rect x="8.5" y="20" width="8" height="3" rx="1.5" fill="#fca5a5" />
        </svg>
      );
    case 'canara':
      return (
        <svg viewBox="0 0 32 32" className="inst-svg" aria-hidden="true">
          <rect width="32" height="32" rx="8" fill="#0095da" />
          <path d="M9 22 L16 9 L23 22 Z" fill="#f8c300" />
          <path d="M13 22 L16 15.5 L19 22 Z" fill="#0095da" />
        </svg>
      );
    case 'indusind':
      return (
        <svg viewBox="0 0 32 32" className="inst-svg" aria-hidden="true">
          <rect width="32" height="32" rx="8" fill="#8b1c31" />
          <path d="M9 21 C9 13 23 13 23 21" fill="none" stroke="#f5c249" strokeWidth="2.8" strokeLinecap="round" />
          <circle cx="16" cy="11.2" r="2.2" fill="#ffffff" />
        </svg>
      );
    case 'tata':
      return (
        <svg viewBox="0 0 32 32" className="inst-svg" aria-hidden="true">
          <rect width="32" height="32" rx="8" fill="#1b4f9c" />
          <path d="M8 11.5 C12 9.5 20 9.5 24 11.5" fill="none" stroke="#ffffff" strokeWidth="2.8" strokeLinecap="round" />
          <path d="M16 10.5 V23.5" stroke="#ffffff" strokeWidth="2.8" strokeLinecap="round" />
        </svg>
      );
    case 'yes':
      return (
        <svg viewBox="0 0 32 32" className="inst-svg" aria-hidden="true">
          <rect width="32" height="32" rx="8" fill="#00509e" />
          <path d="M9.5 16.5 L14 21 L23 11" fill="none" stroke="#ffffff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="23" cy="11" r="2" fill="#ed1c24" />
        </svg>
      );
    case 'union':
      return (
        <svg viewBox="0 0 32 32" className="inst-svg" aria-hidden="true">
          <rect width="32" height="32" rx="8" fill="#005ba9" />
          <path d="M10.5 9.5 V17.5 C10.5 20.8 13 23 16 23 C19 23 21.5 20.8 21.5 17.5 V9.5" fill="none" stroke="#ffffff" strokeWidth="2.8" strokeLinecap="round" />
          <rect x="13.5" y="9" width="5" height="3.2" rx="1.2" fill="#ed1c24" />
        </svg>
      );
    case 'federal':
      return (
        <svg viewBox="0 0 32 32" className="inst-svg" aria-hidden="true">
          <rect width="32" height="32" rx="8" fill="#004a8f" />
          <path d="M10 23 V10 H22" fill="none" stroke="#ffffff" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M10 16.5 H19" stroke="#f7a600" strokeWidth="2.8" strokeLinecap="round" />
        </svg>
      );
    case 'hsbc':
      return (
        <svg viewBox="0 0 32 32" className="inst-svg" aria-hidden="true">
          <rect width="32" height="32" rx="8" fill="#ffffff" />
          <rect x="0.5" y="0.5" width="31" height="31" rx="7.5" fill="none" stroke="#e5e7eb" />
          <polygon points="7,16 13,10 13,22" fill="#db0011" />
          <polygon points="25,16 19,10 19,22" fill="#db0011" />
          <polygon points="13,10 19,10 16,13.5" fill="#db0011" />
          <polygon points="13,22 19,22 16,18.5" fill="#db0011" />
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 32 32" className="inst-svg" aria-hidden="true">
          <rect width="32" height="32" rx="8" fill={meta.brandColor} />
          <text
            x="16"
            y="20.2"
            textAnchor="middle"
            fill="#ffffff"
            fontSize="11.5"
            fontWeight="700"
            fontFamily="Inter, -apple-system, BlinkMacSystemFont, sans-serif"
            letterSpacing="-0.02em"
          >
            {meta.initials}
          </text>
        </svg>
      );
  }
}

export function InstitutionMark({
  name,
  size = 'sm',
  className = '',
}: {
  name: string;
  size?: InstitutionSize;
  className?: string;
}) {
  const meta = resolveInstitutionBrand(name);
  return (
    <span
      className={`inst-mark inst-mark-${size} ${className}`.trim()}
      title={name || undefined}
      aria-hidden="true"
    >
      {renderInstitutionGraphic(meta)}
    </span>
  );
}

export function InstitutionPill({
  name,
  label,
  size = 'xs',
  className = '',
}: {
  name: string;
  label?: string;
  size?: InstitutionSize;
  className?: string;
}) {
  const meta = resolveInstitutionBrand(name);
  return (
    <span
      className={`inst-pill ${className}`.trim()}
      style={{
        backgroundColor: meta.softBg,
        borderColor: meta.borderColor,
        color: meta.brandColor,
      }}
    >
      <InstitutionMark name={name} size={size} />
      <span className="inst-pill-label truncate">
        {label ?? (name.trim() || 'Lender')}
      </span>
    </span>
  );
}
