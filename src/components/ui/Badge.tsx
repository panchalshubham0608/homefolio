import type { ReactNode } from 'react';
import type { OwnerLabel } from '../../types/finance';
import './Badge.css';

export type BadgeTone =
  | 'active'
  | 'warn'
  | 'danger'
  | 'stale'
  | 'goal'
  | 'employer'
  | 'neutral';

interface BadgeProps {
  tone?: BadgeTone;
  children: ReactNode;
  className?: string;
}

export function Badge({ tone = 'neutral', children, className = '' }: BadgeProps) {
  return <span className={`badge badge-${tone} ${className}`.trim()}>{children}</span>;
}

export function OwnerChip({ owner }: { owner?: OwnerLabel }) {
  if (!owner) return null;
  return (
    <span className="owner-chip" title={owner.relationship}>
      <span className="owner-dot" style={{ backgroundColor: owner.color }} aria-hidden="true" />
      {owner.name}
    </span>
  );
}
