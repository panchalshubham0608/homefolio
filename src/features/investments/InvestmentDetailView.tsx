import { useMemo, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  ArrowDownRight,
  ArrowLeft,
  ArrowUpRight,
  ChevronRight,
  Edit3,
  FolderLock,
  Layers,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { useHousehold } from '../../context/HouseholdContext';
import { useMarketQuotes } from '../../context/MarketQuotesContext';
import {
  ASSET_CLASS_LABELS,
  CONTRIBUTION_FREQ_LABELS,
  STOCK_EXCHANGE_LABELS,
  STOCK_LOT_TYPE_LABELS,
} from '../../data/labels';
import type {
  AppRoute,
  Investment,
  InvestmentSnapshot,
  StockLot,
} from '../../types/finance';
import {
  formatDate,
  formatINR,
  formatMonthYear,
  formatPercent,
  formatQuoteAge,
  formatRelativeAge,
  formatSharePrice,
  formatShares,
  formatSignedINR,
  formatSignedPercent,
  formatSignedUSD,
  formatUSD,
  isStaleDate,
} from '../../utils/format';
import { resolveStockAccent } from './stockCatalog';
import {
  isLiveStockInvestment,
  resolveInvestmentOwners,
  resolveInvestmentValuation,
} from './stockMath';
import { Badge, MemberOwnersChip, OwnerChip } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card, CardHeader } from '../../components/ui/Card';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { MaskedField } from '../../components/ui/MaskedField';
import { NoticeBanner } from '../../components/ui/NoticeBanner';
import { InvestmentFormDrawer } from './InvestmentFormDrawer';
import { SnapshotModal } from './SnapshotModal';
import { StockFormDrawer } from './StockFormDrawer';
import { StockLotModal } from './StockLotModal';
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

  const valPoints = ordered.map(
    (s, i) => `${toX(i).toFixed(1)},${toY(s.currentValue).toFixed(1)}`
  );
  const areaPath = `M ${toX(0).toFixed(1)},${height - padY} L ${valPoints.join(
    ' L '
  )} L ${toX(ordered.length - 1).toFixed(1)},${height - padY} Z`;

  const investedCoords = ordered
    .map((s, i) =>
      s.investedAmount !== null ? { x: toX(i), y: toY(s.investedAmount) } : null
    )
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
        <path d={areaPath} fill="rgba(13, 148, 136, 0.1)" />
        {investedCoords.length >= 2 ? (
          <polyline
            fill="none"
            stroke="#8a9691"
            strokeWidth="2"
            strokeDasharray="5 4"
            points={investedCoords
              .map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)
              .join(' ')}
          />
        ) : null}
        <polyline
          fill="none"
          stroke="#0d9488"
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
            fill="#0d9488"
            stroke="#ffffff"
            strokeWidth="2"
          />
        ))}
      </svg>
      <div
        className="flex-between"
        style={{ fontSize: '0.73rem', color: 'var(--ink-muted)' }}
      >
        <span>{formatMonthYear(ordered[0].date)}</span>
        <span>{formatMonthYear(ordered[ordered.length - 1].date)}</span>
      </div>
      <div className="snapshot-chart-legend">
        <span>
          <span className="legend-swatch" style={{ background: '#0d9488' }} />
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

function formatMarketStateLabel(state?: string): string | null {
  if (!state) return null;
  switch (state) {
    case 'REGULAR':
      return 'Market Open';
    case 'PRE':
    case 'PREPRE':
      return 'Pre-Market';
    case 'POST':
    case 'POSTPOST':
      return 'After-Hours';
    case 'CLOSED':
      return 'Market Closed';
    default:
      return null;
  }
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
    deleteStockLot,
    convertStockToLotMode,
  } = useHousehold();
  const { quotesBySymbol, usdInrRate, loading: quotesLoading, refreshQuotes } =
    useMarketQuotes();

  const [editOpen, setEditOpen] = useState(false);
  const [snapOpen, setSnapOpen] = useState(false);
  const [lotModalOpen, setLotModalOpen] = useState(false);
  const [editingLot, setEditingLot] = useState<StockLot | undefined>();
  const [lotToDelete, setLotToDelete] = useState<StockLot | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);

  const isStock = isLiveStockInvestment(investment);
  const owner = getOwnerLabel(investment.ownerLabelId);
  const owners = useMemo(
    () => resolveInvestmentOwners(investment, workspace.members),
    [investment, workspace.members]
  );

  const valuation = useMemo(
    () => resolveInvestmentValuation(investment, quotesBySymbol, usdInrRate),
    [investment, quotesBySymbol, usdInrRate]
  );

  const stale =
    !isStock &&
    investment.status === 'active' &&
    isStaleDate(
      investment.valuationDate,
      workspace.household.settings.staleThresholdDays
    );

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
        d.links.some(
          (lnk) => lnk.entityType === 'investment' && lnk.entityId === investment.id
        )
      ),
    [workspace.documents, investment.id]
  );

  const orderedLots = useMemo(() => {
    if (!investment.stock) return [];
    return [...investment.stock.lots].sort((a, b) => b.date.localeCompare(a.date));
  }, [investment.stock]);

  if (isStock) {
    const stock = investment.stock;
    const accent = resolveStockAccent(stock.symbol, stock.exchange);
    const liveQuote = valuation.liveQuote;
    const marketStateLabel = formatMarketStateLabel(liveQuote?.marketState);
    const isGainUp = (valuation.gainLossINR ?? 0) >= 0;
    const isDayUp = (valuation.dayChangePct ?? 0) >= 0;

    const has52W =
      liveQuote?.fiftyTwoWeekLow != null &&
      liveQuote?.fiftyTwoWeekHigh != null &&
      liveQuote.fiftyTwoWeekHigh > liveQuote.fiftyTwoWeekLow &&
      valuation.unitPriceNative !== null;
    const rangePct = has52W
      ? Math.max(
          0,
          Math.min(
            100,
            ((valuation.unitPriceNative! - liveQuote!.fiftyTwoWeekLow!) /
              (liveQuote!.fiftyTwoWeekHigh! - liveQuote!.fiftyTwoWeekLow!)) *
              100
          )
        )
      : 0;

    return (
      <div className="stack-lg">
        <button
          type="button"
          className="back-btn"
          onClick={() => onNavigate({ page: 'investments' })}
        >
          <ArrowLeft size={16} /> Back to Investments
        </button>

        {/* Luminous Live Stock Detail Hero */}
        <section className="inv-detail-hero" aria-label={`${stock.symbol} live position`}>
          <div className="inv-detail-hero-top">
            <div className="inv-detail-identity">
              <span
                className="inv-detail-medallion"
                style={{
                  color: accent.accent,
                  borderColor: accent.border,
                }}
                aria-hidden="true"
              >
                {accent.monogram}
              </span>
              <div className="stack-xs">
                <div className="flex-row flex-wrap">
                  <Badge tone="neutral">{STOCK_EXCHANGE_LABELS[stock.exchange]}</Badge>
                  {owners.length > 0 ? (
                    <MemberOwnersChip owners={owners} allMembers={workspace.members} />
                  ) : (
                    <OwnerChip owner={owner} />
                  )}
                  {investment.goalTag ? (
                    <Badge tone="goal">{investment.goalTag}</Badge>
                  ) : null}
                  {investment.status === 'archived' ? (
                    <Badge tone="stale">Archived</Badge>
                  ) : valuation.unitPriceSource === 'live' ? (
                    <Badge tone="active">Live · {formatQuoteAge(valuation.priceTimestamp)}</Badge>
                  ) : (
                    <Badge tone="neutral">Last known price</Badge>
                  )}
                </div>
                <h1 className="page-title">
                  {stock.symbol} · {stock.companyName}
                </h1>
                <div className="flex-row flex-wrap text-muted" style={{ fontSize: '0.82rem' }}>
                  <span>{investment.provider}</span>
                  {stock.sector ? (
                    <>
                      <span>·</span>
                      <span>{stock.sector}</span>
                    </>
                  ) : null}
                  {investment.accountFolio ? (
                    <>
                      <span>·</span>
                      <MaskedField value={investment.accountFolio} label="demat account" />
                    </>
                  ) : null}
                </div>
              </div>
            </div>

            <div className="page-actions">
              <Button
                variant="secondary"
                size="sm"
                disabled={quotesLoading}
                onClick={() => void refreshQuotes([stock.yahooSymbol])}
              >
                <RefreshCw
                  size={14}
                  className={quotesLoading ? 'investments-spin' : undefined}
                />{' '}
                Refresh price
              </Button>
              {canWrite ? (
                <>
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => {
                      setEditingLot(undefined);
                      setLotModalOpen(true);
                    }}
                  >
                    <Plus size={14} /> Log lot
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setEditOpen(true)}
                  >
                    <Edit3 size={14} /> Edit
                  </Button>
                </>
              ) : null}
            </div>
          </div>

          <div className="inv-detail-values-row">
            <div>
              <div className="meta-item-label">
                {valuation.unitPriceSource === 'live'
                  ? 'Live holding value (INR)'
                  : 'Holding value (INR)'}
              </div>
              <div className="inv-hero-value">
                {formatINR(valuation.currentValueINR)}
              </div>
              {stock.currency === 'USD' && valuation.valueNative !== null ? (
                <div className="text-secondary tabular-nums" style={{ fontSize: '0.84rem', marginTop: 4 }}>
                  {formatUSD(valuation.valueNative)} · USD/INR ₹
                  {valuation.fxRate.toFixed(2)}
                  {valuation.fxIsLive ? ' (live)' : ' (est.)'}
                </div>
              ) : null}
            </div>

            <div style={{ textAlign: 'right' }}>
              <div className="meta-item-label">Unrealized return</div>
              {valuation.gainLossINR !== null ? (
                <>
                  <div
                    className={`tabular-nums flex-row ${
                      isGainUp ? 'text-positive' : 'text-danger'
                    }`}
                    style={{
                      fontSize: '1.22rem',
                      fontWeight: 800,
                      justifyContent: 'flex-end',
                      gap: 4,
                    }}
                  >
                    {isGainUp ? <ArrowUpRight size={17} /> : <ArrowDownRight size={17} />}
                    {formatINR(Math.abs(valuation.gainLossINR))}
                  </div>
                  <div className="text-muted tabular-nums" style={{ fontSize: '0.78rem' }}>
                    {valuation.gainLossPct !== null
                      ? formatSignedPercent(valuation.gainLossPct)
                      : ''}
                    {stock.currency === 'USD' && valuation.gainLossNative !== null
                      ? ` (${formatSignedUSD(valuation.gainLossNative)})`
                      : ''}
                  </div>
                </>
              ) : (
                <div className="text-muted" style={{ fontSize: '0.85rem' }}>
                  Cost basis not recorded
                </div>
              )}
            </div>
          </div>

          {/* Live Market Price & 52W Range Banner */}
          <div className="inv-detail-quote-banner">
            <div className="inv-detail-quote-left">
              <div>
                <div className="inv-detail-dock-label">
                  {valuation.unitPriceSource === 'live'
                    ? 'Live share price'
                    : 'Last known share price'}
                </div>
                <div className="flex-row flex-wrap" style={{ gap: 8 }}>
                  <span className="inv-detail-quote-price tabular-nums">
                    {valuation.unitPriceNative !== null
                      ? formatSharePrice(valuation.unitPriceNative, stock.currency)
                      : '—'}
                  </span>
                  {valuation.dayChangeNativePerShare !== null &&
                  valuation.dayChangePct !== null ? (
                    <span
                      className={`tabular-nums ${
                        isDayUp ? 'text-positive' : 'text-danger'
                      }`}
                      style={{ fontSize: '0.84rem', fontWeight: 700 }}
                    >
                      {valuation.dayChangeNativePerShare >= 0 ? '+' : ''}
                      {formatSharePrice(
                        valuation.dayChangeNativePerShare,
                        stock.currency
                      )}{' '}
                      ({formatSignedPercent(valuation.dayChangePct)})
                    </span>
                  ) : null}
                  {marketStateLabel ? (
                    <Badge
                      tone={
                        liveQuote?.marketState === 'REGULAR' ? 'active' : 'neutral'
                      }
                    >
                      {marketStateLabel}
                    </Badge>
                  ) : null}
                </div>
              </div>
            </div>

            {has52W ? (
              <div className="inv-range-wrap">
                <span className="inv-detail-dock-label">52-week range</span>
                <div className="inv-range-track">
                  <span
                    className="inv-range-dot"
                    style={{ left: `${rangePct}%` }}
                  />
                </div>
                <div className="inv-range-labels tabular-nums">
                  <span>
                    {formatSharePrice(liveQuote!.fiftyTwoWeekLow!, stock.currency)}
                  </span>
                  <span>
                    {formatSharePrice(liveQuote!.fiftyTwoWeekHigh!, stock.currency)}
                  </span>
                </div>
              </div>
            ) : null}
          </div>

          {/* 4-Cell Position Dock */}
          <div className="inv-detail-dock">
            <div className="inv-detail-dock-cell">
              <span className="inv-detail-dock-label">Net shares / units</span>
              <span className="inv-detail-dock-val tabular-nums">
                {formatShares(valuation.netShares)}
              </span>
            </div>
            <div className="inv-detail-dock-cell">
              <span className="inv-detail-dock-label">Weighted avg. buy</span>
              <span className="inv-detail-dock-val tabular-nums">
                {valuation.avgBuyPriceNative !== null
                  ? formatSharePrice(valuation.avgBuyPriceNative, stock.currency)
                  : '—'}
              </span>
            </div>
            <div className="inv-detail-dock-cell">
              <span className="inv-detail-dock-label">Total invested</span>
              <span className="inv-detail-dock-val tabular-nums">
                {valuation.investedINR !== null
                  ? formatINR(valuation.investedINR)
                  : '—'}
              </span>
              {stock.currency === 'USD' && valuation.totalInvestedNative !== null ? (
                <span className="text-muted tabular-nums" style={{ fontSize: '0.72rem' }}>
                  {formatUSD(valuation.totalInvestedNative)}
                </span>
              ) : null}
            </div>
            <div className="inv-detail-dock-cell">
              <span className="inv-detail-dock-label">
                {valuation.realizedGainNative !== 0 ? 'Realized P&L' : 'Today’s P&L'}
              </span>
              {valuation.realizedGainNative !== 0 ? (
                <span
                  className={`inv-detail-dock-val tabular-nums ${
                    valuation.realizedGainNative >= 0 ? 'text-positive' : 'text-danger'
                  }`}
                >
                  {stock.currency === 'USD'
                    ? formatSignedUSD(valuation.realizedGainNative)
                    : formatSignedINR(valuation.realizedGainNative)}
                </span>
              ) : valuation.dayChangeINR !== null ? (
                <span
                  className={`inv-detail-dock-val tabular-nums ${
                    valuation.dayChangeINR >= 0 ? 'text-positive' : 'text-danger'
                  }`}
                >
                  {formatSignedINR(valuation.dayChangeINR)}
                </span>
              ) : (
                <span className="inv-detail-dock-val text-muted">—</span>
              )}
            </div>
          </div>
        </section>

        <div className="grid-detail">
          {/* Left: Buy / Sell & RSU Lot Ledger */}
          <div className="stack-lg">
            <Card>
              <CardHeader
                title={
                  <span className="flex-row" style={{ gap: 7 }}>
                    <Layers size={16} className="text-positive" />
                    Buy / Sell &amp; RSU Lot Ledger ({orderedLots.length})
                  </span>
                }
                subtitle="Shares & weighted average buy cost recalculate automatically"
                action={
                  canWrite ? (
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => {
                        setEditingLot(undefined);
                        setLotModalOpen(true);
                      }}
                    >
                      <Plus size={14} /> Log lot
                    </Button>
                  ) : undefined
                }
              />

              {orderedLots.length === 0 ? (
                <div className="card-pad stack-sm">
                  <p className="text-secondary" style={{ fontSize: '0.86rem' }}>
                    This stock is currently tracked using{' '}
                    <strong>Quick Single Entry</strong> (
                    {formatShares(valuation.netShares)} shares
                    {valuation.avgBuyPriceNative !== null
                      ? ` @ avg ${formatSharePrice(
                          valuation.avgBuyPriceNative,
                          stock.currency
                        )}`
                      : ''}
                    ).
                  </p>
                  {canWrite ? (
                    <div className="flex-row flex-wrap" style={{ gap: 8 }}>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => convertStockToLotMode(investment.id)}
                      >
                        Convert into opening lot
                      </Button>
                      <Button
                        variant="soft"
                        size="sm"
                        onClick={() => {
                          setEditingLot(undefined);
                          setLotModalOpen(true);
                        }}
                      >
                        <Plus size={14} /> Log new buy / vest / sell
                      </Button>
                    </div>
                  ) : null}
                </div>
              ) : (
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Date &amp; Type</th>
                        <th className="text-right">Shares</th>
                        <th className="text-right">Price / share</th>
                        <th className="text-right">Lot total</th>
                        <th className="text-right">Live P&amp;L</th>
                        {canWrite ? <th className="text-right">Actions</th> : null}
                      </tr>
                    </thead>
                    <tbody>
                      {orderedLots.map((lot) => {
                        const lotTotalNative =
                          lot.shares * lot.pricePerShare + (lot.fees ?? 0);
                        const isInflow = lot.type !== 'sell';
                        const lotUnrealizedNative =
                          isInflow && valuation.unitPriceNative !== null
                            ? lot.shares * valuation.unitPriceNative - lotTotalNative
                            : null;
                        return (
                          <tr key={lot.id}>
                            <td>
                              <div className="flex-row flex-wrap" style={{ gap: 6 }}>
                                <span className={`lot-type-badge is-${lot.type}`}>
                                  {STOCK_LOT_TYPE_LABELS[lot.type]}
                                </span>
                                <span style={{ fontWeight: 600, fontSize: '0.83rem' }}>
                                  {formatDate(lot.date)}
                                </span>
                              </div>
                              {lot.notes ? (
                                <div
                                  className="text-muted"
                                  style={{ fontSize: '0.73rem', marginTop: 3 }}
                                >
                                  {lot.notes}
                                </div>
                              ) : null}
                            </td>
                            <td className="text-right tabular-nums" style={{ fontWeight: 650 }}>
                              {lot.type === 'sell' ? '−' : '+'}
                              {formatShares(lot.shares)}
                            </td>
                            <td className="text-right tabular-nums text-secondary">
                              {lot.type === 'bonus'
                                ? '₹0 (Bonus)'
                                : formatSharePrice(lot.pricePerShare, stock.currency)}
                              {lot.fees ? (
                                <div
                                  className="text-muted"
                                  style={{ fontSize: '0.7rem' }}
                                >
                                  + {formatSharePrice(lot.fees, stock.currency)} fee
                                </div>
                              ) : null}
                            </td>
                            <td className="text-right tabular-nums" style={{ fontWeight: 600 }}>
                              {stock.currency === 'USD'
                                ? formatUSD(lotTotalNative)
                                : formatINR(Math.round(lotTotalNative))}
                            </td>
                            <td className="text-right tabular-nums">
                              {lotUnrealizedNative !== null ? (
                                <span
                                  className={
                                    lotUnrealizedNative >= 0
                                      ? 'text-positive'
                                      : 'text-danger'
                                  }
                                  style={{ fontWeight: 650 }}
                                >
                                  {stock.currency === 'USD'
                                    ? formatSignedUSD(lotUnrealizedNative)
                                    : formatSignedINR(Math.round(lotUnrealizedNative))}
                                </span>
                              ) : (
                                <span className="text-muted">—</span>
                              )}
                            </td>
                            {canWrite ? (
                              <td className="text-right" style={{ whiteSpace: 'nowrap' }}>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  aria-label={`Edit lot from ${lot.date}`}
                                  onClick={() => {
                                    setEditingLot(lot);
                                    setLotModalOpen(true);
                                  }}
                                >
                                  <Edit3 size={14} />
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  aria-label={`Delete lot from ${lot.date}`}
                                  onClick={() => setLotToDelete(lot)}
                                >
                                  <Trash2 size={14} className="text-danger" />
                                </Button>
                              </td>
                            ) : null}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>

            {investment.notes ? (
              <Card padded className="stack-xs">
                <div className="meta-item-label">Notes</div>
                <p
                  className="text-secondary"
                  style={{ fontSize: '0.86rem', whiteSpace: 'pre-line' }}
                >
                  {investment.notes}
                </p>
              </Card>
            ) : null}
          </div>

          {/* Right Column: Account, Statements, Documents & Audit */}
          <div className="stack-lg">
            <Card padded className="stack-sm">
              <div className="meta-item-label">Nominee &amp; account details</div>
              <div className="meta-grid">
                <div>
                  <div className="meta-item-label">Broker / platform</div>
                  <div className="meta-item-value">{investment.provider}</div>
                </div>
                <div>
                  <div className="meta-item-label">Ticker symbol</div>
                  <div className="meta-item-value mono">{stock.yahooSymbol}</div>
                </div>
                <div>
                  <div className="meta-item-label">Nominee</div>
                  <div className="meta-item-value">
                    {investment.nomineeNotes || 'Not recorded'}
                  </div>
                </div>
              </div>
              <div style={{ paddingTop: 8, borderTop: '1px solid var(--border-subtle)' }}>
                <div className="meta-item-label">Where to get official statements</div>
                <p className="text-secondary" style={{ fontSize: '0.84rem' }}>
                  {investment.statementLocation ||
                    'Add instructions via Edit so family knows where to fetch demat/broker statements.'}
                </p>
              </div>
            </Card>

            <Card>
              <CardHeader
                title="Linked Google Drive documents"
                subtitle="Contract notes, RSU grant docs & CDSL CAS"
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
                        <FolderLock
                          size={16}
                          className="text-muted"
                          style={{ flexShrink: 0 }}
                        />
                        <div style={{ minWidth: 0 }}>
                          <div
                            className="truncate"
                            style={{ fontWeight: 550, fontSize: '0.85rem' }}
                          >
                            {doc.title}
                          </div>
                          <div
                            className="text-muted truncate"
                            style={{ fontSize: '0.74rem' }}
                          >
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
          <StockFormDrawer
            open={editOpen}
            onClose={() => setEditOpen(false)}
            editingInvestment={investment}
          />
        ) : null}

        {lotModalOpen ? (
          <StockLotModal
            open={lotModalOpen}
            onClose={() => {
              setLotModalOpen(false);
              setEditingLot(undefined);
            }}
            investment={investment}
            editingLot={editingLot}
          />
        ) : null}

        <ConfirmDialog
          open={Boolean(lotToDelete)}
          onClose={() => setLotToDelete(null)}
          onConfirm={() => {
            if (lotToDelete) {
              deleteStockLot(investment.id, lotToDelete.id, {
                price: liveQuote?.price,
                fxRate: usdInrRate ?? undefined,
              });
            }
          }}
          title="Remove this transaction lot?"
          description={
            lotToDelete
              ? `Removes ${STOCK_LOT_TYPE_LABELS[lotToDelete.type]} of ${formatShares(
                  lotToDelete.shares
                )} shares on ${formatDate(
                  lotToDelete.date
                )} and recalculates your net shares and average cost.`
              : ''
          }
          confirmLabel="Remove lot"
        />

        <ConfirmDialog
          open={deleteOpen}
          onClose={() => setDeleteOpen(false)}
          onConfirm={() => {
            deleteInvestment(investment.id);
            onNavigate({ page: 'investments' });
          }}
          title={`Delete "${stock.symbol} · ${stock.companyName}"?`}
          description="This permanently removes this stock holding and all recorded transaction lots."
          confirmLabel="Delete permanently"
        />
      </div>
    );
  }

  // Non-Stock (Manual Snapshot) Holding Detail View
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
            {owners.length > 0 ? (
              <MemberOwnersChip owners={owners} allMembers={workspace.members} />
            ) : (
              <OwnerChip owner={owner} />
            )}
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
        {investment.valuationSource}).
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
                      className={`tabular-nums ${
                        gainLoss >= 0 ? 'text-positive' : 'text-danger'
                      }`}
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

            <div
              className="meta-grid"
              style={{ paddingTop: 10, borderTop: '1px solid var(--border-subtle)' }}
            >
              <div>
                <div className="meta-item-label">Contribution / SIP</div>
                <div className="meta-item-value tabular-nums">
                  {investment.contributionAmount
                    ? `${formatINR(investment.contributionAmount)} · ${
                        CONTRIBUTION_FREQ_LABELS[investment.contributionFrequency]
                      }`
                    : CONTRIBUTION_FREQ_LABELS[investment.contributionFrequency]}
                </div>
              </div>
              {investment.units !== undefined ? (
                <div>
                  <div className="meta-item-label">Units / quantity</div>
                  <div className="meta-item-value tabular-nums">
                    {formatShares(investment.units)}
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
              <div
                style={{ paddingTop: 10, borderTop: '1px solid var(--border-subtle)' }}
              >
                <div className="meta-item-label">Notes</div>
                <p
                  className="text-secondary"
                  style={{ fontSize: '0.86rem', whiteSpace: 'pre-line' }}
                >
                  {investment.notes}
                </p>
              </div>
            ) : null}
          </Card>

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
                        {snap.investedAmount !== null
                          ? formatINR(snap.investedAmount)
                          : '—'}
                      </td>
                      <td className="text-right tabular-nums" style={{ fontWeight: 650 }}>
                        {formatINR(snap.currentValue)}
                      </td>
                      <td className="text-right tabular-nums text-muted">
                        {snap.units !== undefined ? formatShares(snap.units) : '—'}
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
                      <FolderLock
                        size={16}
                        className="text-muted"
                        style={{ flexShrink: 0 }}
                      />
                      <div style={{ minWidth: 0 }}>
                        <div
                          className="truncate"
                          style={{ fontWeight: 550, fontSize: '0.85rem' }}
                        >
                          {doc.title}
                        </div>
                        <div
                          className="text-muted truncate"
                          style={{ fontSize: '0.74rem' }}
                        >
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
