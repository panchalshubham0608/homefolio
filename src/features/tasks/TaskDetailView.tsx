import { useMemo, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  Calendar,
  Check,
  CheckCircle2,
  ChevronRight,
  Edit3,
  Flag,
  History,
  Landmark,
  MessageSquare,
  Repeat,
  RotateCcw,
  Send,
  ShieldCheck,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import { useHousehold } from '../../context/HouseholdContext';
import {
  REMINDER_RECURRENCE_LABELS,
  REMINDER_TYPE_LABELS,
  TASK_PRIORITY_LABELS,
} from '../../data/labels';
import type { AppRoute, Reminder, TaskComment } from '../../types/finance';
import {
  daysUntil,
  formatDate,
  formatDueCountdown,
  formatINR,
  formatQuoteAge,
  getInitials,
} from '../../utils/format';
import { containsSensitiveCredentialHint } from '../../utils/validation';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card, CardHeader } from '../../components/ui/Card';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { InstitutionMark } from '../../components/ui/InstitutionBadge';
import { TaskFormModal } from './TaskFormModal';
import './TaskDetailView.css';

interface TaskDetailViewProps {
  task: Reminder;
  onNavigate: (route: AppRoute) => void;
}

export function TaskDetailView({ task, onNavigate }: TaskDetailViewProps) {
  const {
    workspace,
    canWrite,
    toggleReminderComplete,
    deleteReminder,
    addTaskComment,
    deleteTaskComment,
  } = useHousehold();

  const [editOpen, setEditOpen] = useState(false);
  const [confirmToggleOpen, setConfirmToggleOpen] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [commentToDelete, setCommentToDelete] = useState<TaskComment | null>(null);
  const [commentDraft, setCommentDraft] = useState('');

  const isCompleted = task.status === 'completed';
  const hasDate = Boolean(task.dueDate);
  const overdue = !isCompleted && hasDate && daysUntil(task.dueDate) < 0;
  const soon = !isCompleted && hasDate && !overdue && daysUntil(task.dueDate) <= 10;
  const priority = task.priority ?? 'normal';
  const orderedComments = useMemo(
    () =>
      [...(task.comments ?? [])]
        .map((item, idx) => ({ item, idx }))
        .sort((a, b) => {
          const cmp = b.item.createdAt.localeCompare(a.item.createdAt);
          return cmp !== 0 ? cmp : b.idx - a.idx;
        })
        .map((entry) => entry.item),
    [task.comments]
  );
  const latestComment = orderedComments[0] ?? null;

  const assignee = useMemo(
    () =>
      task.assigneeMemberUid
        ? workspace.members.find((m) => m.uid === task.assigneeMemberUid)
        : undefined,
    [workspace.members, task.assigneeMemberUid]
  );

  const linkedPolicy = useMemo(
    () =>
      task.linkedEntityType === 'insurance' && task.linkedEntityId
        ? workspace.policies.find((p) => p.id === task.linkedEntityId)
        : undefined,
    [workspace.policies, task.linkedEntityType, task.linkedEntityId]
  );

  const linkedLoan = useMemo(
    () =>
      task.linkedEntityType === 'loan' && task.linkedEntityId
        ? workspace.loans.find((l) => l.id === task.linkedEntityId)
        : undefined,
    [workspace.loans, task.linkedEntityType, task.linkedEntityId]
  );

  const linkedInvestment = useMemo(
    () =>
      task.linkedEntityType === 'investment' && task.linkedEntityId
        ? workspace.investments.find((i) => i.id === task.linkedEntityId)
        : undefined,
    [workspace.investments, task.linkedEntityType, task.linkedEntityId]
  );

  const handlePostComment = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = commentDraft.trim();
    if (!trimmed) return;
    addTaskComment(task.id, trimmed);
    setCommentDraft('');
  };

  return (
    <div className="stack-lg task-detail-page">
      <button
        type="button"
        className="back-btn"
        onClick={() => onNavigate({ page: 'tasks' })}
      >
        <ArrowLeft size={16} /> Back to Tasks
      </button>

      {/* Luminous Pastel Task Detail Hero */}
      <section
        className={`task-detail-hero ${
          isCompleted ? 'is-done' : overdue ? 'is-overdue' : ''
        }`.trim()}
        aria-label="Task details"
      >
        <div
          className={`task-hero-accent ${
            isCompleted ? 'is-done' : overdue ? 'is-overdue' : ''
          }`.trim()}
          aria-hidden="true"
        />
        <div className="task-detail-hero-header">
          <div className="task-detail-hero-top">
            <div className="task-detail-badges">
              <Badge tone="neutral">
                {REMINDER_TYPE_LABELS[task.type] ?? task.type}
              </Badge>
              {isCompleted ? (
                <Badge tone="active">Completed</Badge>
              ) : overdue ? (
                <Badge tone="danger">Overdue</Badge>
              ) : soon ? (
                <Badge tone="warn">Due soon</Badge>
              ) : (
                <Badge tone="active">Open</Badge>
              )}
              <Badge
                tone={
                  priority === 'high'
                    ? 'danger'
                    : priority === 'low'
                      ? 'stale'
                      : 'neutral'
                }
              >
                <Flag size={10} /> {TASK_PRIORITY_LABELS[priority]} priority
              </Badge>
              {task.recurrence !== 'once' ? (
                <Badge tone="neutral">
                  <Repeat size={10} /> {REMINDER_RECURRENCE_LABELS[task.recurrence]}
                </Badge>
              ) : null}
            </div>

            {canWrite ? (
              <button
                type="button"
                className="task-hero-edit-btn"
                onClick={() => setEditOpen(true)}
                aria-label="Edit task details"
                title="Edit task details"
              >
                <Edit3 size={14} aria-hidden="true" />
                <span className="task-hero-edit-label">Edit</span>
              </button>
            ) : null}
          </div>

          <h1 className="task-hero-title">{task.title}</h1>
        </div>

        <div className="task-detail-dock">
          <div className="task-detail-dock-cell">
            <span className="task-detail-dock-label">Target ETA</span>
            <span
              className={`task-detail-dock-val ${
                overdue ? 'is-danger' : soon ? 'is-warn' : ''
              }`.trim()}
            >
              {hasDate ? formatDate(task.dueDate) : 'No ETA set'}
            </span>
            <span className="task-detail-dock-sub">
              {isCompleted
                ? `Completed ${formatDate(task.completedAt)}`
                : hasDate
                  ? formatDueCountdown(task.dueDate)
                  : 'Flexible timeline'}
            </span>
          </div>

          <div className="task-detail-dock-cell">
            <span className="task-detail-dock-label">Assigned to</span>
            <span className="task-detail-dock-val">
              {assignee ? assignee.displayName : 'Anyone in household'}
            </span>
            <span className="task-detail-dock-sub">
              {assignee ? assignee.relationship : 'Shared family task'}
            </span>
          </div>

          <div className="task-detail-dock-cell">
            <span className="task-detail-dock-label">Progress updates</span>
            <span className="task-detail-dock-val tabular-nums">
              {orderedComments.length}{' '}
              {orderedComments.length === 1 ? 'update' : 'updates'}
            </span>
            <span className="task-detail-dock-sub">
              {latestComment
                ? `Latest ${formatQuoteAge(latestComment.createdAt)}`
                : 'No updates logged yet'}
            </span>
          </div>
        </div>

        {canWrite ? (
          <div className="task-hero-footer">
            <span className="task-hero-footer-hint">
              {isCompleted
                ? 'This task is marked completed. Reopen anytime if follow-up is needed.'
                : 'Done with this follow-up? Mark it complete to move it to your completed log.'}
            </span>
            <Button
              variant={isCompleted ? 'secondary' : 'primary'}
              size="sm"
              className="task-hero-complete-btn"
              onClick={() => setConfirmToggleOpen(true)}
            >
              {isCompleted ? (
                <>
                  <RotateCcw size={14} /> Reopen task
                </>
              ) : (
                <>
                  <Check size={14} /> Mark complete
                </>
              )}
            </Button>
          </div>
        ) : null}
      </section>

      {/* Main 2-Column Detail Body */}
      <div className="grid-detail">
        {/* Left Column: Notes & Progress Comments */}
        <div className="stack-lg">
          <Card padded className="stack-xs">
            <span className="meta-item-label">Notes &amp; details</span>
            {task.notes ? (
              <p
                className="text-secondary"
                style={{ fontSize: '0.88rem', whiteSpace: 'pre-line' }}
              >
                {task.notes}
              </p>
            ) : (
              <p className="text-muted" style={{ fontSize: '0.84rem' }}>
                No notes recorded yet. Click Edit to add instructions or portal links.
              </p>
            )}
          </Card>

          <Card>
            <CardHeader
              title={
                <span className="flex-row" style={{ gap: 7 }}>
                  <MessageSquare size={16} className="text-positive" />
                  Progress &amp; activity ({orderedComments.length})
                </span>
              }
              subtitle="Newest first · Post notes manually — edits and status changes log automatically"
            />
            <div className="card-pad stack-md">
              {canWrite ? (
                <form
                  className={`task-detail-composer ${
                    orderedComments.length > 0 ? 'has-items' : ''
                  }`.trim()}
                  onSubmit={handlePostComment}
                >
                  <div className="task-detail-composer-row">
                    <input
                      type="text"
                      className="task-detail-composer-input"
                      placeholder="Add a progress update (e.g. Submitted nominee form, ref #4481)…"
                      value={commentDraft}
                      onChange={(e) => setCommentDraft(e.target.value)}
                      aria-label="Add progress update"
                    />
                    <Button
                      variant="primary"
                      size="sm"
                      type="submit"
                      disabled={!commentDraft.trim()}
                    >
                      <Send size={13} /> Post
                    </Button>
                  </div>
                  {containsSensitiveCredentialHint(commentDraft) ? (
                    <span className="field-warning" role="status">
                      Never store passwords, PINs, or OTPs in task progress comments.
                    </span>
                  ) : null}
                </form>
              ) : null}

              {orderedComments.length === 0 ? (
                <p className="text-muted" style={{ fontSize: '0.84rem' }}>
                  No updates or activity yet. Post a progress note above, or edit/complete
                  the task to start tracking its history.
                </p>
              ) : (
                <div className="task-detail-comments-list">
                  {orderedComments.map((c) => {
                    const isActivity = c.kind === 'activity';
                    return (
                      <div
                        key={c.id}
                        className={`task-detail-comment-row ${
                          isActivity ? 'is-activity' : ''
                        }`.trim()}
                      >
                        <span
                          className={`task-detail-comment-avatar ${
                            isActivity ? 'is-activity' : ''
                          }`.trim()}
                          aria-hidden="true"
                        >
                          {isActivity ? (
                            <History size={13} />
                          ) : (
                            getInitials(c.createdBy)
                          )}
                        </span>
                        <div className="task-detail-comment-body">
                          <div className="task-detail-comment-meta">
                            <strong>{c.createdBy}</strong>
                            {isActivity ? (
                              <span className="task-activity-tag">Auto</span>
                            ) : null}
                            <span>·</span>
                            <span>
                              {formatQuoteAge(c.createdAt)} (
                              {formatDate(c.createdAt.slice(0, 10))})
                            </span>
                          </div>
                          <p
                            className={`task-detail-comment-text ${
                              isActivity ? 'is-activity' : ''
                            }`.trim()}
                          >
                            {c.text}
                          </p>
                        </div>
                        {canWrite && !isActivity ? (
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label="Delete progress update"
                            onClick={() => setCommentToDelete(c)}
                          >
                            <Trash2 size={13} className="text-muted" />
                          </Button>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </Card>
        </div>

        {/* Right Column: Linked Record & Audit Info */}
        <div className="stack-lg">
          {linkedPolicy || linkedLoan || linkedInvestment ? (
            <Card padded className="stack-sm">
              <span className="meta-item-label">Linked household record</span>

              {linkedPolicy ? (
                <button
                  type="button"
                  className="task-linked-record-box"
                  onClick={() =>
                    onNavigate({ page: 'insurance', id: linkedPolicy.id })
                  }
                >
                  <div className="flex-row" style={{ gap: 10, minWidth: 0 }}>
                    <InstitutionMark name={linkedPolicy.provider} size="sm" />
                    <div style={{ minWidth: 0 }}>
                      <div
                        className="truncate"
                        style={{ fontWeight: 700, fontSize: '0.88rem' }}
                      >
                        {linkedPolicy.policyName}
                      </div>
                      <div
                        className="text-muted truncate"
                        style={{ fontSize: '0.75rem' }}
                      >
                        {linkedPolicy.provider} · Cover{' '}
                        {formatINR(linkedPolicy.sumAssured, true)}
                      </div>
                      <div style={{ marginTop: 4 }}>
                        {(linkedPolicy.nomineeDetails?.length ?? 0) > 0 ||
                        linkedPolicy.nominees.length > 0 ? (
                          <Badge tone="active">
                            <ShieldCheck size={10} /> Nominee recorded
                          </Badge>
                        ) : (
                          <Badge tone="danger">Missing nominee</Badge>
                        )}
                      </div>
                    </div>
                  </div>
                  <ChevronRight size={16} className="text-muted" />
                </button>
              ) : null}

              {linkedLoan ? (
                <button
                  type="button"
                  className="task-linked-record-box"
                  onClick={() => onNavigate({ page: 'loans', id: linkedLoan.id })}
                >
                  <div className="flex-row" style={{ gap: 10, minWidth: 0 }}>
                    <Landmark size={18} className="text-positive" />
                    <div style={{ minWidth: 0 }}>
                      <div
                        className="truncate"
                        style={{ fontWeight: 700, fontSize: '0.88rem' }}
                      >
                        {linkedLoan.name}
                      </div>
                      <div
                        className="text-muted truncate"
                        style={{ fontSize: '0.75rem' }}
                      >
                        {linkedLoan.lender} · Balance{' '}
                        {formatINR(linkedLoan.outstandingPrincipal, true)}
                      </div>
                    </div>
                  </div>
                  <ChevronRight size={16} className="text-muted" />
                </button>
              ) : null}

              {linkedInvestment ? (
                <button
                  type="button"
                  className="task-linked-record-box"
                  onClick={() =>
                    onNavigate({ page: 'investments', id: linkedInvestment.id })
                  }
                >
                  <div className="flex-row" style={{ gap: 10, minWidth: 0 }}>
                    <TrendingUp size={18} className="text-positive" />
                    <div style={{ minWidth: 0 }}>
                      <div
                        className="truncate"
                        style={{ fontWeight: 700, fontSize: '0.88rem' }}
                      >
                        {linkedInvestment.stock
                          ? `${linkedInvestment.stock.symbol} · ${linkedInvestment.name}`
                          : linkedInvestment.name}
                      </div>
                      <div
                        className="text-muted truncate"
                        style={{ fontSize: '0.75rem' }}
                      >
                        {linkedInvestment.provider}
                      </div>
                    </div>
                  </div>
                  <ChevronRight size={16} className="text-muted" />
                </button>
              ) : null}
            </Card>
          ) : null}

          <Card padded className="stack-sm">
            <span className="meta-item-label">Audit &amp; management</span>
            <div className="text-secondary" style={{ fontSize: '0.8rem' }}>
              <div className="flex-row" style={{ gap: 6 }}>
                <Calendar size={13} className="text-muted" />
                Created {formatDate(task.createdAt)} by {task.createdBy}
              </div>
              {isCompleted && task.completedAt ? (
                <div className="flex-row" style={{ gap: 6, marginTop: 4 }}>
                  <CheckCircle2 size={13} className="text-positive" />
                  Completed {formatDate(task.completedAt)}
                  {task.completedBy ? ` by ${task.completedBy}` : ''}
                </div>
              ) : null}
            </div>
            <p className="text-muted" style={{ fontSize: '0.74rem' }}>
              Tasks are a private household checklist — completing a task never initiates
              bank or insurer changes automatically.
            </p>
            {canWrite ? (
              <div className="task-audit-actions">
                <Button
                  variant="danger-soft"
                  size="sm"
                  fullWidth
                  onClick={() => setConfirmDeleteOpen(true)}
                >
                  <Trash2 size={14} /> Delete task
                </Button>
              </div>
            ) : null}
          </Card>
        </div>
      </div>

      {/* Edit Task Modal (includes update confirmation dialog) */}
      {editOpen ? (
        <TaskFormModal
          open={editOpen}
          onClose={() => setEditOpen(false)}
          editingTask={task}
        />
      ) : null}

      {/* Confirmation: Mark Complete / Reopen */}
      <ConfirmDialog
        open={confirmToggleOpen}
        onClose={() => setConfirmToggleOpen(false)}
        onConfirm={() => toggleReminderComplete(task.id)}
        title={isCompleted ? 'Reopen this task?' : 'Mark task as completed?'}
        description={
          isCompleted
            ? `Move "${task.title}" back to your open tasks list?`
            : `Confirm that "${task.title}" is finished and mark it as completed?`
        }
        confirmLabel={isCompleted ? 'Reopen task' : 'Mark complete'}
        tone="primary"
      />

      {/* Confirmation: Delete Task */}
      <ConfirmDialog
        open={confirmDeleteOpen}
        onClose={() => setConfirmDeleteOpen(false)}
        onConfirm={() => {
          deleteReminder(task.id);
          onNavigate({ page: 'tasks' });
        }}
        title={`Delete "${task.title}"?`}
        description="This permanently removes this task and all its progress updates from your household."
        confirmLabel="Delete permanently"
        tone="danger"
      />

      {/* Confirmation: Delete Progress Comment */}
      <ConfirmDialog
        open={Boolean(commentToDelete)}
        onClose={() => setCommentToDelete(null)}
        onConfirm={() => {
          if (commentToDelete) {
            deleteTaskComment(task.id, commentToDelete.id);
          }
        }}
        title="Remove progress update?"
        description={
          commentToDelete
            ? `Delete the update "${commentToDelete.text}" posted by ${commentToDelete.createdBy}?`
            : ''
        }
        confirmLabel="Remove update"
        tone="danger"
      />
    </div>
  );
}
