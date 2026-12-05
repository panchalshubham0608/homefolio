import type { HTMLAttributes, ReactNode } from 'react';
import './Card.css';

interface CardProps extends HTMLAttributes<HTMLDivElement> {
  padded?: boolean | 'sm';
  interactive?: boolean;
}

export function Card({
  padded = false,
  interactive = false,
  className = '',
  children,
  ...rest
}: CardProps) {
  const classes = [
    'card',
    padded === true ? 'card-pad' : padded === 'sm' ? 'card-pad-sm' : '',
    interactive ? 'card-interactive' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={classes} {...rest}>
      {children}
    </div>
  );
}

export function CardHeader({
  title,
  subtitle,
  action,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="card-header">
      <div style={{ minWidth: 0 }}>
        <h2 className="card-title">{title}</h2>
        {subtitle ? <p className="card-subtitle">{subtitle}</p> : null}
      </div>
      {action ? (
        <div className="flex-row card-header-action" style={{ flexShrink: 0 }}>
          {action}
        </div>
      ) : null}
    </div>
  );
}

export function StatTile({
  label,
  value,
  sub,
  tone,
}: {
  label: string;
  value: string;
  sub?: string;
  tone?: 'positive' | 'danger' | 'warn';
}) {
  return (
    <div className="stat-tile">
      <span className="stat-tile-label">{label}</span>
      <span
        className={`stat-tile-value ${tone ? `text-${tone}` : ''}`.trim()}
      >
        {value}
      </span>
      {sub ? <span className="stat-tile-sub">{sub}</span> : null}
    </div>
  );
}
