import { useMemo, useState } from 'react';
import {
  Calendar,
  Check,
  CheckCircle2,
  Flag,
  Landmark,
  Shield,
} from 'lucide-react';
import { useHousehold } from '../../context/HouseholdContext';
import { TASK_PRIORITY_LABELS } from '../../data/labels';
import { formatDate } from '../../utils/format';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import type { HouseholdAnalysisResult } from './taskAnalyzer';
import './TaskAnalyzeModal.css';

interface TaskAnalyzeModalProps {
  open: boolean;
  onClose: () => void;
  analysis: HouseholdAnalysisResult;
  onCreated: (count: number) => void;
}

export function TaskAnalyzeModal({
  open,
  onClose,
  analysis,
  onCreated,
}: TaskAnalyzeModalProps) {
  const { addReminders } = useHousehold();
  const [sourceFilter, setSourceFilter] = useState<'all' | 'loan' | 'insurance'>('all');
  const [deselectedKeys, setDeselectedKeys] = useState<Set<string>>(() => new Set());

  const { suggestions, scannedLoansCount, scannedPoliciesCount, alreadyTrackedCount } =
    analysis;

  const loanCount = useMemo(
    () => suggestions.filter((s) => s.source === 'loan').length,
    [suggestions]
  );
  const insuranceCount = useMemo(
    () => suggestions.filter((s) => s.source === 'insurance').length,
    [suggestions]
  );

  const visibleSuggestions = useMemo(
    () =>
      sourceFilter === 'all'
        ? suggestions
        : suggestions.filter((s) => s.source === sourceFilter),
    [suggestions, sourceFilter]
  );

  const selectedSuggestions = useMemo(
    () => suggestions.filter((s) => !deselectedKeys.has(s.key)),
    [suggestions, deselectedKeys]
  );

  const visibleSelectedCount = useMemo(
    () => visibleSuggestions.filter((s) => !deselectedKeys.has(s.key)).length,
    [visibleSuggestions, deselectedKeys]
  );

  const allVisibleSelected =
    visibleSuggestions.length > 0 &&
    visibleSelectedCount === visibleSuggestions.length;

  const toggleKey = (key: string) => {
    setDeselectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });
  };

  const toggleAllVisible = () => {
    setDeselectedKeys((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        for (const s of visibleSuggestions) next.add(s.key);
      } else {
        for (const s of visibleSuggestions) next.delete(s.key);
      }
      return next;
    });
  };

  const handleConfirmCreate = () => {
    if (selectedSuggestions.length === 0) return;
    const created = addReminders(selectedSuggestions.map((s) => s.task));
    onCreated(created.length);
    onClose();
  };

  const subtitle = `Scanned ${scannedLoansCount} active ${
    scannedLoansCount === 1 ? 'loan' : 'loans'
  } and ${scannedPoliciesCount} active ${
    scannedPoliciesCount === 1 ? 'policy' : 'policies'
  } for missing documents, nominees, renewals, and review items`;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Analyze Loans & Insurance"
      subtitle={subtitle}
      size="lg"
      footer={
        suggestions.length === 0 ? (
          <Button variant="primary" onClick={onClose}>
            Done
          </Button>
        ) : (
          <>
            <Button variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button
              variant="primary"
              disabled={selectedSuggestions.length === 0}
              onClick={handleConfirmCreate}
            >
              Confirm &amp; Create {selectedSuggestions.length}{' '}
              {selectedSuggestions.length === 1 ? 'Task' : 'Tasks'}
            </Button>
          </>
        )
      }
    >
      {suggestions.length === 0 ? (
        <div className="analyze-empty-state">
          <span className="analyze-empty-icon" aria-hidden="true">
            <CheckCircle2 size={26} />
          </span>
          <h3 className="analyze-empty-title">Everything looks covered</h3>
          <p className="analyze-empty-desc">
            {scannedLoansCount === 0 && scannedPoliciesCount === 0
              ? 'Add your loans or insurance policies first so Homefolio can scan for missing paperwork, nominees, and upcoming renewals.'
              : alreadyTrackedCount > 0
                ? `No new gaps found — ${alreadyTrackedCount} ${
                    alreadyTrackedCount === 1 ? 'known item is' : 'known items are'
                  } already tracked in your open tasks.`
                : 'All active loans and insurance policies have their checklists, nominees, claim contacts, and balances in good shape.'}
          </p>
        </div>
      ) : (
        <div className="stack-md">
          {/* Summary & Filter Controls */}
          <div className="analyze-toolbar">
            <div className="tabs-bar analyze-filter-tabs" role="tablist" aria-label="Filter suggestions">
              <button
                type="button"
                role="tab"
                aria-selected={sourceFilter === 'all'}
                className={`tab-btn ${sourceFilter === 'all' ? 'active' : ''}`.trim()}
                onClick={() => setSourceFilter('all')}
              >
                All ({suggestions.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={sourceFilter === 'loan'}
                className={`tab-btn ${sourceFilter === 'loan' ? 'active' : ''}`.trim()}
                onClick={() => setSourceFilter('loan')}
              >
                Loans ({loanCount})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={sourceFilter === 'insurance'}
                className={`tab-btn ${sourceFilter === 'insurance' ? 'active' : ''}`.trim()}
                onClick={() => setSourceFilter('insurance')}
              >
                Insurance ({insuranceCount})
              </button>
            </div>

            <div className="analyze-select-meta">
              <span className="text-muted tabular-nums" style={{ fontSize: '0.78rem' }}>
                {selectedSuggestions.length} of {suggestions.length} selected
              </span>
              <button
                type="button"
                className="analyze-toggle-all-btn"
                onClick={toggleAllVisible}
              >
                {allVisibleSelected ? 'Clear shown' : 'Select shown'}
              </button>
            </div>
          </div>

          {/* Pre-filled Suggestions Checklist */}
          {visibleSuggestions.length === 0 ? (
            <p className="text-muted" style={{ fontSize: '0.85rem', padding: '12px 2px' }}>
              No new {sourceFilter === 'loan' ? 'loan' : 'insurance'} gaps found.
            </p>
          ) : (
            <div className="analyze-list">
              {visibleSuggestions.map((item) => {
                const checked = !deselectedKeys.has(item.key);
                return (
                  <button
                    key={item.key}
                    type="button"
                    role="checkbox"
                    aria-checked={checked}
                    className={`analyze-item ${checked ? 'is-selected' : ''}`.trim()}
                    onClick={() => toggleKey(item.key)}
                  >
                    <span
                      className={`analyze-checkbox ${checked ? 'is-checked' : ''}`.trim()}
                      aria-hidden="true"
                    >
                      {checked ? <Check size={12} strokeWidth={3} /> : null}
                    </span>

                    <div className="analyze-item-body">
                      <div className="analyze-item-title">{item.task.title}</div>
                      <p className="analyze-item-notes">{item.task.notes}</p>
                      <div className="analyze-item-meta">
                        <Badge tone="neutral">
                          {item.source === 'loan' ? (
                            <Landmark size={10} />
                          ) : (
                            <Shield size={10} />
                          )}{' '}
                          {item.recordName}
                        </Badge>
                        <Badge tone={item.reasonTone}>{item.reasonLabel}</Badge>
                        {item.task.priority === 'high' ? (
                          <Badge tone="danger">
                            <Flag size={10} /> {TASK_PRIORITY_LABELS[item.task.priority]}
                          </Badge>
                        ) : null}
                        <span className="analyze-item-eta">
                          <Calendar size={10} aria-hidden="true" />
                          ETA {formatDate(item.task.dueDate)}
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {alreadyTrackedCount > 0 ? (
            <p className="text-muted" style={{ fontSize: '0.75rem' }}>
              Skipping {alreadyTrackedCount}{' '}
              {alreadyTrackedCount === 1 ? 'gap that already has' : 'gaps that already have'}{' '}
              an open task.
            </p>
          ) : null}
        </div>
      )}
    </Modal>
  );
}
