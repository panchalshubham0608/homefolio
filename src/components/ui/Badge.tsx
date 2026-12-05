import type { ReactNode } from 'react';
import type { HouseholdMember, OwnerLabel } from '../../types/finance';
import { getInitials } from '../../utils/format';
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

const MEMBER_CHIP_PALETTE = [
  '#0d9488',
  '#2563eb',
  '#6366f1',
  '#d97706',
  '#e11d48',
  '#4b5563',
] as const;

export function MemberOwnersChip({
  owners,
  allMembers,
}: {
  owners: HouseholdMember[];
  allMembers: HouseholdMember[];
}) {
  if (owners.length === 0) return null;
  const firstNames = owners
    .map((m) => m.displayName.trim().split(/\s+/)[0] || m.displayName)
    .filter(Boolean);
  const label =
    firstNames.length === 1
      ? firstNames[0]
      : firstNames.length === 2
        ? `${firstNames[0]} & ${firstNames[1]}`
        : `${firstNames[0]}, ${firstNames[1]} +${firstNames.length - 2}`;

  return (
    <span
      className="owner-chip member-owners-chip"
      title={owners.map((m) => m.displayName).join(', ')}
    >
      <span className="member-owners-avatars" aria-hidden="true">
        {owners.slice(0, 3).map((m) => {
          const idx = Math.max(
            0,
            allMembers.findIndex((item) => item.uid === m.uid)
          );
          return (
            <span
              key={m.uid}
              className="member-mini-avatar"
              style={{
                backgroundColor:
                  MEMBER_CHIP_PALETTE[idx % MEMBER_CHIP_PALETTE.length],
              }}
            >
              {getInitials(m.displayName)}
            </span>
          );
        })}
      </span>
      <span>{label}</span>
    </span>
  );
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
