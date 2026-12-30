import {
  REMINDER_RECURRENCE_LABELS,
  REMINDER_TYPE_LABELS,
  TASK_PRIORITY_LABELS,
} from '../../data/labels';
import type {
  HouseholdMember,
  InsurancePolicy,
  Investment,
  LinkedEntityType,
  Loan,
  Reminder,
} from '../../types/finance';
import { formatDate } from '../../utils/format';

export interface TaskActivityContext {
  members: HouseholdMember[];
  policies: InsurancePolicy[];
  loans: Loan[];
  investments: Investment[];
}

function resolveMemberName(
  uid: string | undefined,
  members: HouseholdMember[]
): string {
  if (!uid) return 'Anyone in household';
  return members.find((m) => m.uid === uid)?.displayName ?? 'Household member';
}

function resolveLinkedRecordLabel(
  entityType: LinkedEntityType | undefined,
  entityId: string | undefined,
  ctx: TaskActivityContext
): string | null {
  if (!entityType || !entityId) return null;
  if (entityType === 'insurance') {
    return ctx.policies.find((p) => p.id === entityId)?.policyName ?? 'Insurance policy';
  }
  if (entityType === 'loan') {
    return ctx.loans.find((l) => l.id === entityId)?.name ?? 'Loan';
  }
  const inv = ctx.investments.find((i) => i.id === entityId);
  if (!inv) return 'Investment';
  return inv.stock ? `${inv.stock.symbol} · ${inv.name}` : inv.name;
}

function truncateLabel(value: string, maxLen = 72): string {
  const clean = value.trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1)}…`;
}

/**
 * Computes human-readable change descriptions between two versions of a task
 * so edits can be automatically logged as activity comments.
 */
export function describeTaskChanges(
  previous: Reminder,
  next: Reminder,
  ctx: TaskActivityContext
): string[] {
  const changes: string[] = [];

  const prevTitle = previous.title.trim();
  const nextTitle = next.title.trim();
  if (prevTitle !== nextTitle) {
    changes.push(
      `Title: "${truncateLabel(prevTitle, 48)}" → "${truncateLabel(nextTitle, 48)}"`
    );
  }

  if (previous.type !== next.type) {
    const fromLabel = REMINDER_TYPE_LABELS[previous.type] ?? previous.type;
    const toLabel = REMINDER_TYPE_LABELS[next.type] ?? next.type;
    changes.push(`Category: ${fromLabel} → ${toLabel}`);
  }

  const prevEta = (previous.dueDate ?? '').trim();
  const nextEta = (next.dueDate ?? '').trim();
  if (prevEta !== nextEta) {
    if (!prevEta && nextEta) {
      changes.push(`Target ETA set to ${formatDate(nextEta)}`);
    } else if (prevEta && !nextEta) {
      changes.push(`Target ETA cleared (was ${formatDate(prevEta)})`);
    } else {
      changes.push(`Target ETA: ${formatDate(prevEta)} → ${formatDate(nextEta)}`);
    }
  }

  const prevPriority = previous.priority ?? 'normal';
  const nextPriority = next.priority ?? 'normal';
  if (prevPriority !== nextPriority) {
    changes.push(
      `Priority: ${TASK_PRIORITY_LABELS[prevPriority]} → ${TASK_PRIORITY_LABELS[nextPriority]}`
    );
  }

  if (previous.recurrence !== next.recurrence) {
    const fromRec =
      REMINDER_RECURRENCE_LABELS[previous.recurrence] ?? previous.recurrence;
    const toRec = REMINDER_RECURRENCE_LABELS[next.recurrence] ?? next.recurrence;
    changes.push(`Repeat: ${fromRec} → ${toRec}`);
  }

  const prevAssigneeUid = previous.assigneeMemberUid || '';
  const nextAssigneeUid = next.assigneeMemberUid || '';
  if (prevAssigneeUid !== nextAssigneeUid) {
    const fromName = resolveMemberName(previous.assigneeMemberUid, ctx.members);
    const toName = resolveMemberName(next.assigneeMemberUid, ctx.members);
    changes.push(`Assigned to: ${fromName} → ${toName}`);
  }

  const prevLinkKey =
    previous.linkedEntityType && previous.linkedEntityId
      ? `${previous.linkedEntityType}::${previous.linkedEntityId}`
      : '';
  const nextLinkKey =
    next.linkedEntityType && next.linkedEntityId
      ? `${next.linkedEntityType}::${next.linkedEntityId}`
      : '';
  if (prevLinkKey !== nextLinkKey) {
    const prevLinkLabel = resolveLinkedRecordLabel(
      previous.linkedEntityType,
      previous.linkedEntityId,
      ctx
    );
    const nextLinkLabel = resolveLinkedRecordLabel(
      next.linkedEntityType,
      next.linkedEntityId,
      ctx
    );
    if (!prevLinkLabel && nextLinkLabel) {
      changes.push(`Linked to ${truncateLabel(nextLinkLabel, 56)}`);
    } else if (prevLinkLabel && !nextLinkLabel) {
      changes.push(`Unlinked from ${truncateLabel(prevLinkLabel, 56)}`);
    } else if (prevLinkLabel && nextLinkLabel) {
      changes.push(
        `Linked record: ${truncateLabel(prevLinkLabel, 40)} → ${truncateLabel(nextLinkLabel, 40)}`
      );
    }
  }

  const prevNotes = (previous.notes ?? '').trim();
  const nextNotes = (next.notes ?? '').trim();
  if (prevNotes !== nextNotes) {
    if (!prevNotes && nextNotes) {
      changes.push('Added notes');
    } else if (prevNotes && !nextNotes) {
      changes.push('Removed notes');
    } else {
      changes.push('Updated notes');
    }
  }

  return changes;
}

/**
 * Formats one or more change descriptions into a compact auto-comment string.
 */
export function formatTaskChangeLog(changes: string[]): string | null {
  if (changes.length === 0) return null;
  if (changes.length === 1) return changes[0].slice(0, 600);
  return changes
    .map((line) => `• ${line}`)
    .join('\n')
    .slice(0, 800);
}
