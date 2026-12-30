import { useMemo, useState } from 'react';
import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  ChevronRight,
  FolderLock,
  Globe,
  Layers,
  Plus,
  RefreshCw,
  Search,
  Settings2,
  TrendingUp,
} from 'lucide-react';
import { useHousehold } from '../../context/HouseholdContext';
import { useMarketQuotes } from '../../context/MarketQuotesContext';
import {
  ASSET_CLASS_COLORS,
  ASSET_CLASS_LABELS,
  STOCK_EXCHANGE_SHORT_LABELS,
} from '../../data/labels';
import type { AppRoute, AssetClass, Investment } from '../../types/finance';
import {
  formatDate,
  formatINR,
  formatPercent,
  formatQuoteAge,
  formatRelativeAge,
  formatSharePrice,
  formatShares,
  formatSignedINR,
  formatSignedPercent,
  formatUSD,
  isStaleDate,
} from '../../utils/format';
import { resolveStockAccent } from './stockCatalog';
import {
  isLiveStockInvestment,
  resolveInvestmentOwners,
  resolveInvestmentValuation,
  type LiveStockValuation,
} from './stockMath';
import { Badge, MemberOwnersChip, OwnerChip } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { MaskedField } from '../../components/ui/MaskedField';
import { NoticeBanner } from '../../components/ui/NoticeBanner';
import { InvestmentDetailView } from './InvestmentDetailView';
import { InvestmentFormDrawer } from './InvestmentFormDrawer';
import { StockFormDrawer } from './StockFormDrawer';
import { StockLotModal } from './StockLotModal';
import './InvestmentsView.css';

interface InvestmentsViewProps {
  selectedId?: string;
  onNavigate: (route: AppRoute) => void;
}

type SectionTab = 'all' | 'stocks' | 'other';

export function InvestmentsView({ selectedId, onNavigate }: InvestmentsViewProps) {
  const { workspace, canWrite, getOwnerLabel } = useHousehold();
  const {
    quotesBySymbol,
    usdInrRate,
    loading: quotesLoading,
    lastSyncedAt,
    proxyMode,
    refreshQuotes,
  } = useMarketQuotes();

  const [sectionTab, setSectionTab] = useState<SectionTab>('all');
  const [search, setSearch] = useState('');
  const [classFilter, setClassFilter] = useState<AssetClass | 'all'>('all');
  const [ownerFilter, setOwnerFilter] = useState<string>('all');
  const [showArchived, setShowArchived] = useState(false);

  const [stockDrawerOpen, setStockDrawerOpen] = useState(false);
  const [otherDrawerOpen, setOtherDrawerOpen] = useState(false);
  const [quickLotTarget, setQuickLotTarget] = useState<Investment | null>(null);

  const selectedInvestment = selectedId
    ? workspace.investments.find((i) => i.id === selectedId)
    : undefined;

  const { staleThresholdDays, compactIndianNumbers } = workspace.household.settings;

  // Compute unified live valuations for every investment
  const valuationsById = useMemo(() => {
    const map = new Map<string, LiveStockValuation>();
    for (const inv of workspace.investments) {
      map.set(inv.id, resolveInvestmentValuation(inv, quotesBySymbol, usdInrRate));
    }
    return map;
  }, [workspace.investments, quotesBySymbol, usdInrRate]);

  const docsCountByInvId = useMemo(() => {
    const map = new Map<string, number>();
    for (const doc of workspace.documents) {
      for (const lnk of doc.links) {
        if (lnk.entityType === 'investment') {
          map.set(lnk.entityId, (map.get(lnk.entityId) ?? 0) + 1);
        }
      }
    }
    return map;
  }, [workspace.documents]);

  const summary = useMemo(() => {
    const active = workspace.investments.filter((i) => i.status === 'active');
    const archivedCount = workspace.investments.length - active.length;

    let totalCurrentINR = 0;
    let totalInvestedComparable = 0;
    let comparableCurrent = 0;
    let comparableCount = 0;
    let liveStockCount = 0;
    let liveQuotedCount = 0;
    let totalStocksINR = 0;
    let totalStocksInvested = 0;
    let totalStocksDayChangeINR = 0;
    let hasDayChange = false;
    let hasUsdStocks = false;
    let staleOtherCount = 0;

    const byClass = new Map<AssetClass, number>();

    for (const inv of active) {
      const val = valuationsById.get(inv.id)!;
      totalCurrentINR += val.currentValueINR;
      byClass.set(inv.assetClass, (byClass.get(inv.assetClass) ?? 0) + val.currentValueINR);

      if (val.investedINR !== null) {
        comparableCount += 1;
        totalInvestedComparable += val.investedINR;
        comparableCurrent += val.currentValueINR;
      }

      if (isLiveStockInvestment(inv)) {
        liveStockCount += 1;
        totalStocksINR += val.currentValueINR;
        if (val.investedINR !== null) totalStocksInvested += val.investedINR;
        if (val.unitPriceSource === 'live') liveQuotedCount += 1;
        if (val.dayChangeINR !== null) {
          totalStocksDayChangeINR += val.dayChangeINR;
          hasDayChange = true;
        }
        if (inv.stock.currency === 'USD') hasUsdStocks = true;
      } else if (isStaleDate(inv.valuationDate, staleThresholdDays)) {
        staleOtherCount += 1;
      }
    }

    const totalGainLossINR =
      comparableCount > 0 ? comparableCurrent - totalInvestedComparable : null;
    const totalGainPct =
      totalGainLossINR !== null && totalInvestedComparable > 0
        ? (totalGainLossINR / totalInvestedComparable) * 100
        : null;

    const prevStocksBase = totalStocksINR - totalStocksDayChangeINR;
    const stocksDayChangePct =
      hasDayChange && prevStocksBase > 0
        ? (totalStocksDayChangeINR / prevStocksBase) * 100
        : null;

    const stocksSharePct =
      totalCurrentINR > 0 ? (totalStocksINR / totalCurrentINR) * 100 : 0;

    const allocation = Array.from(byClass.entries())
      .map(([assetClass, value]) => ({
        assetClass,
        value,
        pct: totalCurrentINR > 0 ? (value / totalCurrentINR) * 100 : 0,
      }))
      .sort((a, b) => b.value - a.value);

    const latestManualDate = active
      .filter((i) => !isLiveStockInvestment(i))
      .map((i) => i.valuationDate)
      .sort((a, b) => b.localeCompare(a))[0];

    return {
      activeCount: active.length,
      archivedCount,
      otherCount: active.length - liveStockCount,
      totalCurrentINR,
      totalInvestedComparable,
      totalGainLossINR,
      totalGainPct,
      missingCostCount: active.length - comparableCount,
      liveStockCount,
      liveQuotedCount,
      totalStocksINR,
      totalStocksInvested,
      totalStocksDayChangeINR: hasDayChange ? totalStocksDayChangeINR : null,
      stocksDayChangePct,
      stocksSharePct,
      hasUsdStocks,
      staleOtherCount,
      latestManualDate,
      allocation,
    };
  }, [workspace.investments, valuationsById, staleThresholdDays]);

  const effectiveShowArchived =
    showArchived || (summary.activeCount === 0 && summary.archivedCount > 0);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return workspace.investments.filter((inv) => {
      if (!effectiveShowArchived && inv.status === 'archived') return false;
      const isStock = isLiveStockInvestment(inv);
      if (sectionTab === 'stocks' && !isStock) return false;
      if (sectionTab === 'other' && isStock) return false;
      if (classFilter !== 'all' && inv.assetClass !== classFilter) return false;
      if (ownerFilter !== 'all') {
        const owners = resolveInvestmentOwners(inv, workspace.members);
        const matchesOwner =
          inv.ownerLabelId === ownerFilter ||
          owners.some((m) => m.ownerLabelId === ownerFilter || m.uid === ownerFilter);
        if (!matchesOwner) return false;
      }
      if (q) {
        const matchesName = inv.name.toLowerCase().includes(q);
        const matchesProvider = inv.provider.toLowerCase().includes(q);
        const matchesGoal = (inv.goalTag ?? '').toLowerCase().includes(q);
        const matchesTicker = (inv.stock?.symbol ?? '').toLowerCase().includes(q);
        const matchesExch = (inv.stock?.exchange ?? '').toLowerCase().includes(q);
        if (
          !matchesName &&
          !matchesProvider &&
          !matchesGoal &&
          !matchesTicker &&
          !matchesExch
        ) {
          return false;
        }
      }
      return true;
    });
  }, [
    workspace.investments,
    workspace.members,
    effectiveShowArchived,
    sectionTab,
    classFilter,
    ownerFilter,
    search,
  ]);

  const stockList = useMemo(
    () =>
      filtered
        .filter(isLiveStockInvestment)
        .sort(
          (a, b) =>
            (valuationsById.get(b.id)?.currentValueINR ?? 0) -
            (valuationsById.get(a.id)?.currentValueINR ?? 0)
        ),
    [filtered, valuationsById]
  );

  const otherList = useMemo(
    () =>
      filtered
        .filter((inv) => !isLiveStockInvestment(inv))
        .sort(
          (a, b) =>
            (valuationsById.get(b.id)?.currentValueINR ?? 0) -
            (valuationsById.get(a.id)?.currentValueINR ?? 0)
        ),
    [filtered, valuationsById]
  );

  if (selectedInvestment) {
    return (
      <InvestmentDetailView investment={selectedInvestment} onNavigate={onNavigate} />
    );
  }

  // Unified Zero-Investments Empty Bento
  if (workspace.investments.length === 0) {
    return (
      <div className="investments-page stack-lg">
        <section
          className="investments-empty-bento"
          aria-label="No investments recorded"
        >
          <span className="investments-empty-bento-icon" aria-hidden="true">
            <TrendingUp size={26} />
          </span>
          <span className="investments-hero-eyebrow">Household investments</span>
          <h2 className="investments-empty-bento-title">
            Start tracking live stocks &amp; family wealth
          </h2>
          <p className="investments-empty-bento-desc">
            Add NSE/BSE and US stocks with live share pricing, RSU &amp; buy/sell lots,
            and unified INR totals — alongside mutual funds, EPF, PPF, SSY, and fixed
            deposits.
          </p>

          <div className="investments-empty-highlights" aria-hidden="true">
            <span className="investments-empty-pill">
              <Activity size={13} /> Live NSE/BSE &amp; US prices
            </span>
            <span className="investments-empty-pill">
              <Layers size={13} /> Buy, sell &amp; RSU lots
            </span>
            <span className="investments-empty-pill">
              <Globe size={13} /> Auto USD → INR
            </span>
          </div>

          {canWrite ? (
            <div className="investments-empty-actions">
              <Button
                variant="primary"
                size="lg"
                onClick={() => setStockDrawerOpen(true)}
              >
                <Plus size={16} /> Add your first stock
              </Button>
              <Button
                variant="secondary"
                size="lg"
                onClick={() => setOtherDrawerOpen(true)}
              >
                <Plus size={16} /> Add MF / EPF / FD
              </Button>
            </div>
          ) : null}
        </section>

        {stockDrawerOpen ? (
          <StockFormDrawer
            open={stockDrawerOpen}
            onClose={() => setStockDrawerOpen(false)}
            onSaved={(id) => onNavigate({ page: 'investments', id })}
          />
        ) : null}

        {otherDrawerOpen ? (
          <InvestmentFormDrawer
            open={otherDrawerOpen}
            onClose={() => setOtherDrawerOpen(false)}
            onSaved={(id) => onNavigate({ page: 'investments', id })}
            onSwitchToStock={() => {
              setOtherDrawerOpen(false);
              setStockDrawerOpen(true);
            }}
          />
        ) : null}
      </div>
    );
  }

  // SVG Ring math (r = 34) — displays Stocks share of portfolio (or % return if 100% stocks)
  const ringRadius = 34;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringPct =
    summary.otherCount > 0
      ? Math.round(summary.stocksSharePct)
      : summary.totalGainPct !== null
        ? Math.max(0, Math.min(100, Math.round(Math.abs(summary.totalGainPct))))
        : 100;
  const ringOffset = ringCircumference - (ringPct / 100) * ringCircumference;

  const renderStockPassCard = (inv: Investment) => {
    const stock = inv.stock!;
    const val = valuationsById.get(inv.id)!;
    const accent = resolveStockAccent(stock.symbol, stock.exchange);
    const owners = resolveInvestmentOwners(inv, workspace.members);
    const ownerLabel = getOwnerLabel(inv.ownerLabelId);
    const isArchived = inv.status === 'archived';
    const docCount = docsCountByInvId.get(inv.id) ?? 0;
    const isUp = (val.gainLossINR ?? 0) >= 0;
    const dayUp = (val.dayChangePct ?? 0) >= 0;

    return (
      <article
        key={inv.id}
        className={`inv-pass-card ${isArchived ? 'is-archived' : ''}`.trim()}
        onClick={() => onNavigate({ page: 'investments', id: inv.id })}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onNavigate({ page: 'investments', id: inv.id });
          }
        }}
      >
        <div
          className="inv-pass-accent-bar"
          style={{ backgroundColor: isArchived ? '#cbd5e1' : accent.accent }}
          aria-hidden="true"
        />

        <div
          className="inv-pass-header"
          style={{
            background: isArchived
              ? '#f8fafc'
              : `linear-gradient(180deg, ${accent.softBg} 0%, #ffffff 100%)`,
          }}
        >
          <div className="inv-pass-head">
            <div className="inv-pass-identity">
              <span
                className="inv-ticker-medallion"
                style={{
                  backgroundColor: '#ffffff',
                  color: isArchived ? '#64748b' : accent.accent,
                  borderColor: isArchived ? '#e2e8f0' : accent.border,
                }}
                aria-hidden="true"
              >
                {accent.monogram}
              </span>

              <div className="inv-pass-title-col">
                <div className="inv-pass-eyebrow-row">
                  <span
                    className="inv-exchange-chip"
                    style={{
                      backgroundColor: accent.softBg,
                      color: accent.accent,
                      borderColor: accent.border,
                    }}
                  >
                    {STOCK_EXCHANGE_SHORT_LABELS[stock.exchange]} · {stock.currency}
                  </span>
                  {val.unitPriceSource === 'live' ? (
                    <span className="inv-live-badge">
                      <span className="investments-live-pulse" aria-hidden="true" />
                      Live
                    </span>
                  ) : (
                    <span className="inv-live-badge is-cached">Last price</span>
                  )}
                  <Badge tone="neutral">{inv.provider}</Badge>
                </div>

                <h3 className="inv-pass-title">
                  {stock.symbol}{' '}
                  <span
                    style={{
                      fontWeight: 550,
                      color: 'var(--ink-secondary)',
                      fontSize: '0.9rem',
                    }}
                  >
                    · {stock.companyName}
                  </span>
                </h3>

                <div className="inv-pass-sub">
                  {stock.sector ? <span>{stock.sector}</span> : null}
                  {stock.sector && inv.accountFolio ? (
                    <span aria-hidden="true">·</span>
                  ) : null}
                  {inv.accountFolio ? (
                    <MaskedField value={inv.accountFolio} label="demat account" />
                  ) : null}
                </div>
              </div>
            </div>

            <div className="inv-pass-value-col">
              <div
                className="inv-pass-value tabular-nums"
                title={formatINR(val.currentValueINR)}
              >
                {formatINR(val.currentValueINR, compactIndianNumbers)}
              </div>
              {stock.currency === 'USD' && val.valueNative !== null ? (
                <span className="inv-pass-native-sub tabular-nums">
                  {formatUSD(val.valueNative)}
                  {val.fxIsLive ? '' : ' (est. FX)'}
                </span>
              ) : null}
              {val.gainLossINR !== null ? (
                <span
                  className={`inv-pass-return-pill tabular-nums ${
                    isUp ? 'is-up' : 'is-down'
                  }`}
                >
                  {isUp ? <ArrowUpRight size={12} /> : <ArrowDownRight size={12} />}
                  {formatINR(Math.abs(val.gainLossINR), true)}
                  {val.gainLossPct !== null
                    ? ` (${formatPercent(Math.abs(val.gainLossPct), 1)})`
                    : ''}
                </span>
              ) : (
                <span className="inv-pass-return-pill is-neutral">No cost basis</span>
              )}
            </div>
          </div>
        </div>

        <div className="inv-pass-body">
          <div className="inv-pass-chips">
            {owners.length > 0 ? (
              <MemberOwnersChip owners={owners} allMembers={workspace.members} />
            ) : (
              <OwnerChip owner={ownerLabel} />
            )}
            {inv.goalTag ? <Badge tone="goal">{inv.goalTag}</Badge> : null}
            {isArchived ? <Badge tone="stale">Archived</Badge> : null}
            {stock.entryMode === 'lots' && val.lotCount > 0 ? (
              <Badge tone="neutral">
                <Layers size={11} /> {val.lotCount}{' '}
                {val.lotCount === 1 ? 'lot' : 'lots'}
              </Badge>
            ) : (
              <Badge tone="neutral">Quick entry</Badge>
            )}
          </div>

          <div className="inv-stock-metrics">
            <div className="inv-metric-cell">
              <span className="inv-metric-label">Shares / units</span>
              <span className="inv-metric-val tabular-nums">
                {formatShares(val.netShares)}
              </span>
            </div>

            <div className="inv-metric-cell">
              <span className="inv-metric-label">
                {val.unitPriceSource === 'live' ? 'Live price' : 'Last price'}
              </span>
              <span className="inv-metric-val tabular-nums">
                {val.unitPriceNative !== null
                  ? formatSharePrice(val.unitPriceNative, stock.currency)
                  : '—'}
              </span>
              {val.dayChangePct !== null ? (
                <span
                  className={`inv-metric-delta tabular-nums ${
                    dayUp ? 'text-positive' : 'text-danger'
                  }`}
                >
                  {formatSignedPercent(val.dayChangePct)} today
                </span>
              ) : null}
            </div>

            <div className="inv-metric-cell">
              <span className="inv-metric-label">Avg. buy price</span>
              <span className="inv-metric-val tabular-nums">
                {val.avgBuyPriceNative !== null
                  ? formatSharePrice(val.avgBuyPriceNative, stock.currency)
                  : '—'}
              </span>
            </div>

            <div className="inv-metric-cell">
              <span className="inv-metric-label">Today’s P&amp;L</span>
              {val.dayChangeINR !== null ? (
                <span
                  className={`inv-metric-val tabular-nums ${
                    val.dayChangeINR >= 0 ? 'text-positive' : 'text-danger'
                  }`}
                >
                  {formatSignedINR(val.dayChangeINR, true)}
                </span>
              ) : (
                <span className="inv-metric-val text-muted">—</span>
              )}
            </div>
          </div>

          <div className="inv-pass-footer">
            <div className="inv-pass-footer-left">
              {canWrite && !isArchived ? (
                <button
                  type="button"
                  className="inv-quick-lot-btn"
                  onClick={(e) => {
                    e.stopPropagation();
                    setQuickLotTarget(inv);
                  }}
                >
                  <Plus size={12} /> Log buy / vest / sell
                </button>
              ) : null}
              {docCount > 0 ? (
                <span className="inv-footer-pill">
                  <FolderLock size={12} />
                  {docCount} {docCount === 1 ? 'doc' : 'docs'}
                </span>
              ) : null}
            </div>
            <div className="inv-pass-footer-right">
              <span>
                {val.unitPriceSource === 'live'
                  ? `Synced ${formatQuoteAge(val.priceTimestamp)}`
                  : `Valued ${formatRelativeAge(inv.valuationDate)}`}
              </span>
              <ChevronRight size={15} className="inv-card-arrow" />
            </div>
          </div>
        </div>
      </article>
    );
  };

  const renderOtherHoldingCard = (inv: Investment) => {
    const val = valuationsById.get(inv.id)!;
    const ownerLabel = getOwnerLabel(inv.ownerLabelId);
    const owners = resolveInvestmentOwners(inv, workspace.members);
    const isArchived = inv.status === 'archived';
    const stale =
      !isArchived && isStaleDate(inv.valuationDate, staleThresholdDays);
    const color = ASSET_CLASS_COLORS[inv.assetClass];
    const docCount = docsCountByInvId.get(inv.id) ?? 0;
    const isUp = (val.gainLossINR ?? 0) >= 0;

    return (
      <article
        key={inv.id}
        className={`inv-pass-card ${isArchived ? 'is-archived' : ''}`.trim()}
        onClick={() => onNavigate({ page: 'investments', id: inv.id })}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onNavigate({ page: 'investments', id: inv.id });
          }
        }}
      >
        <div
          className="inv-pass-accent-bar"
          style={{ backgroundColor: isArchived ? '#cbd5e1' : color }}
          aria-hidden="true"
        />

        <div
          className="inv-pass-header"
          style={{
            background: isArchived
              ? '#f8fafc'
              : 'linear-gradient(180deg, #f8fafc 0%, #ffffff 100%)',
          }}
        >
          <div className="inv-pass-head">
            <div className="inv-pass-identity">
              <span
                className="inv-ticker-medallion"
                style={{
                  backgroundColor: '#ffffff',
                  color: isArchived ? '#64748b' : color,
                  borderColor: isArchived ? '#e2e8f0' : `${color}40`,
                }}
                aria-hidden="true"
              >
                <TrendingUp size={18} />
              </span>

              <div className="inv-pass-title-col">
                <div className="inv-pass-eyebrow-row">
                  <span
                    className="inv-exchange-chip"
                    style={{
                      backgroundColor: `${color}14`,
                      color,
                      borderColor: `${color}38`,
                    }}
                  >
                    {ASSET_CLASS_LABELS[inv.assetClass]}
                  </span>
                  <Badge tone="neutral">{inv.provider}</Badge>
                </div>

                <h3 className="inv-pass-title">{inv.name}</h3>

                <div className="inv-pass-sub">
                  {inv.accountFolio ? (
                    <MaskedField value={inv.accountFolio} label="folio or account" />
                  ) : null}
                  {inv.interestRate !== undefined ? (
                    <span>· {inv.interestRate}% p.a.</span>
                  ) : null}
                </div>
              </div>
            </div>

            <div className="inv-pass-value-col">
              <div
                className="inv-pass-value tabular-nums"
                title={formatINR(val.currentValueINR)}
              >
                {formatINR(val.currentValueINR, compactIndianNumbers)}
              </div>
              {val.gainLossINR !== null ? (
                <span
                  className={`inv-pass-return-pill tabular-nums ${
                    isUp ? 'is-up' : 'is-down'
                  }`}
                >
                  {formatSignedINR(val.gainLossINR, true)}
                  {val.gainLossPct !== null
                    ? ` (${formatPercent(val.gainLossPct)})`
                    : ''}
                </span>
              ) : (
                <span className="inv-pass-return-pill is-neutral">No cost basis</span>
              )}
            </div>
          </div>
        </div>

        <div className="inv-pass-body">
          <div className="inv-pass-chips">
            {owners.length > 0 ? (
              <MemberOwnersChip owners={owners} allMembers={workspace.members} />
            ) : (
              <OwnerChip owner={ownerLabel} />
            )}
            {inv.goalTag ? <Badge tone="goal">{inv.goalTag}</Badge> : null}
            {isArchived ? (
              <Badge tone="stale">Archived</Badge>
            ) : stale ? (
              <Badge tone="stale">Stale · {formatRelativeAge(inv.valuationDate)}</Badge>
            ) : (
              <Badge tone="active">Manual snapshot</Badge>
            )}
          </div>

          <div className="inv-other-metrics">
            <div className="inv-metric-cell">
              <span className="inv-metric-label">Invested</span>
              <span className="inv-metric-val tabular-nums">
                {inv.investedAmount !== null
                  ? formatINR(inv.investedAmount, compactIndianNumbers)
                  : '—'}
              </span>
            </div>

            <div className="inv-metric-cell">
              <span className="inv-metric-label">
                {inv.maturityDate
                  ? 'Maturity date'
                  : inv.units !== undefined
                    ? 'Units / qty'
                    : 'SIP / Contribution'}
              </span>
              <span className="inv-metric-val tabular-nums">
                {inv.maturityDate
                  ? formatDate(inv.maturityDate)
                  : inv.units !== undefined
                    ? formatShares(inv.units)
                    : inv.contributionAmount
                      ? formatINR(inv.contributionAmount)
                      : '—'}
              </span>
            </div>

            <div className="inv-metric-cell">
              <span className="inv-metric-label">Valuation date</span>
              <span className="inv-metric-val">{formatDate(inv.valuationDate)}</span>
            </div>
          </div>

          <div className="inv-pass-footer">
            <div className="inv-pass-footer-left">
              <span className="inv-footer-pill">
                <FolderLock size={12} />
                {docCount} {docCount === 1 ? 'doc' : 'docs'}
              </span>
            </div>
            <div className="inv-pass-footer-right">
              <span>Updated {formatRelativeAge(inv.valuationDate)}</span>
              <ChevronRight size={15} className="inv-card-arrow" />
            </div>
          </div>
        </div>
      </article>
    );
  };

  return (
    <div className="investments-page stack-lg">
      {/* Collective Household Portfolio Hero */}
      <section className="investments-hero" aria-label="Household investments overview">
        {summary.activeCount === 0 ? (
          <div className="investments-hero-empty">
            <span className="investments-hero-empty-icon" aria-hidden="true">
              <TrendingUp size={24} />
            </span>
            <div className="stack-xs">
              <span className="investments-hero-eyebrow">No active holdings</span>
              <h2 className="investments-empty-bento-title" style={{ textAlign: 'left' }}>
                Your household has no active investments right now
              </h2>
              <p className="text-secondary" style={{ fontSize: '0.84rem' }}>
                All {summary.archivedCount}{' '}
                {summary.archivedCount === 1 ? 'recorded holding is' : 'recorded holdings are'}{' '}
                archived below for household reference.
              </p>
            </div>
          </div>
        ) : (
          <>
            <div className="investments-hero-top">
              <span className="investments-hero-eyebrow">
                Household portfolio · {summary.activeCount}{' '}
                {summary.activeCount === 1 ? 'active holding' : 'active holdings'}
              </span>

              <div className="investments-hero-status-row">
                {summary.hasUsdStocks && usdInrRate ? (
                  <span className="investments-fx-pill tabular-nums">
                    USD/INR ₹{usdInrRate.toFixed(2)}
                  </span>
                ) : null}

                {summary.liveStockCount > 0 ? (
                  <>
                    <span
                      className={`investments-live-pill ${
                        summary.liveQuotedCount > 0 ? 'is-live' : ''
                      }`.trim()}
                    >
                      {summary.liveQuotedCount > 0 ? (
                        <span className="investments-live-pulse" aria-hidden="true" />
                      ) : null}
                      {quotesLoading
                        ? 'Updating live prices…'
                        : summary.liveQuotedCount > 0
                          ? `Live · ${formatQuoteAge(lastSyncedAt ?? undefined)}`
                          : proxyMode === 'unconfigured'
                            ? 'Using last prices'
                            : 'Offline · Last prices'}
                    </span>

                    <button
                      type="button"
                      className="investments-refresh-btn"
                      disabled={quotesLoading}
                      onClick={() => void refreshQuotes()}
                      aria-label="Refresh live stock prices"
                    >
                      <RefreshCw
                        size={12}
                        className={quotesLoading ? 'investments-spin' : undefined}
                      />
                      Refresh
                    </button>
                  </>
                ) : summary.latestManualDate ? (
                  <span className="investments-live-pill">
                    Updated {formatRelativeAge(summary.latestManualDate)}
                  </span>
                ) : null}
              </div>
            </div>

            <div className="investments-hero-main">
              <div className="investments-hero-balance-col">
                <div className="investments-hero-label-row">
                  <span className="investments-hero-label">Total portfolio value</span>
                  {summary.liveQuotedCount > 0 ? (
                    <span className="investments-live-tag">Live stocks incl.</span>
                  ) : null}
                </div>

                <div
                  className="investments-hero-value tabular-nums"
                  title={formatINR(summary.totalCurrentINR)}
                >
                  {formatINR(summary.totalCurrentINR, compactIndianNumbers)}
                </div>

                <div className="investments-hero-sub-row">
                  {summary.totalGainLossINR !== null ? (
                    <span className="investments-hero-sub tabular-nums">
                      <strong
                        className={
                          summary.totalGainLossINR >= 0 ? 'text-positive' : 'text-danger'
                        }
                      >
                        {formatSignedINR(summary.totalGainLossINR, true)}
                        {summary.totalGainPct !== null
                          ? ` (${formatSignedPercent(summary.totalGainPct, 1)})`
                          : ''}
                      </strong>{' '}
                      overall return
                    </span>
                  ) : (
                    <span className="investments-hero-sub">
                      Add cost basis to track overall return
                    </span>
                  )}

                  {summary.totalStocksDayChangeINR !== null ? (
                    <span
                      className={`investments-day-chip tabular-nums ${
                        summary.totalStocksDayChangeINR >= 0 ? 'is-up' : 'is-down'
                      }`}
                    >
                      {summary.totalStocksDayChangeINR >= 0 ? (
                        <ArrowUpRight size={13} />
                      ) : (
                        <ArrowDownRight size={13} />
                      )}
                      Today {formatINR(Math.abs(summary.totalStocksDayChangeINR), true)}
                      {summary.stocksDayChangePct !== null
                        ? ` (${formatPercent(Math.abs(summary.stocksDayChangePct), 2)})`
                        : ''}
                    </span>
                  ) : null}
                </div>
              </div>

              <div
                className="investments-hero-ring-wrap"
                aria-label={
                  summary.otherCount > 0
                    ? `${Math.round(summary.stocksSharePct)}% of portfolio in live stocks`
                    : `${ringPct}% portfolio return`
                }
              >
                <svg
                  className="investments-ring-svg"
                  viewBox="0 0 84 84"
                  aria-hidden="true"
                >
                  <circle
                    className="investments-ring-track"
                    cx="42"
                    cy="42"
                    r={ringRadius}
                  />
                  <circle
                    className="investments-ring-progress"
                    cx="42"
                    cy="42"
                    r={ringRadius}
                    stroke="#0d9488"
                    strokeDasharray={ringCircumference}
                    strokeDashoffset={ringOffset}
                  />
                </svg>
                <div className="investments-ring-center">
                  <span className="investments-ring-pct tabular-nums">
                    {summary.otherCount > 0
                      ? `${Math.round(summary.stocksSharePct)}%`
                      : summary.totalGainPct !== null
                        ? `${Math.round(summary.totalGainPct)}%`
                        : '100%'}
                  </span>
                  <span className="investments-ring-caption">
                    {summary.otherCount > 0 ? 'stocks' : 'return'}
                  </span>
                </div>
              </div>
            </div>

            {/* Interactive Asset Allocation Mix Bar */}
            {summary.allocation.length > 0 ? (
              <div className="investments-hero-mix">
                <div
                  className="investments-mix-bar"
                  aria-label="Portfolio asset class mix"
                >
                  {summary.allocation.map((seg) => (
                    <button
                      key={seg.assetClass}
                      type="button"
                      className="investments-mix-segment"
                      style={{
                        width: `${Math.max(seg.pct, 2.5)}%`,
                        backgroundColor: ASSET_CLASS_COLORS[seg.assetClass],
                      }}
                      title={`${ASSET_CLASS_LABELS[seg.assetClass]}: ${formatINR(seg.value)}`}
                      onClick={() => {
                        setSectionTab('all');
                        setClassFilter((prev) =>
                          prev === seg.assetClass ? 'all' : seg.assetClass
                        );
                      }}
                      aria-label={`Filter by ${ASSET_CLASS_LABELS[seg.assetClass]}`}
                    />
                  ))}
                </div>
                <div className="investments-mix-legend">
                  {summary.allocation.map((seg) => (
                    <button
                      key={seg.assetClass}
                      type="button"
                      className={`investments-mix-pill ${
                        classFilter === seg.assetClass ? 'active' : ''
                      }`.trim()}
                      onClick={() => {
                        setSectionTab('all');
                        setClassFilter((prev) =>
                          prev === seg.assetClass ? 'all' : seg.assetClass
                        );
                      }}
                    >
                      <span
                        className="investments-mix-dot"
                        style={{ backgroundColor: ASSET_CLASS_COLORS[seg.assetClass] }}
                        aria-hidden="true"
                      />
                      <span>{ASSET_CLASS_LABELS[seg.assetClass]}</span>
                      <span className="investments-mix-share tabular-nums">
                        {formatPercent(seg.pct, 0)}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            {/* 3-Metric Elevated White Dock */}
            <div className="investments-hero-dock">
              <div className="investments-dock-cell">
                <span className="investments-dock-label">Total invested</span>
                <span className="investments-dock-val tabular-nums">
                  {formatINR(summary.totalInvestedComparable, compactIndianNumbers)}
                </span>
                {summary.missingCostCount > 0 ? (
                  <span className="investments-dock-sub">
                    {summary.missingCostCount} missing cost
                  </span>
                ) : null}
              </div>

              <div className="investments-dock-cell">
                <span className="investments-dock-label">Live stocks</span>
                <span className="investments-dock-val tabular-nums">
                  {summary.liveStockCount > 0
                    ? formatINR(summary.totalStocksINR, compactIndianNumbers)
                    : '—'}
                </span>
                <span className="investments-dock-sub">
                  {summary.liveStockCount}{' '}
                  {summary.liveStockCount === 1 ? 'stock' : 'stocks'}
                </span>
              </div>

              <div className="investments-dock-cell">
                <span className="investments-dock-label">Other holdings</span>
                <span className="investments-dock-val tabular-nums">
                  {formatINR(
                    Math.max(0, summary.totalCurrentINR - summary.totalStocksINR),
                    compactIndianNumbers
                  )}
                </span>
                <span className="investments-dock-sub">
                  {summary.otherCount}{' '}
                  {summary.otherCount === 1 ? 'holding' : 'holdings'}
                  {summary.staleOtherCount > 0
                    ? ` · ${summary.staleOtherCount} stale`
                    : ''}
                </span>
              </div>
            </div>
          </>
        )}
      </section>

      {/* Helpful setup banner only when user has stocks on static production without proxy URL */}
      {summary.liveStockCount > 0 && proxyMode === 'unconfigured' ? (
        <NoticeBanner
          tone="info"
          title="Connect live market quotes for GitHub Pages"
          action={
            <Button
              variant="secondary"
              size="sm"
              onClick={() => onNavigate({ page: 'settings', tab: 'integrations' })}
            >
              <Settings2 size={14} /> Setup proxy
            </Button>
          }
        >
          Showing last recorded share prices right now. Deploy the included
          authenticated Cloudflare Worker and add its URL in Settings → Integrations
          to enable live NSE/BSE &amp; US pricing.
        </NoticeBanner>
      ) : null}

      {/* Controls Bar: Segmented View Tabs + Add Stock / Add Holding CTAs */}
      <div className="investments-controls-bar">
        <div className="tabs-bar" role="tablist" aria-label="Filter holdings category">
          <button
            type="button"
            role="tab"
            aria-selected={sectionTab === 'all'}
            className={`tab-btn ${sectionTab === 'all' ? 'active' : ''}`.trim()}
            onClick={() => {
              setSectionTab('all');
              setClassFilter('all');
            }}
          >
            All ({summary.activeCount})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={sectionTab === 'stocks'}
            className={`tab-btn ${sectionTab === 'stocks' ? 'active' : ''}`.trim()}
            onClick={() => {
              setSectionTab('stocks');
              setClassFilter('all');
            }}
          >
            Live Stocks ({summary.liveStockCount})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={sectionTab === 'other'}
            className={`tab-btn ${sectionTab === 'other' ? 'active' : ''}`.trim()}
            onClick={() => {
              setSectionTab('other');
              setClassFilter('all');
            }}
          >
            Other Holdings ({summary.otherCount})
          </button>
        </div>

        <div className="flex-row flex-wrap" style={{ gap: 8 }}>
          {summary.activeCount > 0 && summary.archivedCount > 0 ? (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setShowArchived((prev) => !prev)}
            >
              {showArchived ? 'Hide archived' : `Archived (${summary.archivedCount})`}
            </Button>
          ) : null}
          {canWrite ? (
            <>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setOtherDrawerOpen(true)}
              >
                <Plus size={15} /> Other holding
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={() => setStockDrawerOpen(true)}
              >
                <Plus size={15} /> Add stock
              </Button>
            </>
          ) : null}
        </div>
      </div>

      {/* Search & Owner Filter Row */}
      <div className="toolbar">
        <div className="search-input-wrap">
          <Search size={15} />
          <input
            type="search"
            placeholder="Search ticker, company, fund, broker, or goal…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Filter investments"
          />
        </div>

        <div className="filter-row">
          <button
            type="button"
            className={`chip ${ownerFilter === 'all' ? 'active' : ''}`.trim()}
            onClick={() => setOwnerFilter('all')}
          >
            All owners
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
          {classFilter !== 'all' ? (
            <button
              type="button"
              className="chip active"
              onClick={() => setClassFilter('all')}
            >
              {ASSET_CLASS_LABELS[classFilter]} ×
            </button>
          ) : null}
        </div>
      </div>

      {/* Filtered Results */}
      {stockList.length === 0 && otherList.length === 0 ? (
        <Card>
          <EmptyState
            icon={<TrendingUp size={22} />}
            title={
              sectionTab === 'stocks' && summary.liveStockCount === 0
                ? 'No live stocks added yet'
                : 'No holdings match your filter'
            }
            description={
              sectionTab === 'stocks' && summary.liveStockCount === 0
                ? 'Add Indian (NSE/BSE) or US (NASDAQ/NYSE) stocks with your shares or buy/RSU lots to track live prices.'
                : 'Try clearing your search or owner filter.'
            }
            action={
              sectionTab === 'stocks' && canWrite ? (
                <Button
                  variant="primary"
                  onClick={() => setStockDrawerOpen(true)}
                >
                  <Plus size={15} /> Add first stock
                </Button>
              ) : undefined
            }
          />
        </Card>
      ) : (
        <div className="stack-lg">
          {/* Live Stocks & ETFs Group */}
          {stockList.length > 0 ? (() => {
            const stockListTotalINR = stockList.reduce(
              (sum, inv) => sum + (valuationsById.get(inv.id)?.currentValueINR ?? 0),
              0
            );
            const hasFilteredDay = stockList.some(
              (inv) => valuationsById.get(inv.id)?.dayChangeINR !== null
            );
            const stockListDayINR = hasFilteredDay
              ? stockList.reduce(
                  (sum, inv) => sum + (valuationsById.get(inv.id)?.dayChangeINR ?? 0),
                  0
                )
              : null;
            return (
              <section className="stack-sm" aria-label="Live stocks and ETFs">
                <div className="investments-section-head">
                  <h2 className="investments-section-title">
                    <Activity size={16} className="text-positive" />
                    Live Stocks &amp; ETFs ({stockList.length})
                  </h2>
                  <div className="investments-section-meta tabular-nums">
                    <span>{formatINR(stockListTotalINR, compactIndianNumbers)}</span>
                    {stockListDayINR !== null ? (
                      <span
                        className={
                          stockListDayINR >= 0 ? 'text-positive' : 'text-danger'
                        }
                      >
                        · Today {formatSignedINR(stockListDayINR, true)}
                      </span>
                    ) : null}
                  </div>
                </div>
                <div className="investments-card-list">
                  {stockList.map(renderStockPassCard)}
                </div>
              </section>
            );
          })() : null}

          {/* Other Manual Snapshot Holdings Group */}
          {otherList.length > 0 ? (
            <section className="stack-sm" aria-label="Other investment holdings">
              <div className="investments-section-head">
                <h2 className="investments-section-title">
                  <TrendingUp size={16} className="text-secondary" />
                  Other Holdings — Mutual Funds, EPF, PPF &amp; Fixed Income (
                  {otherList.length})
                </h2>
                <span className="investments-section-meta tabular-nums">
                  {formatINR(
                    otherList.reduce(
                      (sum, inv) =>
                        sum + (valuationsById.get(inv.id)?.currentValueINR ?? 0),
                      0
                    ),
                    compactIndianNumbers
                  )}
                </span>
              </div>
              <div className="investments-card-list">
                {otherList.map(renderOtherHoldingCard)}
              </div>
            </section>
          ) : null}
        </div>
      )}

      {stockDrawerOpen ? (
        <StockFormDrawer
          open={stockDrawerOpen}
          onClose={() => setStockDrawerOpen(false)}
          onSaved={(id) => onNavigate({ page: 'investments', id })}
        />
      ) : null}

      {otherDrawerOpen ? (
        <InvestmentFormDrawer
          open={otherDrawerOpen}
          onClose={() => setOtherDrawerOpen(false)}
          onSaved={(id) => onNavigate({ page: 'investments', id })}
          onSwitchToStock={() => {
            setOtherDrawerOpen(false);
            setStockDrawerOpen(true);
          }}
        />
      ) : null}

      {quickLotTarget && quickLotTarget.stock ? (
        <StockLotModal
          open
          onClose={() => setQuickLotTarget(null)}
          investment={quickLotTarget}
        />
      ) : null}
    </div>
  );
}
