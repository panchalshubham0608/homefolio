import { useMemo, useState } from 'react';
import { Plus, Search, TrendingUp } from 'lucide-react';
import { useHousehold } from '../../context/HouseholdContext';
import { ASSET_CLASS_COLORS, ASSET_CLASS_LABELS } from '../../data/labels';
import type { AppRoute, AssetClass } from '../../types/finance';
import {
  formatDate,
  formatINR,
  formatPercent,
  formatRelativeAge,
  formatSignedINR,
  isStaleDate,
} from '../../utils/format';
import { Badge, OwnerChip } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card, StatTile } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { MaskedField } from '../../components/ui/MaskedField';
import { NoticeBanner } from '../../components/ui/NoticeBanner';
import { InvestmentDetailView } from './InvestmentDetailView';
import { InvestmentFormDrawer } from './InvestmentFormDrawer';
import './InvestmentsView.css';

interface InvestmentsViewProps {
  selectedId?: string;
  onNavigate: (route: AppRoute) => void;
}

export function InvestmentsView({ selectedId, onNavigate }: InvestmentsViewProps) {
  const { workspace, canWrite, getOwnerLabel } = useHousehold();
  const [search, setSearch] = useState('');
  const [classFilter, setClassFilter] = useState<AssetClass | 'all'>('all');
  const [ownerFilter, setOwnerFilter] = useState<string>('all');
  const [staleOnly, setStaleOnly] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);

  const selectedInvestment = selectedId
    ? workspace.investments.find((i) => i.id === selectedId)
    : undefined;

  const { staleThresholdDays, compactIndianNumbers } = workspace.household.settings;

  const summary = useMemo(() => {
    const active = workspace.investments.filter((i) => i.status === 'active');
    const totalCurrent = active.reduce((s, i) => s + i.currentValue, 0);
    const comparable = active.filter((i) => i.investedAmount !== null);
    const totalInvested = comparable.reduce((s, i) => s + (i.investedAmount ?? 0), 0);
    const comparableCurrent = comparable.reduce((s, i) => s + i.currentValue, 0);
    const gainLoss = comparable.length > 0 ? comparableCurrent - totalInvested : null;
    const gainPct =
      gainLoss !== null && totalInvested > 0 ? (gainLoss / totalInvested) * 100 : null;
    const missingCost = active.length - comparable.length;
    const latestDate = active
      .map((i) => i.valuationDate)
      .sort((a, b) => b.localeCompare(a))[0];
    const staleCount = active.filter((i) =>
      isStaleDate(i.valuationDate, staleThresholdDays)
    ).length;

    const byClass = new Map<AssetClass, number>();
    for (const inv of active) {
      byClass.set(inv.assetClass, (byClass.get(inv.assetClass) ?? 0) + inv.currentValue);
    }
    const allocation = Array.from(byClass.entries())
      .map(([assetClass, value]) => ({
        assetClass,
        value,
        pct: totalCurrent > 0 ? (value / totalCurrent) * 100 : 0,
      }))
      .sort((a, b) => b.value - a.value);

    return {
      totalCurrent,
      totalInvested,
      gainLoss,
      gainPct,
      missingCost,
      latestDate,
      staleCount,
      allocation,
    };
  }, [workspace.investments, staleThresholdDays]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return workspace.investments.filter((inv) => {
      if (inv.status === 'archived') return false;
      if (classFilter !== 'all' && inv.assetClass !== classFilter) return false;
      if (ownerFilter !== 'all' && inv.ownerLabelId !== ownerFilter) return false;
      if (staleOnly && !isStaleDate(inv.valuationDate, staleThresholdDays)) return false;
      if (
        q &&
        !inv.name.toLowerCase().includes(q) &&
        !inv.provider.toLowerCase().includes(q) &&
        !(inv.goalTag ?? '').toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [workspace.investments, classFilter, ownerFilter, staleOnly, search, staleThresholdDays]);

  if (selectedInvestment) {
    return (
      <InvestmentDetailView investment={selectedInvestment} onNavigate={onNavigate} />
    );
  }

  return (
    <div className="stack-lg">
      <div className="page-header">
        <div>
          <h1 className="page-title">Investments</h1>
          <p className="page-desc">
            Consolidated manual asset register across family members with dated valuation
            snapshots.
          </p>
        </div>
        {canWrite ? (
          <Button variant="primary" onClick={() => setDrawerOpen(true)}>
            <Plus size={16} /> Add holding
          </Button>
        ) : null}
      </div>

      <NoticeBanner tone="subtle">
        Values reflect your latest recorded valuation snapshots —{' '}
        <strong>not live market prices or brokerage feeds</strong>. Insurance sum assured
        is never combined into investment totals.
      </NoticeBanner>

      <div className="grid-summary-strip">
        <StatTile
          label="Total recorded value"
          value={formatINR(summary.totalCurrent, compactIndianNumbers)}
          sub={`${workspace.investments.filter((i) => i.status === 'active').length} active holdings`}
        />
        <StatTile
          label="Recorded invested"
          value={formatINR(summary.totalInvested, compactIndianNumbers)}
          sub={
            summary.missingCost > 0
              ? `${summary.missingCost} holding missing cost basis`
              : 'All holdings include cost basis'
          }
        />
        <StatTile
          label="Absolute gain / loss"
          value={
            summary.gainLoss !== null
              ? formatSignedINR(summary.gainLoss, compactIndianNumbers)
              : '—'
          }
          tone={
            summary.gainLoss === null
              ? undefined
              : summary.gainLoss >= 0
                ? 'positive'
                : 'danger'
          }
          sub={
            summary.gainPct !== null
              ? `${formatPercent(summary.gainPct)} on comparable holdings`
              : 'Add cost basis to compute'
          }
        />
        <StatTile
          label="Latest valuation"
          value={summary.latestDate ? formatDate(summary.latestDate) : '—'}
          tone={summary.staleCount > 0 ? 'warn' : undefined}
          sub={
            summary.staleCount > 0
              ? `${summary.staleCount} stale (> ${staleThresholdDays}d)`
              : 'All snapshots fresh'
          }
        />
      </div>

      {/* Asset allocation bar */}
      {summary.allocation.length > 0 ? (
        <Card padded="sm">
          <div className="inv-alloc-bar" aria-label="Portfolio asset class mix">
            {summary.allocation.map((seg) => (
              <div
                key={seg.assetClass}
                className="inv-alloc-seg"
                style={{
                  width: `${Math.max(seg.pct, 1.5)}%`,
                  backgroundColor: ASSET_CLASS_COLORS[seg.assetClass],
                }}
                title={`${ASSET_CLASS_LABELS[seg.assetClass]}: ${formatINR(seg.value)}`}
              />
            ))}
          </div>
          <div className="inv-alloc-chips">
            {summary.allocation.map((seg) => (
              <span key={seg.assetClass} className="inv-alloc-chip">
                <span
                  className="inv-alloc-dot"
                  style={{ backgroundColor: ASSET_CLASS_COLORS[seg.assetClass] }}
                />
                <span>{ASSET_CLASS_LABELS[seg.assetClass]}</span>
                <strong className="tabular-nums">{formatPercent(seg.pct, 1)}</strong>
              </span>
            ))}
          </div>
        </Card>
      ) : null}

      <div className="toolbar">
        <div className="search-input-wrap">
          <Search size={15} />
          <input
            type="search"
            placeholder="Search fund, platform, or goal..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Filter investments"
          />
        </div>

        <div className="filter-row">
          <button
            type="button"
            className={`chip ${classFilter === 'all' ? 'active' : ''}`.trim()}
            onClick={() => setClassFilter('all')}
          >
            All classes
          </button>
          {summary.allocation.map((seg) => (
            <button
              key={seg.assetClass}
              type="button"
              className={`chip ${classFilter === seg.assetClass ? 'active' : ''}`.trim()}
              onClick={() => setClassFilter(seg.assetClass)}
            >
              {ASSET_CLASS_LABELS[seg.assetClass]}
            </button>
          ))}
          {summary.staleCount > 0 ? (
            <button
              type="button"
              className={`chip ${staleOnly ? 'active' : ''}`.trim()}
              onClick={() => setStaleOnly((prev) => !prev)}
            >
              Stale only ({summary.staleCount})
            </button>
          ) : null}
        </div>
      </div>

      <div className="filter-row">
        <span className="text-muted" style={{ fontSize: '0.76rem', marginRight: 2 }}>
          Owner:
        </span>
        <button
          type="button"
          className={`chip ${ownerFilter === 'all' ? 'active' : ''}`.trim()}
          onClick={() => setOwnerFilter('all')}
        >
          All
        </button>
        {workspace.ownerLabels.map((o) => (
          <button
            key={o.id}
            type="button"
            className={`chip ${ownerFilter === o.id ? 'active' : ''}`.trim()}
            onClick={() => setOwnerFilter(o.id)}
          >
            {o.name}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <Card>
          <EmptyState
            icon={<TrendingUp size={22} />}
            title="No investments to show"
            description={
              workspace.investments.length === 0
                ? 'Start recording mutual funds, EPF, PPF, SSY, NPS, fixed deposits, or gold with dated snapshots.'
                : 'Try adjusting your search or filter selections.'
            }
            action={
              canWrite && workspace.investments.length === 0 ? (
                <Button variant="primary" onClick={() => setDrawerOpen(true)}>
                  <Plus size={15} /> Add first holding
                </Button>
              ) : undefined
            }
          />
        </Card>
      ) : (
        <>
          {/* Desktop Table */}
          <Card className="inv-desktop-table">
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Instrument &amp; platform</th>
                    <th>Owner / Goal</th>
                    <th className="text-right">Invested</th>
                    <th className="text-right">Current value</th>
                    <th className="text-right">Gain / Loss</th>
                    <th>Valuation date</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((inv) => {
                    const owner = getOwnerLabel(inv.ownerLabelId);
                    const stale = isStaleDate(inv.valuationDate, staleThresholdDays);
                    const gl =
                      inv.investedAmount !== null
                        ? inv.currentValue - inv.investedAmount
                        : null;
                    const pct =
                      gl !== null && inv.investedAmount && inv.investedAmount > 0
                        ? (gl / inv.investedAmount) * 100
                        : null;
                    return (
                      <tr
                        key={inv.id}
                        className="clickable"
                        onClick={() => onNavigate({ page: 'investments', id: inv.id })}
                      >
                        <td>
                          <div style={{ fontWeight: 600 }}>{inv.name}</div>
                          <div className="flex-row flex-wrap text-muted" style={{ fontSize: '0.75rem', marginTop: 3 }}>
                            <span>{ASSET_CLASS_LABELS[inv.assetClass]}</span>
                            <span>·</span>
                            <span>{inv.provider}</span>
                            <MaskedField value={inv.accountFolio} label="folio" />
                          </div>
                        </td>
                        <td>
                          <div className="flex-row flex-wrap">
                            <OwnerChip owner={owner} />
                            {inv.goalTag ? <Badge tone="goal">{inv.goalTag}</Badge> : null}
                          </div>
                        </td>
                        <td className="text-right tabular-nums text-secondary">
                          {inv.investedAmount !== null
                            ? formatINR(inv.investedAmount, compactIndianNumbers)
                            : '—'}
                        </td>
                        <td className="text-right tabular-nums" style={{ fontWeight: 700 }}>
                          {formatINR(inv.currentValue, compactIndianNumbers)}
                        </td>
                        <td className="text-right tabular-nums">
                          {gl !== null ? (
                            <span
                              className={gl >= 0 ? 'text-positive' : 'text-danger'}
                              style={{ fontWeight: 600 }}
                            >
                              {formatSignedINR(gl, true)}
                              {pct !== null ? (
                                <span style={{ display: 'block', fontSize: '0.72rem', fontWeight: 500 }}>
                                  {formatPercent(pct)}
                                </span>
                              ) : null}
                            </span>
                          ) : (
                            <span className="text-muted">—</span>
                          )}
                        </td>
                        <td>
                          <div style={{ fontSize: '0.82rem', fontWeight: 550 }}>
                            {formatDate(inv.valuationDate)}
                          </div>
                          <div style={{ marginTop: 2 }}>
                            {stale ? (
                              <Badge tone="stale">Stale · {formatRelativeAge(inv.valuationDate)}</Badge>
                            ) : (
                              <span className="text-muted" style={{ fontSize: '0.73rem' }}>
                                {formatRelativeAge(inv.valuationDate)}
                              </span>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>

          {/* Mobile Card List */}
          <div className="inv-mobile-list">
            {filtered.map((inv) => {
              const owner = getOwnerLabel(inv.ownerLabelId);
              const stale = isStaleDate(inv.valuationDate, staleThresholdDays);
              const gl =
                inv.investedAmount !== null ? inv.currentValue - inv.investedAmount : null;
              return (
                <Card
                  key={inv.id}
                  interactive
                  className="inv-mobile-card"
                  onClick={() => onNavigate({ page: 'investments', id: inv.id })}
                >
                  <div className="flex-row flex-wrap">
                    <Badge tone="neutral">{ASSET_CLASS_LABELS[inv.assetClass]}</Badge>
                    <OwnerChip owner={owner} />
                    {stale ? <Badge tone="stale">Stale data</Badge> : null}
                  </div>
                  <div>
                    <div style={{ fontWeight: 650, fontSize: '0.94rem' }}>{inv.name}</div>
                    <div className="text-muted" style={{ fontSize: '0.76rem' }}>
                      {inv.provider}
                    </div>
                  </div>
                  <div className="flex-between">
                    <div>
                      <div className="tabular-nums" style={{ fontWeight: 750, fontSize: '1.1rem' }}>
                        {formatINR(inv.currentValue, compactIndianNumbers)}
                      </div>
                      <div className="text-muted" style={{ fontSize: '0.72rem' }}>
                        Valued {formatDate(inv.valuationDate)}
                      </div>
                    </div>
                    {gl !== null ? (
                      <div
                        className={`tabular-nums ${gl >= 0 ? 'text-positive' : 'text-danger'}`}
                        style={{ fontWeight: 650, fontSize: '0.85rem' }}
                      >
                        {formatSignedINR(gl, true)}
                      </div>
                    ) : (
                      <span className="text-muted" style={{ fontSize: '0.74rem' }}>
                        No cost basis
                      </span>
                    )}
                  </div>
                </Card>
              );
            })}
          </div>
        </>
      )}

      {drawerOpen ? (
        <InvestmentFormDrawer
          open={drawerOpen}
          onClose={() => setDrawerOpen(false)}
          onSaved={(id) => onNavigate({ page: 'investments', id })}
        />
      ) : null}
    </div>
  );
}
