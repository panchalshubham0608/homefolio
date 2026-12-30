import { useMemo, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  CheckSquare,
  ChevronRight,
  Flag,
  Link2,
  MessageSquare,
  Plus,
  Repeat,
  ScanSearch,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { useHousehold } from '../../context/HouseholdContext';
import {
  REMINDER_RECURRENCE_LABELS,
  REMINDER_TYPE_LABELS,
  TASK_QUICK_TEMPLATES,
} from '../../data/labels';
import type { AppRoute, Reminder } from '../../types/finance';
import {
  daysUntil,
  formatDate,
  formatDueCountdown,
  formatQuoteAge,
  getInitials,
} from '../../utils/format';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { analyzeHouseholdTasks } from './taskAnalyzer';
import { TaskAnalyzeModal } from './TaskAnalyzeModal';
import { TaskDetailView } from './TaskDetailView';
import { TaskFormModal, type TaskPreset } from './TaskFormModal';
import './TasksView.css';

interface TasksViewProps {
  selectedId?: string;
  onNavigate: (route: AppRoute) => void;
}

function getPriorityRank(priority?: Reminder['priority']): number {
  if (priority === 'high') return 0;
  if (priority === 'low') return 2;
  return 1;
}

export function TasksView({ selectedId, onNavigate }: TasksViewProps) {
  const { workspace, canWrite } = useHousehold();

  const [statusTab, setStatusTab] = useState<'open' | 'completed' | 'all'>('open');
  const [search, setSearch] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [analyzeOpen, setAnalyzeOpen] = useState(false);
  const [analyzeToast, setAnalyzeToast] = useState<string | null>(null);
  const [taskPreset, setTaskPreset] = useState<TaskPreset | undefined>();

  const analysis = useMemo(() => analyzeHouseholdTasks(workspace), [workspace]);
  const hasRecordsToAnalyze =
    analysis.scannedLoansCount > 0 || analysis.scannedPoliciesCount > 0;

  const selectedTask = selectedId
    ? workspace.reminders.find((r) => r.id === selectedId)
    : undefined;

  const memberByUid = useMemo(
    () => new Map(workspace.members.map((m) => [m.uid, m])),
    [workspace.members]
  );

  const summary = useMemo(() => {
    const total = workspace.reminders.length;
    const open = workspace.reminders.filter((r) => r.status === 'open');
    const completedCount = total - open.length;
    const overdueCount = open.filter(
      (r) => Boolean(r.dueDate) && daysUntil(r.dueDate) < 0
    ).length;
    const dueSoonCount = open.filter(
      (r) =>
        Boolean(r.dueDate) &&
        daysUntil(r.dueDate) >= 0 &&
        daysUntil(r.dueDate) <= 14
    ).length;
    const highPriorityCount = open.filter((r) => r.priority === 'high').length;
    const completionPct =
      total > 0 ? Math.round((completedCount / total) * 100) : 100;

    return {
      total,
      openCount: open.length,
      completedCount,
      overdueCount,
      dueSoonCount,
      highPriorityCount,
      completionPct,
    };
  }, [workspace.reminders]);

  const filteredTasks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return workspace.reminders
      .filter((task) => {
        if (statusTab !== 'all' && task.status !== statusTab) return false;
        if (q) {
          const matchesTitle = task.title.toLowerCase().includes(q);
          const matchesNotes = (task.notes ?? '').toLowerCase().includes(q);
          const matchesType = (REMINDER_TYPE_LABELS[task.type] ?? '')
            .toLowerCase()
            .includes(q);
          const matchesComments = (task.comments ?? []).some((c) =>
            c.text.toLowerCase().includes(q)
          );
          if (!matchesTitle && !matchesNotes && !matchesType && !matchesComments) {
            return false;
          }
        }
        return true;
      })
      .sort((a, b) => {
        if (a.status !== b.status) return a.status === 'open' ? -1 : 1;
        if (a.status === 'completed') {
          return (b.completedAt ?? b.createdAt).localeCompare(
            a.completedAt ?? a.createdAt
          );
        }
        const aHasDate = Boolean(a.dueDate);
        const bHasDate = Boolean(b.dueDate);
        if (aHasDate && bHasDate) {
          const cmp = a.dueDate.localeCompare(b.dueDate);
          if (cmp !== 0) return cmp;
          return getPriorityRank(a.priority) - getPriorityRank(b.priority);
        }
        if (aHasDate !== bHasDate) {
          const dated = aHasDate ? a : b;
          const isUrgent = daysUntil(dated.dueDate) <= 14;
          if (isUrgent) return aHasDate ? -1 : 1;
        }
        const prioCmp = getPriorityRank(a.priority) - getPriorityRank(b.priority);
        if (prioCmp !== 0) return prioCmp;
        if (aHasDate !== bHasDate) return aHasDate ? -1 : 1;
        return b.createdAt.localeCompare(a.createdAt);
      });
  }, [workspace.reminders, statusTab, search]);

  if (selectedTask) {
    return <TaskDetailView task={selectedTask} onNavigate={onNavigate} />;
  }

  const openNewModal = (preset?: TaskPreset) => {
    setTaskPreset(preset);
    setModalOpen(true);
  };

  const resolveLinkedLabel = (task: Reminder): string | null => {
    if (!task.linkedEntityType || !task.linkedEntityId) return null;
    if (task.linkedEntityType === 'loan') {
      const loan = workspace.loans.find((l) => l.id === task.linkedEntityId);
      return loan ? loan.name : null;
    }
    if (task.linkedEntityType === 'insurance') {
      const pol = workspace.policies.find((p) => p.id === task.linkedEntityId);
      return pol ? pol.policyName : null;
    }
    const inv = workspace.investments.find((i) => i.id === task.linkedEntityId);
    return inv ? (inv.stock ? `${inv.stock.symbol} · ${inv.name}` : inv.name) : null;
  };

  // SVG Ring math (r = 34)
  const ringRadius = 34;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset =
    ringCircumference - (summary.completionPct / 100) * ringCircumference;

  // Unified Zero-Tasks Welcome Bento
  if (workspace.reminders.length === 0) {
    return (
      <div className="tasks-page stack-lg">
        <section className="tasks-empty-bento" aria-label="No tasks yet">
          <span className="tasks-empty-icon" aria-hidden="true">
            <CheckSquare size={26} />
          </span>
          <span className="tasks-hero-eyebrow">Household tasks &amp; follow-ups</span>
          <h1 className="tasks-empty-title">Keep track of family finance to-dos</h1>
          <p className="tasks-empty-desc">
            Track nominee updates, KYC or profile changes, policy renewals, and annual
            tax paperwork in one shared household checklist.
          </p>

          {canWrite ? (
            <>
              <div className="tasks-template-grid">
                {TASK_QUICK_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.label}
                    type="button"
                    className="tasks-template-btn"
                    onClick={() =>
                      openNewModal({
                        title: tpl.title,
                        type: tpl.type,
                        priority: tpl.priority,
                      })
                    }
                  >
                    <Sparkles size={13} aria-hidden="true" />
                    {tpl.label}
                  </button>
                ))}
              </div>
              <div className="tasks-empty-actions">
                <Button variant="primary" size="lg" onClick={() => openNewModal()}>
                  <Plus size={16} /> Add your first task
                </Button>
                {hasRecordsToAnalyze ? (
                  <Button
                    variant="secondary"
                    size="lg"
                    onClick={() => setAnalyzeOpen(true)}
                  >
                    <ScanSearch size={16} /> Analyze loans &amp; insurance
                    {analysis.suggestions.length > 0 ? (
                      <span className="tasks-analyze-count tabular-nums">
                        {analysis.suggestions.length}
                      </span>
                    ) : null}
                  </Button>
                ) : null}
              </div>
            </>
          ) : null}
        </section>

        {modalOpen ? (
          <TaskFormModal
            open={modalOpen}
            onClose={() => {
              setModalOpen(false);
              setTaskPreset(undefined);
            }}
            preset={taskPreset}
            onSaved={(id) => onNavigate({ page: 'tasks', id })}
          />
        ) : null}

        {analyzeOpen ? (
          <TaskAnalyzeModal
            open={analyzeOpen}
            onClose={() => setAnalyzeOpen(false)}
            analysis={analysis}
            onCreated={(count) => {
              setStatusTab('open');
              setAnalyzeToast(
                `Created ${count} ${count === 1 ? 'task' : 'tasks'} from loans & insurance analysis.`
              );
            }}
          />
        ) : null}
      </div>
    );
  }

  return (
    <div className="tasks-page stack-lg">
      {/* Luminous Pastel Tasks Hero */}
      <section className="tasks-hero" aria-label="Household tasks overview">
        <div className="tasks-hero-top">
          <span className="tasks-hero-eyebrow">
            Household tasks · {summary.total}{' '}
            {summary.total === 1 ? 'item' : 'items'}
          </span>

          <div className="tasks-hero-status-row">
            <span
              className="tasks-progress-pill-mobile tabular-nums"
              aria-label={`${summary.completionPct}% tasks completed`}
            >
              <svg
                className="tasks-mini-ring-svg"
                viewBox="0 0 20 20"
                aria-hidden="true"
              >
                <circle className="tasks-mini-ring-track" cx="10" cy="10" r="7.5" />
                <circle
                  className="tasks-mini-ring-progress"
                  cx="10"
                  cy="10"
                  r="7.5"
                  stroke="#0d9488"
                  strokeDasharray={2 * Math.PI * 7.5}
                  strokeDashoffset={
                    2 * Math.PI * 7.5 -
                    (summary.completionPct / 100) * (2 * Math.PI * 7.5)
                  }
                />
              </svg>
              {summary.completionPct}% done
            </span>

            {summary.overdueCount > 0 ? (
              <Badge tone="danger">{summary.overdueCount} overdue</Badge>
            ) : (
              <Badge tone="active">On track</Badge>
            )}
          </div>
        </div>

        <div className="tasks-hero-main">
          <div className="tasks-hero-copy">
            <span className="tasks-hero-label">Open follow-ups</span>
            <div className="tasks-hero-value tabular-nums">
              {summary.openCount}{' '}
              <span className="tasks-hero-unit">
                {summary.openCount === 1 ? 'open task' : 'open tasks'}
              </span>
            </div>
            <div className="tasks-hero-sub">
              {summary.completedCount} completed · Tap any task to view details, add
              progress updates, or mark done
            </div>
          </div>

          <div
            className="tasks-hero-ring-wrap"
            aria-label={`${summary.completionPct}% of household tasks completed`}
          >
            <svg className="tasks-ring-svg" viewBox="0 0 84 84" aria-hidden="true">
              <circle className="tasks-ring-track" cx="42" cy="42" r={ringRadius} />
              <circle
                className="tasks-ring-progress"
                cx="42"
                cy="42"
                r={ringRadius}
                stroke="#0d9488"
                strokeDasharray={ringCircumference}
                strokeDashoffset={ringOffset}
              />
            </svg>
            <div className="tasks-ring-center">
              <span className="tasks-ring-pct tabular-nums">
                {summary.completionPct}%
              </span>
              <span className="tasks-ring-caption">done</span>
            </div>
          </div>
        </div>

        <div className="tasks-hero-dock">
          <div className="tasks-dock-cell">
            <span className="tasks-dock-label">Overdue</span>
            <span
              className={`tasks-dock-val tabular-nums ${
                summary.overdueCount > 0 ? 'is-danger' : ''
              }`.trim()}
            >
              {summary.overdueCount}
            </span>
          </div>
          <div className="tasks-dock-cell">
            <span className="tasks-dock-label">Due ≤ 14 days</span>
            <span
              className={`tasks-dock-val tabular-nums ${
                summary.dueSoonCount > 0 ? 'is-warn' : ''
              }`.trim()}
            >
              {summary.dueSoonCount}
            </span>
          </div>
          <div className="tasks-dock-cell">
            <span className="tasks-dock-label">High priority</span>
            <span className="tasks-dock-val tabular-nums">
              {summary.highPriorityCount}
            </span>
          </div>
        </div>
      </section>

      {/* Controls Bar: Status Tabs + Add Task CTA */}
      <div className="tasks-controls-bar">
        <div
          className="tabs-bar tasks-status-tabs"
          role="tablist"
          aria-label="Filter task status"
        >
          <button
            type="button"
            role="tab"
            aria-selected={statusTab === 'open'}
            className={`tab-btn ${statusTab === 'open' ? 'active' : ''}`.trim()}
            onClick={() => setStatusTab('open')}
          >
            Open ({summary.openCount})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={statusTab === 'completed'}
            className={`tab-btn ${statusTab === 'completed' ? 'active' : ''}`.trim()}
            onClick={() => setStatusTab('completed')}
          >
            Completed ({summary.completedCount})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={statusTab === 'all'}
            className={`tab-btn ${statusTab === 'all' ? 'active' : ''}`.trim()}
            onClick={() => setStatusTab('all')}
          >
            All ({summary.total})
          </button>
        </div>

        {canWrite ? (
          <div className="tasks-controls-actions">
            <Button
              variant="secondary"
              size="sm"
              className="tasks-analyze-btn"
              onClick={() => setAnalyzeOpen(true)}
            >
              <ScanSearch size={15} /> Analyze
              {analysis.suggestions.length > 0 ? (
                <span className="tasks-analyze-count tabular-nums">
                  {analysis.suggestions.length}
                </span>
              ) : null}
            </Button>
            <Button
              variant="primary"
              size="sm"
              className="tasks-add-btn"
              onClick={() => openNewModal()}
            >
              <Plus size={15} /> Add task
            </Button>
          </div>
        ) : null}
      </div>

      {analyzeToast ? (
        <div className="tasks-analyze-banner" role="status">
          <span className="flex-row" style={{ gap: 7 }}>
            <CheckCircle2 size={15} className="text-positive" aria-hidden="true" />
            {analyzeToast}
          </span>
          <button
            type="button"
            className="tasks-analyze-banner-close"
            onClick={() => setAnalyzeToast(null)}
            aria-label="Dismiss notification"
          >
            <X size={14} />
          </button>
        </div>
      ) : null}

      {/* Search */}
      <div className="search-input-wrap tasks-search-wrap">
        <Search size={15} />
        <input
          type="search"
          placeholder="Search tasks, nominee updates, notes…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          aria-label="Filter tasks"
        />
      </div>

      {/* Clean Tappable Task Cards — Zero Inline Direct Actions */}
      {filteredTasks.length === 0 ? (
        <Card>
          <EmptyState
            icon={<CheckSquare size={22} />}
            title={
              statusTab === 'open' && summary.openCount === 0
                ? 'All caught up!'
                : 'No tasks match your search'
            }
            description={
              statusTab === 'open' && summary.openCount === 0
                ? 'Every household task is complete. Add a new follow-up whenever you need to track a nominee, KYC, or policy update.'
                : 'Try adjusting your search or switching status tabs.'
            }
            action={
              canWrite ? (
                <Button variant="primary" size="sm" onClick={() => openNewModal()}>
                  <Plus size={14} /> Add task
                </Button>
              ) : undefined
            }
          />
        </Card>
      ) : (
        <div className="tasks-card-list">
          {filteredTasks.map((task) => {
            const hasDate = Boolean(task.dueDate);
            const isCompleted = task.status === 'completed';
            const overdue = !isCompleted && hasDate && daysUntil(task.dueDate) < 0;
            const soon =
              !isCompleted && hasDate && !overdue && daysUntil(task.dueDate) <= 10;
            const isHigh = task.priority === 'high';
            const assignee = task.assigneeMemberUid
              ? memberByUid.get(task.assigneeMemberUid)
              : undefined;
            const linkedLabel = resolveLinkedLabel(task);
            const comments = task.comments ?? [];
            const latestComment =
              comments.length > 0 ? comments[comments.length - 1] : null;

            return (
              <button
                key={task.id}
                type="button"
                className={`task-item-card is-interactive ${
                  isCompleted ? 'is-done' : ''
                } ${overdue ? 'is-overdue' : ''} ${isHigh ? 'is-high' : ''}`.trim()}
                onClick={() => onNavigate({ page: 'tasks', id: task.id })}
              >
                <div className="task-item-top">
                  <div className="task-item-body">
                    <div className="task-item-title-row">
                      <span className="task-item-title">{task.title}</span>
                      {isHigh && !isCompleted ? (
                        <Badge tone="danger">
                          <Flag size={10} /> High
                        </Badge>
                      ) : null}
                    </div>

                    {task.notes ? (
                      <p className="task-item-notes truncate">{task.notes}</p>
                    ) : null}

                    <div className="task-item-meta">
                      <Badge tone="neutral">
                        {REMINDER_TYPE_LABELS[task.type] ?? task.type}
                      </Badge>

                      {isCompleted ? (
                        <Badge tone="active">
                          Done {formatDate(task.completedAt)}
                        </Badge>
                      ) : hasDate ? (
                        <Badge tone={overdue ? 'danger' : soon ? 'warn' : 'neutral'}>
                          <Calendar size={10} /> ETA {formatDate(task.dueDate)} ·{' '}
                          {formatDueCountdown(task.dueDate)}
                        </Badge>
                      ) : (
                        <Badge tone="stale">No ETA</Badge>
                      )}

                      {task.recurrence !== 'once' ? (
                        <span className="flex-row" style={{ gap: 4 }}>
                          <Repeat size={11} aria-hidden="true" />
                          {REMINDER_RECURRENCE_LABELS[task.recurrence]}
                        </span>
                      ) : null}

                      {assignee ? (
                        <span className="task-assignee-pill">
                          <span className="task-assignee-dot" aria-hidden="true">
                            {getInitials(assignee.displayName)}
                          </span>
                          {assignee.displayName.split(/\s+/)[0]}
                        </span>
                      ) : null}

                      {linkedLabel ? (
                        <span className="task-linked-pill">
                          <Link2 size={11} aria-hidden="true" />
                          {linkedLabel}
                        </span>
                      ) : null}

                      {comments.length > 0 ? (
                        <span className="task-updates-pill">
                          <MessageSquare size={11} aria-hidden="true" />
                          {comments.length}{' '}
                          {comments.length === 1 ? 'update' : 'updates'}
                        </span>
                      ) : null}
                    </div>

                    {latestComment ? (
                      <div className="task-latest-comment-strip">
                        <span className="task-latest-comment-label">
                          {latestComment.kind === 'activity' ? 'Auto:' : 'Latest:'}
                        </span>
                        <span className="task-latest-comment-text truncate">
                          {latestComment.text.replace(/\n+/g, ' ')}
                        </span>
                        <span className="task-latest-comment-meta">
                          {latestComment.createdBy.split(/\s+/)[0]} ·{' '}
                          {formatQuoteAge(latestComment.createdAt)}
                        </span>
                      </div>
                    ) : null}
                  </div>

                  <ChevronRight size={17} className="task-card-arrow" aria-hidden="true" />
                </div>
              </button>
            );
          })}
        </div>
      )}

      {modalOpen ? (
        <TaskFormModal
          open={modalOpen}
          onClose={() => {
            setModalOpen(false);
            setTaskPreset(undefined);
          }}
          preset={taskPreset}
          onSaved={(id) => onNavigate({ page: 'tasks', id })}
        />
      ) : null}

      {analyzeOpen ? (
        <TaskAnalyzeModal
          open={analyzeOpen}
          onClose={() => setAnalyzeOpen(false)}
          analysis={analysis}
          onCreated={(count) => {
            setStatusTab('open');
            setAnalyzeToast(
              `Created ${count} ${count === 1 ? 'task' : 'tasks'} from loans & insurance analysis.`
            );
          }}
        />
      ) : null}
    </div>
  );
}
