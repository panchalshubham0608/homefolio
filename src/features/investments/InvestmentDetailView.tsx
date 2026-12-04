import { useMemo, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  ChevronRight,
  Edit3,
  FolderLock,
  Plus,
  Trash2,
} from 'lucide-react';
import { useHousehold } from '../../context/HouseholdContext';
import {
  ASSET_CLASS_LABELS,
  CONTRIBUTION_FREQ_LABELS,
} from '../../data/labels';
import type { AppRoute, Investment, InvestmentSnapshot } from '../../types/finance';
import {
  formatDate,
  formatINR,
  formatMonthYear,
  formatPercent,
  formatRelativeAge,
  formatSignedINR,
  isStaleDate,
} from '../../utils/format';
import { Badge, OwnerChip } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card, CardHeader } from '../../components/ui/Card';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { MaskedField } from '../../components/ui/MaskedField';
import { NoticeBanner } from '../../components/ui/NoticeBanner';
import { InvestmentFormDrawer } from './InvestmentFormDrawer';
import { SnapshotModal } from './SnapshotModal';
import './InvestmentDetailView.css';

interface InvestmentDetailViewProps {
  investment: Investment;
  onNavigate: (route: AppRoute) => void;
}

function SnapshotTrendChart({ snapshots }: { snapshots: InvestmentSnapshot[] }) {
  const ordered = [...snapshots].sort((a, b) => a.date.localeCompare(b.date));
  if (ordered.length < 2) return null;

  const width = 560;
  const height = 165;
  const padX = 24;
  const padY = 18;
  const values: number[] = [];
  for (const s of ordered) {
    values.push(s.currentValue);
    if (s.investedAmount !== null) values.push(s.investedAmount);
  }
  const minVal = Math.min(...values) * 0.92;
  const maxVal = Math.max(...values) * 1.05 || 1;
  const range = maxVal - minVal || 1;

  const toX = (idx: number) =>
    padX + (idx / (ordered.length - 1)) * (width - padX * 2);
  const toY = (val: number) =>
    height - padY - ((val - minVal) / range) * (height - padY * 2);

  const valPoints = ordered.map((s, i) => `${toX(i).toFixed(1)},${toY(s.currentValue).toFixed(1)}`);
  const areaPath = `M ${toX(0).toFixed(1)},${height - padY} L ${valPoints.join(' L ')} L ${toX(ordered.length - 1).toFixed(1)},${height - padY} Z`;

  const investedCoords = ordered
    .map((s, i) => (s.investedAmount !== null ? { x: toX(i), y: toY(s.investedAmount) } : null))
    .filter((pt): pt is { x: number; y: number } => pt !== null);

  return (
    <div className="snapshot-chart-wrap">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="snapshot-chart-svg"
        role="img"
        aria-label="Historical valuation snapshot trend"
      >
        <title>Recorded valuation snapshot trend over time</title>
        <line
          x1={padX}
          y1={height - padY}
          x2={width - padX}
          y2={height - padY}
          stroke="#e6e3da"
          strokeWidth="1"
        />
        <line
          x1={padX}
          y1={padY}
          x2={width - padX}
          y2={padY}
          stroke="#efede6"
          strokeDasharray="4 4"
          strokeWidth="1"
        />
        <path d={areaPath} fill="rgba(15, 92, 77, 0.1)" />
        {investedCoords.length >= 2 ? (
          <polyline
            fill="none"
            stroke="#8a9691"
            strokeWidth="2"
            strokeDasharray="5 4"
            points={investedCoords.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')}
          />
        ) : null}
        <polyline
          fill="none"
          stroke="#0F5C4D"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          points={valPoints.join(' ')}
        />
        {ordered.map((s, i) => (
          <circle
            key={s.id}
            cx={toX(i)}
            cy={toY(s.currentValue)}
            r="4"
            fill="#0F5C4D"
            stroke="#ffffff"
            strokeWidth="2"
          />
        ))}
      </svg>
      <div className="flex-between" style={{ fontSize: '0.73rem', color: 'var(--ink-muted)' }}>
        <span>{formatMonthYear(ordered[0].date)}</span>
        <span>{formatMonthYear(ordered[ordered.length - 1].date)}</span>
      </div>
      <div className="snapshot-chart-legend">
        <span>
          <span className="legend-swatch" style={{ background: '#0F5C4D' }} />
          Recorded value
        </span>
        {investedCoords.length >= 2 ? (
          <span>
            <span
              className="legend-swatch"
              style={{ borderTop: '2px dashed #8a9691', height: 0 }}
            />
            Invested amount
          </span>
        ) : null}
      </div>
    </div>
  );
}

export function InvestmentDetailView({
  investment,
  onNavigate,
}: InvestmentDetailViewProps) {
  const {
    workspace,
    canWrite,
    getOwnerLabel,
    toggleArchiveInvestment,
    deleteInvestment,
  } = useHousehold();
  const [editOpen, setEditOpen] = useState(false);
  const [snapOpen, setSnapOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);

  const owner = getOwnerLabel(investment.ownerLabelId);
  const stale =
    investment.status === 'active' &&
    isStaleDate(investment.valuationDate, workspace.household.settings.staleThresholdDays);

  const snapshots = useMemo(
    () =>
      workspace.investmentSnapshots
        .filter((s) => s.investmentId === investment.id)
        .sort((a, b) => b.date.localeCompare(a.date)),
    [workspace.investmentSnapshots, investment.id]
  );

  const linkedDocs = useMemo(
    () =>
      workspace.documents.filter((d) =>
        d.links.some((lnk) => lnk.entityType === 'investment' && lnk.entityId === investment.id)
      ),
    [workspace.documents, investment.id]
  );

  const gainLoss =
    investment.investedAmount !== null
      ? investment.currentValue - investment.investedAmount
      : null;
  const gainPct =
    gainLoss !== null && investment.investedAmount && investment.investedAmount > 0
      ? (gainLoss / investment.investedAmount) * 100
      : null;

  return (
    <div className="stack-lg">
      <button
        type="button"
        className="back-btn"
        onClick={() => onNavigate({ page: 'investments' })}
      >
        <ArrowLeft size={16} /> Back to Investments
      </button>

      <div className="page-header">
        <div className="stack-xs">
          <div className="flex-row flex-wrap">
            <Badge tone="neutral">{ASSET_CLASS_LABELS[investment.assetClass]}</Badge>
            <OwnerChip owner={owner} />
            {investment.goalTag ? <Badge tone="goal">{investment.goalTag}</Badge> : null}
            {investment.status === 'archived' ? (
              <Badge tone="stale">Archived</Badge>
            ) : stale ? (
              <Badge tone="stale">Stale data</Badge>
            ) : (
              <Badge tone="active">Active</Badge>
            )}
          </div>
          <h1 className="page-title">{investment.name}</h1>
          <div className="flex-row flex-wrap text-muted" style={{ fontSize: '0.84rem' }}>
            <span>{investment.provider}</span>
            <span>·</span>
            <MaskedField value={investment.accountFolio} label="folio or account reference" />
          </div>
        </div>

        {canWrite ? (
          <div className="page-actions">
            <Button variant="primary" size="sm" onClick={() => setSnapOpen(true)}>
              <Plus size={14} /> Add valuation snapshot
            </Button>
            <Button variant="secondary" size="sm" onClick={() => setEditOpen(true)}>
              <Edit3 size={14} /> Edit
            </Button>
          </div>
        ) : null}
      </div>

      <NoticeBanner tone="subtle">
        Valuation shown is from your latest manual snapshot on{' '}
        <strong>{formatDate(investment.valuationDate)}</strong> (
        {formatRelativeAge(investment.valuationDate)} · Source:{' '}
        {investment.valuationSource}). This is not a live market price.
      </NoticeBanner>

      <div className="grid-detail">
        <div className="stack-lg">
          <Card padded className="stack-md">
            <div className="flex-between flex-wrap">
              <div>
                <div className="meta-item-label">Latest recorded value</div>
                <div className="inv-hero-value">{formatINR(investment.currentValue)}</div>
                <div className="text-muted" style={{ fontSize: '0.79rem', marginTop: 3 }}>
                  As of {formatDate(investment.valuationDate)}
                </div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div className="meta-item-label">Absolute gain / loss</div>
                {gainLoss !== null ? (
                  <>
                    <div
                      className={`tabular-nums ${gainLoss >= 0 ? 'text-positive' : 'text-danger'}`}
                      style={{ fontSize: '1.22rem', fontWeight: 700 }}
                    >
                      {formatSignedINR(gainLoss)}
                    </div>
                    <div className="text-muted tabular-nums" style={{ fontSize: '0.76rem' }}>
                      {gainPct !== null ? `${formatPercent(gainPct)} vs invested ` : 'Invested '}
                      {formatINR(investment.investedAmount!)}
                    </div>
                  </>
                ) : (
                  <div className="text-muted" style={{ fontSize: '0.85rem' }}>
                    Cost basis not recorded
                  </div>
                )}
              </div>
            </div>

            <SnapshotTrendChart snapshots={snapshots} />

            <div className="meta-grid" style={{ paddingTop: 10, borderTop: '1px solid var(--border-subtle)' }}>
              <div>
                <div className="meta-item-label">Contribution / SIP</div>
                <div className="meta-item-value tabular-nums">
                  {investment.contributionAmount
                    ? `${formatINR(investment.contributionAmount)} · ${CONTRIBUTION_FREQ_LABELS[investment.contributionFrequency]}`
                    : CONTRIBUTION_FREQ_LABELS[investment.contributionFrequency]}
                </div>
              </div>
              {investment.units !== undefined ? (
                <div>
                  <div className="meta-item-label">Units / quantity</div>
                  <div className="meta-item-value tabular-nums">
                    {investment.units.toLocaleString('en-IN')}
                  </div>
                </div>
              ) : null}
              {investment.interestRate !== undefined ? (
                <div>
                  <div className="meta-item-label">Recorded rate</div>
                  <div className="meta-item-value tabular-nums">
                    {investment.interestRate}% p.a.
                  </div>
                </div>
              ) : null}
              {investment.maturityDate ? (
                <div>
                  <div className="meta-item-label">Maturity date</div>
                  <div className="meta-item-value">{formatDate(investment.maturityDate)}</div>
                </div>
              ) : null}
              <div>
                <div className="meta-item-label">Nominee notes</div>
                <div className="meta-item-value">
                  {investment.nomineeNotes || 'Not recorded'}
                </div>
              </div>
            </div>

            {investment.notes ? (
              <div style={{ paddingTop: 10, borderTop: '1px solid var(--border-subtle)' }}>
                <div className="meta-item-label">Notes</div>
                <p className="text-secondary" style={{ fontSize: '0.86rem', whiteSpace: 'pre-line' }}>
                  {investment.notes}
                </p>
              </div>
            ) : null}
          </Card>

          {/* Valuation Snapshot History */}
          <Card>
            <CardHeader
              title={`Valuation snapshot history (${snapshots.length})`}
              subtitle="Dated entries retained over time"
            />
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th className="text-right">Invested</th>
                    <th className="text-right">Value</th>
                    <th className="text-right">Units</th>
                    <th>Source &amp; notes</th>
                  </tr>
                </thead>
                <tbody>
                  {snapshots.map((snap) => (
                    <tr key={snap.id}>
                      <td style={{ whiteSpace: 'nowrap', fontWeight: 550 }}>
                        {formatDate(snap.date)}
                      </td>
                      <td className="text-right tabular-nums text-secondary">
                        {snap.investedAmount !== null ? formatINR(snap.investedAmount) : '—'}
                      </td>
                      <td className="text-right tabular-nums" style={{ fontWeight: 650 }}>
                        {formatINR(snap.currentValue)}
                      </td>
                      <td className="text-right tabular-nums text-muted">
                        {snap.units !== undefined ? snap.units.toLocaleString('en-IN') : '—'}
                      </td>
                      <td>
                        <div style={{ fontSize: '0.81rem' }}>{snap.source}</div>
                        <div className="text-muted" style={{ fontSize: '0.73rem' }}>
                          {snap.notes ? `${snap.notes} · ` : ''}by {snap.createdBy}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>

        {/* Right column */}
        <div className="stack-lg">
          <Card padded className="stack-sm">
            <div className="meta-item-label">Where to get official statements</div>
            <p className="text-secondary" style={{ fontSize: '0.86rem' }}>
              {investment.statementLocation ||
                'Add instructions via Edit so family members know how to obtain official statements.'}
            </p>
          </Card>

          <Card>
            <CardHeader
              title="Linked Google Drive documents"
              subtitle="CAS statements, FD advice & passbook scans"
              action={
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => onNavigate({ page: 'documents' })}
                >
                  Open Vault
                </Button>
              }
            />
            <div className="card-pad stack-sm">
              {linkedDocs.length === 0 ? (
                <p className="text-muted" style={{ fontSize: '0.84rem' }}>
                  No documents linked yet.
                </p>
              ) : (
                linkedDocs.map((doc) => (
                  <button
                    key={doc.id}
                    type="button"
                    className="inv-doc-btn"
                    onClick={() => onNavigate({ page: 'documents' })}
                  >
                    <div className="flex-row" style={{ minWidth: 0 }}>
                      <FolderLock size={16} className="text-muted" style={{ flexShrink: 0 }} />
                      <div style={{ minWidth: 0 }}>
                        <div className="truncate" style={{ fontWeight: 550, fontSize: '0.85rem' }}>
                          {doc.title}
                        </div>
                        <div className="text-muted truncate" style={{ fontSize: '0.74rem' }}>
                          {doc.driveFolder}/{doc.fileName}
                        </div>
                      </div>
                    </div>
                    <ChevronRight size={15} className="text-muted" />
                  </button>
                ))
              )}
            </div>
          </Card>

          <Card padded className="stack-sm">
            <div className="meta-item-label">Audit metadata</div>
            <div className="text-secondary" style={{ fontSize: '0.79rem' }}>
              Created {formatDate(investment.createdAt)} by {investment.createdBy}
              <br />
              Updated {formatDate(investment.updatedAt)} by {investment.updatedBy}
            </div>
            {canWrite ? (
              <div className="flex-row flex-wrap" style={{ paddingTop: 6 }}>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => toggleArchiveInvestment(investment.id)}
                >
                  {investment.status === 'active' ? (
                    <>
                      <Archive size={14} /> Archive
                    </>
                  ) : (
                    <>
                      <ArchiveRestore size={14} /> Restore
                    </>
                  )}
                </Button>
                <Button
                  variant="danger-soft"
                  size="sm"
                  onClick={() => setDeleteOpen(true)}
                >
                  <Trash2 size={14} /> Delete
                </Button>
              </div>
            ) : null}
          </Card>
        </div>
      </div>

      {editOpen ? (
        <InvestmentFormDrawer
          open={editOpen}
          onClose={() => setEditOpen(false)}
          editingInvestment={investment}
        />
      ) : null}

      {snapOpen ? (
        <SnapshotModal
          open={snapOpen}
          onClose={() => setSnapOpen(false)}
          investment={investment}
        />
      ) : null}

      <ConfirmDialog
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        onConfirm={() => {
          deleteInvestment(investment.id);
          onNavigate({ page: 'investments' });
        }}
        title={`Delete "${investment.name}"?`}
        description="This permanently removes this holding and all its historical valuation snapshots."
        confirmLabel="Delete permanently"
      />
    </div>
  );
}
