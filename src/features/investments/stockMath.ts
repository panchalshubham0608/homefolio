import type {
  HouseholdMember,
  Investment,
  LiveStockQuote,
  StockCurrency,
  StockLot,
  StockMetadata,
} from '../../types/finance';

export const DEFAULT_USD_INR_FALLBACK = 85.0;

export interface StockPositionSummary {
  netShares: number;
  avgBuyPriceNative: number | null;
  totalInvestedNative: number | null;
  realizedGainNative: number;
  totalBoughtShares: number;
  totalSoldShares: number;
  lotCount: number;
}

export interface LiveStockValuation {
  isStock: boolean;
  currency: StockCurrency;
  netShares: number;
  avgBuyPriceNative: number | null;
  totalInvestedNative: number | null;
  investedINR: number | null;
  /** Effective share price in native currency (live quote -> last known -> avg buy). */
  unitPriceNative: number | null;
  unitPriceSource: 'live' | 'cached' | 'manual';
  liveQuote: LiveStockQuote | null;
  fxRate: number;
  fxIsLive: boolean;
  valueNative: number | null;
  currentValueINR: number;
  dayChangeNativePerShare: number | null;
  dayChangePct: number | null;
  dayChangeINR: number | null;
  gainLossNative: number | null;
  gainLossINR: number | null;
  gainLossPct: number | null;
  realizedGainNative: number;
  lotCount: number;
  priceTimestamp?: string;
}

function roundShares(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000;
}

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Computes net shares, weighted-average buy cost, and realized P&L from
 * chronological stock lots (buy, RSU vest, ESPP, bonus, sell).
 */
export function computeStockPositionFromLots(lots: StockLot[]): StockPositionSummary {
  if (lots.length === 0) {
    return {
      netShares: 0,
      avgBuyPriceNative: null,
      totalInvestedNative: null,
      realizedGainNative: 0,
      totalBoughtShares: 0,
      totalSoldShares: 0,
      lotCount: 0,
    };
  }

  // Chronological order; buys/vests before sells on the same day so same-day vest-and-sell works accurately
  const ordered = [...lots].sort((a, b) => {
    const cmp = a.date.localeCompare(b.date);
    if (cmp !== 0) return cmp;
    if (a.type === 'sell' && b.type !== 'sell') return 1;
    if (a.type !== 'sell' && b.type === 'sell') return -1;
    return 0;
  });

  let sharesHeld = 0;
  let costBasisHeld = 0;
  let realizedGain = 0;
  let totalBoughtShares = 0;
  let totalSoldShares = 0;
  let hasPricedInflow = false;

  for (const lot of ordered) {
    const qty = Number.isFinite(lot.shares) && lot.shares > 0 ? lot.shares : 0;
    if (qty <= 0) continue;
    const price = Number.isFinite(lot.pricePerShare) && lot.pricePerShare >= 0 ? lot.pricePerShare : 0;
    const fees = Number.isFinite(lot.fees) && (lot.fees ?? 0) >= 0 ? (lot.fees ?? 0) : 0;

    if (lot.type === 'sell') {
      const sellQty = Math.min(qty, sharesHeld);
      if (sellQty > 0) {
        const avgBeforeSell = sharesHeld > 0 ? costBasisHeld / sharesHeld : 0;
        const costRemoved = avgBeforeSell * sellQty;
        const proceeds = sellQty * price - fees;
        realizedGain += proceeds - costRemoved;
        sharesHeld = Math.max(0, roundShares(sharesHeld - sellQty));
        costBasisHeld = Math.max(0, costBasisHeld - costRemoved);
      }
      totalSoldShares = roundShares(totalSoldShares + qty);
    } else if (lot.type === 'bonus') {
      sharesHeld = roundShares(sharesHeld + qty);
      totalBoughtShares = roundShares(totalBoughtShares + qty);
    } else {
      // buy | rsu_vest | espp
      sharesHeld = roundShares(sharesHeld + qty);
      costBasisHeld += qty * price + fees;
      totalBoughtShares = roundShares(totalBoughtShares + qty);
      if (price > 0 || fees > 0) {
        hasPricedInflow = true;
      }
    }
  }

  const netShares = Math.max(0, roundShares(sharesHeld));
  const totalInvestedNative =
    netShares > 0 && hasPricedInflow ? roundMoney(costBasisHeld) : null;
  const avgBuyPriceNative =
    netShares > 0 && totalInvestedNative !== null
      ? roundMoney(totalInvestedNative / netShares)
      : null;

  return {
    netShares,
    avgBuyPriceNative,
    totalInvestedNative,
    realizedGainNative: roundMoney(realizedGain),
    totalBoughtShares,
    totalSoldShares,
    lotCount: ordered.length,
  };
}

export function resolveStockPosition(
  stock: StockMetadata,
  fallbackUnits?: number
): StockPositionSummary {
  if (stock.entryMode === 'lots' && stock.lots.length > 0) {
    return computeStockPositionFromLots(stock.lots);
  }
  const netShares = Math.max(0, roundShares(fallbackUnits ?? 0));
  const avg =
    stock.averageBuyPrice !== undefined &&
    Number.isFinite(stock.averageBuyPrice) &&
    stock.averageBuyPrice >= 0
      ? stock.averageBuyPrice
      : null;
  const totalInvestedNative =
    avg !== null && netShares > 0 ? roundMoney(netShares * avg) : null;
  return {
    netShares,
    avgBuyPriceNative: avg,
    totalInvestedNative,
    realizedGainNative: 0,
    totalBoughtShares: netShares,
    totalSoldShares: 0,
    lotCount: stock.lots.length,
  };
}

export function isLiveStockInvestment(inv: Investment): inv is Investment & { stock: StockMetadata } {
  return Boolean(inv.stock && inv.stock.yahooSymbol);
}

/**
 * Resolves the live (or graceful fallback) INR valuation for any Investment.
 * For non-stock holdings, returns the recorded snapshot valuation cleanly.
 * For stocks, combines shares × live market price × USD/INR FX rate client-side.
 */
export function resolveInvestmentValuation(
  inv: Investment,
  quotesBySymbol: ReadonlyMap<string, LiveStockQuote>,
  liveUsdInrRate: number | null
): LiveStockValuation {
  if (!isLiveStockInvestment(inv)) {
    const investedINR = inv.investedAmount;
    const gainLossINR =
      investedINR !== null ? roundMoney(inv.currentValue - investedINR) : null;
    const gainLossPct =
      gainLossINR !== null && investedINR && investedINR > 0
        ? (gainLossINR / investedINR) * 100
        : null;
    return {
      isStock: false,
      currency: 'INR',
      netShares: inv.units ?? 0,
      avgBuyPriceNative: null,
      totalInvestedNative: investedINR,
      investedINR,
      unitPriceNative: null,
      unitPriceSource: 'manual',
      liveQuote: null,
      fxRate: 1,
      fxIsLive: false,
      valueNative: inv.currentValue,
      currentValueINR: inv.currentValue,
      dayChangeNativePerShare: null,
      dayChangePct: null,
      dayChangeINR: null,
      gainLossNative: gainLossINR,
      gainLossINR,
      gainLossPct,
      realizedGainNative: 0,
      lotCount: 0,
      priceTimestamp: inv.valuationDate,
    };
  }

  const stock = inv.stock;
  const pos = resolveStockPosition(stock, inv.units);
  const liveQuote = quotesBySymbol.get(stock.yahooSymbol) ?? null;

  const isUsd = stock.currency === 'USD';
  const fxIsLive = isUsd && liveUsdInrRate !== null && liveUsdInrRate > 0;
  const fxRate = isUsd
    ? fxIsLive
      ? liveUsdInrRate!
      : stock.lastKnownFxRate && stock.lastKnownFxRate > 0
        ? stock.lastKnownFxRate
        : DEFAULT_USD_INR_FALLBACK
    : 1;

  let unitPriceNative: number | null = null;
  let unitPriceSource: 'live' | 'cached' | 'manual' = 'manual';
  let priceTimestamp: string | undefined = inv.valuationDate;

  if (liveQuote && Number.isFinite(liveQuote.price) && liveQuote.price > 0) {
    unitPriceNative = liveQuote.price;
    unitPriceSource = 'live';
    priceTimestamp = liveQuote.fetchedAt;
  } else if (
    stock.lastKnownPrice !== undefined &&
    Number.isFinite(stock.lastKnownPrice) &&
    stock.lastKnownPrice > 0
  ) {
    unitPriceNative = stock.lastKnownPrice;
    unitPriceSource = 'cached';
    priceTimestamp = stock.lastKnownPriceAt ?? inv.valuationDate;
  } else if (pos.avgBuyPriceNative !== null && pos.avgBuyPriceNative > 0) {
    unitPriceNative = pos.avgBuyPriceNative;
    unitPriceSource = 'manual';
  }

  const valueNative =
    unitPriceNative !== null ? roundMoney(pos.netShares * unitPriceNative) : null;
  const currentValueINR =
    valueNative !== null ? Math.round(valueNative * fxRate) : inv.currentValue;

  const investedINR =
    pos.totalInvestedNative !== null
      ? Math.round(pos.totalInvestedNative * fxRate)
      : inv.investedAmount;

  const gainLossNative =
    valueNative !== null && pos.totalInvestedNative !== null
      ? roundMoney(valueNative - pos.totalInvestedNative)
      : null;

  const gainLossINR =
    investedINR !== null ? Math.round(currentValueINR - investedINR) : null;

  const gainLossPct =
    gainLossNative !== null &&
    pos.totalInvestedNative !== null &&
    pos.totalInvestedNative > 0
      ? (gainLossNative / pos.totalInvestedNative) * 100
      : gainLossINR !== null && investedINR !== null && investedINR > 0
        ? (gainLossINR / investedINR) * 100
        : null;

  let dayChangeNativePerShare: number | null = null;
  let dayChangePct: number | null = null;

  if (liveQuote) {
    dayChangeNativePerShare = liveQuote.change;
    dayChangePct = liveQuote.changePercent;
  } else if (
    stock.lastKnownPrice !== undefined &&
    stock.lastKnownPrevClose !== undefined &&
    stock.lastKnownPrevClose > 0
  ) {
    dayChangeNativePerShare = roundMoney(stock.lastKnownPrice - stock.lastKnownPrevClose);
    dayChangePct = (dayChangeNativePerShare / stock.lastKnownPrevClose) * 100;
  }

  const dayChangeINR =
    dayChangeNativePerShare !== null && pos.netShares > 0
      ? Math.round(dayChangeNativePerShare * pos.netShares * fxRate)
      : null;

  return {
    isStock: true,
    currency: stock.currency,
    netShares: pos.netShares,
    avgBuyPriceNative: pos.avgBuyPriceNative,
    totalInvestedNative: pos.totalInvestedNative,
    investedINR,
    unitPriceNative,
    unitPriceSource,
    liveQuote,
    fxRate,
    fxIsLive,
    valueNative,
    currentValueINR,
    dayChangeNativePerShare,
    dayChangePct,
    dayChangeINR,
    gainLossNative,
    gainLossINR,
    gainLossPct,
    realizedGainNative: pos.realizedGainNative,
    lotCount: pos.lotCount,
    priceTimestamp,
  };
}

export function resolveInvestmentOwners(
  inv: Investment,
  members: HouseholdMember[]
): HouseholdMember[] {
  if (inv.ownerMemberUids && inv.ownerMemberUids.length > 0) {
    return inv.ownerMemberUids
      .map((uid) => members.find((m) => m.uid === uid))
      .filter((m): m is HouseholdMember => Boolean(m));
  }
  const matched = members.find((m) => m.ownerLabelId === inv.ownerLabelId);
  return matched ? [matched] : [];
}
