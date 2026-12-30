import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  Check,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useHousehold } from '../../context/HouseholdContext';
import { useMarketQuotes } from '../../context/MarketQuotesContext';
import {
  INVESTMENT_GOAL_SUGGESTIONS,
  STOCK_BROKER_SUGGESTIONS_IN,
  STOCK_BROKER_SUGGESTIONS_US,
  STOCK_EXCHANGE_CURRENCY,
  STOCK_EXCHANGE_LABELS,
  STOCK_LOT_TYPE_LABELS,
} from '../../data/labels';
import type {
  Investment,
  LiveStockQuote,
  StockCurrency,
  StockExchange,
  StockLot,
  StockLotType,
  StockSearchResult,
} from '../../types/finance';
import {
  formatINR,
  formatSharePrice,
  formatShares,
  formatSignedPercent,
  formatUSD,
  todayISO,
} from '../../utils/format';
import {
  buildYahooSymbol,
  containsSensitiveCredentialHint,
  generateSecureId,
  isValidISODate,
  isValidStockSymbol,
  normalizeStockSymbol,
  parsePositiveOrZero,
} from '../../utils/validation';
import { resolveStockAccent, searchCuratedCatalog } from './stockCatalog';
import {
  computeStockPositionFromLots,
  DEFAULT_USD_INR_FALLBACK,
} from './stockMath';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Drawer } from '../../components/ui/Drawer';
import { SelectField, TextAreaField, TextField } from '../../components/ui/Field';
import './StockFormDrawer.css';

interface StockFormDrawerProps {
  open: boolean;
  onClose: () => void;
  editingInvestment?: Investment;
  onSaved?: (id: string) => void;
}

interface DraftLotRow {
  id: string;
  type: StockLotType;
  date: string;
  shares: string;
  pricePerShare: string;
  fees: string;
  notes: string;
}

function makeEmptyLotRow(): DraftLotRow {
  return {
    id: generateSecureId('lot'),
    type: 'buy',
    date: todayISO(),
    shares: '',
    pricePerShare: '',
    fees: '',
    notes: '',
  };
}

export function StockFormDrawer({
  open,
  onClose,
  editingInvestment,
  onSaved,
}: StockFormDrawerProps) {
  const { workspace, currentMember, createInvestment, updateInvestment } = useHousehold();
  const { quotesBySymbol, usdInrRate, searchStocks, fetchSingleQuote, refreshQuotes } =
    useMarketQuotes();

  const existingStock = editingInvestment?.stock;
  const isEdit = Boolean(editingInvestment && existingStock);

  // Step 1: Ticker selection
  const [exchangeFilter, setExchangeFilter] = useState<StockExchange | 'ALL'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<StockSearchResult[]>(() =>
    searchCuratedCatalog('', 'ALL', 10)
  );
  const [searching, setSearching] = useState(false);
  const [customMode, setCustomMode] = useState(false);

  const [selectedSymbol, setSelectedSymbol] = useState(existingStock?.symbol ?? '');
  const [selectedExchange, setSelectedExchange] = useState<StockExchange>(
    existingStock?.exchange ?? 'NSE'
  );
  const [companyName, setCompanyName] = useState(
    existingStock?.companyName ?? editingInvestment?.name ?? ''
  );
  const [sector, setSector] = useState(existingStock?.sector ?? '');

  // Live quote preview state
  const [previewQuote, setPreviewQuote] = useState<LiveStockQuote | null>(() =>
    existingStock ? quotesBySymbol.get(existingStock.yahooSymbol) ?? null : null
  );
  const [previewFxRate, setPreviewFxRate] = useState<number | null>(
    usdInrRate ?? existingStock?.lastKnownFxRate ?? null
  );
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quoteHint, setQuoteHint] = useState('');
  const [manualPriceFallback, setManualPriceFallback] = useState(
    existingStock?.lastKnownPrice !== undefined ? String(existingStock.lastKnownPrice) : ''
  );

  // Step 2: Entry mode (Lots vs Quick Single Entry)
  const [entryMode, setEntryMode] = useState<'lots' | 'simple'>(
    existingStock?.entryMode ?? 'lots'
  );
  const [simpleShares, setSimpleShares] = useState(
    editingInvestment?.units !== undefined ? String(editingInvestment.units) : ''
  );
  const [simpleAvgPrice, setSimpleAvgPrice] = useState(
    existingStock?.averageBuyPrice !== undefined
      ? String(existingStock.averageBuyPrice)
      : ''
  );
  const [lotRows, setLotRows] = useState<DraftLotRow[]>(() => {
    if (existingStock && existingStock.lots.length > 0) {
      return existingStock.lots.map((l) => ({
        id: l.id,
        type: l.type,
        date: l.date,
        shares: String(l.shares),
        pricePerShare: String(l.pricePerShare),
        fees: l.fees !== undefined && l.fees > 0 ? String(l.fees) : '',
        notes: l.notes ?? '',
      }));
    }
    return [makeEmptyLotRow()];
  });

  // Step 3: Broker, Owner(s) & metadata
  const [provider, setProvider] = useState(editingInvestment?.provider ?? '');
  const [accountFolio, setAccountFolio] = useState(editingInvestment?.accountFolio ?? '');
  const [ownerMemberUids, setOwnerMemberUids] = useState<string[]>(() => {
    if (editingInvestment?.ownerMemberUids && editingInvestment.ownerMemberUids.length > 0) {
      return editingInvestment.ownerMemberUids;
    }
    if (editingInvestment?.ownerLabelId) {
      const m = workspace.members.find(
        (mem) => mem.ownerLabelId === editingInvestment.ownerLabelId
      );
      if (m) return [m.uid];
    }
    return currentMember ? [currentMember.uid] : [];
  });
  const [goalTag, setGoalTag] = useState(editingInvestment?.goalTag ?? '');
  const [nomineeNotes, setNomineeNotes] = useState(editingInvestment?.nomineeNotes ?? '');
  const [statementLocation, setStatementLocation] = useState(
    editingInvestment?.statementLocation ?? ''
  );
  const [notes, setNotes] = useState(editingInvestment?.notes ?? '');
  const [error, setError] = useState('');

  const searchAbortRef = useRef<AbortController | null>(null);

  const selectedCurrency: StockCurrency = STOCK_EXCHANGE_CURRENCY[selectedExchange];
  const yahooSymbol = useMemo(
    () => (selectedSymbol ? buildYahooSymbol(selectedSymbol, selectedExchange) : ''),
    [selectedSymbol, selectedExchange]
  );

  // Hybrid debounced stock search (instant catalog + live authenticated search)
  useEffect(() => {
    if (!open || selectedSymbol) return;
    setSearchResults(searchCuratedCatalog(searchQuery, exchangeFilter, 10));

    const trimmed = searchQuery.trim();
    if (trimmed.length < 2) {
      setSearching(false);
      return;
    }

    const timer = window.setTimeout(() => {
      searchAbortRef.current?.abort();
      const controller = new AbortController();
      searchAbortRef.current = controller;
      setSearching(true);
      void searchStocks(trimmed, exchangeFilter, controller.signal)
        .then((hits) => {
          if (!controller.signal.aborted) {
            setSearchResults(hits);
          }
        })
        .finally(() => {
          if (!controller.signal.aborted) {
            setSearching(false);
          }
        });
    }, 280);

    return () => {
      window.clearTimeout(timer);
      searchAbortRef.current?.abort();
    };
  }, [open, searchQuery, exchangeFilter, selectedSymbol, searchStocks]);

  const loadLiveQuotePreview = async (sym: string, exch: StockExchange) => {
    const ySym = buildYahooSymbol(sym, exch);
    if (!ySym) return;
    const curr = STOCK_EXCHANGE_CURRENCY[exch];
    setQuoteLoading(true);
    setQuoteHint('');
    try {
      const res = await fetchSingleQuote(ySym, curr);
      if (res.quote) {
        setPreviewQuote(res.quote);
        setManualPriceFallback(String(res.quote.price));
        if (!companyName && res.quote.shortName) {
          setCompanyName(res.quote.shortName);
        }
        if (res.usdInrRate) {
          setPreviewFxRate(res.usdInrRate);
        }
      } else {
        setPreviewQuote(null);
        setQuoteHint(
          res.error === 'LIVE_PROXY_NOT_CONFIGURED'
            ? 'Live quote worker not configured yet — optionally enter a current price below.'
            : 'Live quote unavailable right now — you can still save and enter a fallback price.'
        );
      }
    } finally {
      setQuoteLoading(false);
    }
  };

  const handlePickResult = (item: StockSearchResult) => {
    setSelectedSymbol(item.symbol);
    setSelectedExchange(item.exchange);
    setCompanyName(item.companyName);
    setSector(item.sector ?? '');
    setCustomMode(false);
    setError('');
    if (!provider) {
      setProvider(item.currency === 'USD' ? 'Morgan Stanley / E*TRADE' : 'Zerodha Kite');
    }
    void loadLiveQuotePreview(item.symbol, item.exchange);
  };

  const handleChangeStock = () => {
    setSelectedSymbol('');
    setCompanyName('');
    setSector('');
    setPreviewQuote(null);
    setQuoteHint('');
    setCustomMode(false);
    setSearchQuery('');
  };

  // Parse draft lots for live calculation preview
  const parsedLotsPreview = useMemo(() => {
    const validLots: StockLot[] = [];
    for (const row of lotRows) {
      const qty = parsePositiveOrZero(row.shares);
      if (qty === null || qty <= 0) continue;
      const price =
        row.type === 'bonus' ? 0 : parsePositiveOrZero(row.pricePerShare) ?? 0;
      const fees = parsePositiveOrZero(row.fees) ?? 0;
      validLots.push({
        id: row.id,
        type: row.type,
        date: isValidISODate(row.date) ? row.date : todayISO(),
        shares: qty,
        pricePerShare: price,
        ...(fees > 0 ? { fees } : {}),
        ...(row.notes.trim() ? { notes: row.notes.trim() } : {}),
      });
    }
    return computeStockPositionFromLots(validLots);
  }, [lotRows]);

  const effectivePreviewPrice = useMemo(() => {
    if (previewQuote?.price && previewQuote.price > 0) return previewQuote.price;
    const manual = parsePositiveOrZero(manualPriceFallback);
    if (manual !== null && manual > 0) return manual;
    return null;
  }, [previewQuote, manualPriceFallback]);

  const effectiveFxRate =
    selectedCurrency === 'USD'
      ? previewFxRate ?? usdInrRate ?? existingStock?.lastKnownFxRate ?? DEFAULT_USD_INR_FALLBACK
      : 1;

  const liveCalcSummary = useMemo(() => {
    const shares =
      entryMode === 'lots'
        ? parsedLotsPreview.netShares
        : parsePositiveOrZero(simpleShares) ?? 0;
    const avgBuy =
      entryMode === 'lots'
        ? parsedLotsPreview.avgBuyPriceNative
        : parsePositiveOrZero(simpleAvgPrice);
    const totalCostNative =
      entryMode === 'lots'
        ? parsedLotsPreview.totalInvestedNative
        : avgBuy !== null && shares > 0
          ? shares * avgBuy
          : null;
    const valueNative =
      effectivePreviewPrice !== null && shares > 0
        ? shares * effectivePreviewPrice
        : null;
    const valueINR =
      valueNative !== null ? Math.round(valueNative * effectiveFxRate) : null;
    return { shares, avgBuy, totalCostNative, valueNative, valueINR };
  }, [
    entryMode,
    parsedLotsPreview,
    simpleShares,
    simpleAvgPrice,
    effectivePreviewPrice,
    effectiveFxRate,
  ]);

  const toggleOwnerUid = (uid: string) => {
    setOwnerMemberUids((prev) => {
      if (prev.includes(uid)) {
        return prev.length > 1 ? prev.filter((id) => id !== uid) : prev;
      }
      return [...prev, uid];
    });
  };

  const updateLotRow = (id: string, patch: Partial<DraftLotRow>) => {
    setLotRows((prev) =>
      prev.map((row) => (row.id === id ? { ...row, ...patch } : row))
    );
  };

  const brokerSuggestions =
    selectedCurrency === 'USD'
      ? STOCK_BROKER_SUGGESTIONS_US
      : STOCK_BROKER_SUGGESTIONS_IN;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setError('');

    const cleanSymbol = normalizeStockSymbol(selectedSymbol);
    if (!cleanSymbol || !isValidStockSymbol(cleanSymbol)) {
      setError('Select a stock or enter a valid exchange ticker symbol (e.g. RELIANCE, GOOGL).');
      return;
    }

    const cleanCompany = companyName.trim() || cleanSymbol;
    if (!provider.trim()) {
      setError('Enter the broker or demat platform where these shares are held.');
      return;
    }

    const targetYahooSymbol = buildYahooSymbol(cleanSymbol, selectedExchange);
    let finalShares = 0;
    let finalAvgBuyNative: number | undefined;
    let finalInvestedNative: number | null = null;
    let finalLots: StockLot[] = [];

    if (entryMode === 'lots') {
      const builtLots: StockLot[] = [];
      for (let i = 0; i < lotRows.length; i += 1) {
        const row = lotRows[i];
        const qty = parsePositiveOrZero(row.shares);
        if (qty === null || qty <= 0) {
          setError(`Lot #${i + 1}: enter a share quantity greater than 0.`);
          return;
        }
        if (!isValidISODate(row.date)) {
          setError(`Lot #${i + 1}: enter a valid transaction date.`);
          return;
        }
        let priceNum = 0;
        if (row.type !== 'bonus') {
          const parsedPrice = parsePositiveOrZero(row.pricePerShare);
          if (parsedPrice === null) {
            setError(`Lot #${i + 1}: enter a valid price per share (0 or greater).`);
            return;
          }
          priceNum = parsedPrice;
        }
        const feesNum = row.fees.trim() ? parsePositiveOrZero(row.fees) : 0;
        if (feesNum === null) {
          setError(`Lot #${i + 1}: brokerage / fees must be 0 or greater.`);
          return;
        }
        builtLots.push({
          id: row.id || generateSecureId('lot'),
          type: row.type,
          date: row.date,
          shares: qty,
          pricePerShare: priceNum,
          ...(feesNum > 0 ? { fees: feesNum } : {}),
          ...(row.notes.trim() ? { notes: row.notes.trim() } : {}),
        });
      }

      if (builtLots.length === 0) {
        setError('Add at least one buy, RSU vest, ESPP, or bonus lot.');
        return;
      }

      // Ensure cumulative sells never exceed held shares chronologically
      const chrono = [...builtLots].sort((a, b) => a.date.localeCompare(b.date));
      let running = 0;
      for (const lot of chrono) {
        if (lot.type === 'sell') {
          if (lot.shares > running + 1e-6) {
            setError(
              `Sell lot on ${lot.date} exceeds available shares (${formatShares(running)} held at that date).`
            );
            return;
          }
          running -= lot.shares;
        } else {
          running += lot.shares;
        }
      }

      const pos = computeStockPositionFromLots(builtLots);
      finalLots = builtLots;
      finalShares = pos.netShares;
      finalAvgBuyNative = pos.avgBuyPriceNative ?? undefined;
      finalInvestedNative = pos.totalInvestedNative;
    } else {
      const parsedShares = parsePositiveOrZero(simpleShares);
      if (parsedShares === null || parsedShares <= 0) {
        setError('Enter the number of shares/units held (must be greater than 0).');
        return;
      }
      finalShares = parsedShares;
      if (simpleAvgPrice.trim() !== '') {
        const parsedAvg = parsePositiveOrZero(simpleAvgPrice);
        if (parsedAvg === null) {
          setError('Average buy price must be 0 or greater, or left blank.');
          return;
        }
        finalAvgBuyNative = parsedAvg;
        finalInvestedNative = finalShares * parsedAvg;
      }
      finalLots = existingStock?.lots ?? [];
    }

    const fallbackPriceNum = parsePositiveOrZero(manualPriceFallback);
    const resolvedUnitPrice =
      previewQuote?.price ??
      (fallbackPriceNum !== null && fallbackPriceNum > 0
        ? fallbackPriceNum
        : existingStock?.lastKnownPrice ?? finalAvgBuyNative ?? 0);

    const investedINR =
      finalInvestedNative !== null
        ? Math.round(finalInvestedNative * effectiveFxRate)
        : null;
    const currentValueINR = Math.round(finalShares * resolvedUnitPrice * effectiveFxRate);

    // Resolve primary ownerLabelId from selected household members
    const primaryMember = workspace.members.find((m) => m.uid === ownerMemberUids[0]);
    const resolvedOwnerLabelId =
      primaryMember?.ownerLabelId ??
      editingInvestment?.ownerLabelId ??
      workspace.ownerLabels[0]?.id ??
      '';

    const payload = {
      name: cleanCompany,
      assetClass: 'stocks_etf' as const,
      provider: provider.trim(),
      accountFolio: accountFolio.trim(),
      ownerLabelId: resolvedOwnerLabelId,
      ownerMemberUids:
        ownerMemberUids.length > 0 ? ownerMemberUids : undefined,
      goalTag: goalTag.trim() || undefined,
      investedAmount: investedINR,
      currentValue: currentValueINR,
      valuationDate: todayISO(),
      valuationSource: previewQuote
        ? `Live ${selectedExchange} quote (${targetYahooSymbol})`
        : `Stock holding (${targetYahooSymbol})`,
      units: finalShares,
      contributionFrequency: editingInvestment?.contributionFrequency ?? ('none' as const),
      nomineeNotes: nomineeNotes.trim() || undefined,
      statementLocation: statementLocation.trim() || undefined,
      notes: notes.trim() || undefined,
      stock: {
        symbol: cleanSymbol,
        yahooSymbol: targetYahooSymbol,
        exchange: selectedExchange,
        currency: selectedCurrency,
        companyName: cleanCompany,
        sector: sector.trim() || undefined,
        entryMode,
        lots: finalLots,
        averageBuyPrice: finalAvgBuyNative,
        lastKnownPrice: resolvedUnitPrice > 0 ? resolvedUnitPrice : undefined,
        lastKnownPriceAt:
          previewQuote?.fetchedAt ??
          (resolvedUnitPrice > 0 ? new Date().toISOString() : undefined),
        lastKnownPrevClose:
          previewQuote?.previousClose ?? existingStock?.lastKnownPrevClose,
        lastKnownFxRate:
          selectedCurrency === 'USD' ? effectiveFxRate : undefined,
      },
    };

    if (editingInvestment) {
      updateInvestment(editingInvestment.id, payload);
      onSaved?.(editingInvestment.id);
    } else {
      const created = createInvestment(payload);
      onSaved?.(created.id);
    }

    void refreshQuotes([targetYahooSymbol]);
    onClose();
  };

  const accent = selectedSymbol
    ? resolveStockAccent(selectedSymbol, selectedExchange)
    : null;

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={isEdit ? `Edit ${existingStock?.symbol}` : 'Add Live Stock / ETF'}
      subtitle="Indian (NSE/BSE) & US (NASDAQ/NYSE) · Live value = shares × market price"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="stock-holding-form">
            {isEdit ? 'Save Changes' : 'Add Stock'}
          </Button>
        </>
      }
    >
      <form
        id="stock-holding-form"
        className="form-stack"
        onSubmit={handleSubmit}
        noValidate
      >
        {/* SECTION 1: Stock Ticker & Exchange */}
        <div className="stock-drawer-section">
          <div className="stock-drawer-section-head">
            <span className="stock-drawer-section-title">1. Stock or ETF</span>
            {selectedSymbol && !isEdit ? (
              <button
                type="button"
                className="stock-custom-toggle"
                onClick={handleChangeStock}
              >
                Change stock
              </button>
            ) : null}
          </div>

          {!selectedSymbol && !customMode ? (
            <>
              <div className="stock-exchange-bar" role="group" aria-label="Filter exchange">
                {(['ALL', 'NSE', 'BSE', 'NASDAQ', 'NYSE'] as const).map((ex) => (
                  <button
                    key={ex}
                    type="button"
                    className={`stock-exchange-pill ${exchangeFilter === ex ? 'active' : ''}`.trim()}
                    onClick={() => setExchangeFilter(ex)}
                  >
                    {ex === 'ALL' ? 'All markets' : ex}
                  </button>
                ))}
              </div>

              <div className="stock-search-box">
                <Search size={15} className="stock-search-icon" aria-hidden="true" />
                <input
                  type="search"
                  className="stock-search-input"
                  placeholder="Search RELIANCE, HDFCBANK, TCS, GOOGL, AAPL, NIFTYBEES…"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  aria-label="Search stock ticker or company name"
                  autoFocus
                />
                {searching ? (
                  <Loader2 size={15} className="stock-search-spinner" aria-hidden="true" />
                ) : null}
              </div>

              <div className="stock-search-results" role="listbox" aria-label="Stock suggestions">
                {searchResults.length === 0 ? (
                  <div
                    className="text-muted"
                    style={{ padding: '14px 12px', fontSize: '0.82rem' }}
                  >
                    No catalog match for “{searchQuery}”. Use custom ticker below.
                  </div>
                ) : (
                  searchResults.map((item) => {
                    const itemAccent = resolveStockAccent(item.symbol, item.exchange);
                    return (
                      <button
                        key={item.yahooSymbol}
                        type="button"
                        role="option"
                        aria-selected={false}
                        className="stock-search-row"
                        onClick={() => handlePickResult(item)}
                      >
                        <div className="stock-search-row-left">
                          <span
                            className="stock-mini-monogram"
                            style={{
                              backgroundColor: itemAccent.softBg,
                              color: itemAccent.accent,
                              borderColor: itemAccent.border,
                            }}
                          >
                            {itemAccent.monogram}
                          </span>
                          <div style={{ minWidth: 0 }}>
                            <div className="stock-search-sym-row">
                              <span className="stock-search-sym">{item.symbol}</span>
                              <span
                                className={`stock-search-exch-tag ${
                                  item.currency === 'USD' ? 'is-us' : 'is-in'
                                }`}
                              >
                                {item.exchange} · {item.currency}
                              </span>
                              {item.instrumentType === 'ETF' ? (
                                <Badge tone="neutral">ETF</Badge>
                              ) : null}
                            </div>
                            <div className="stock-search-company truncate">
                              {item.companyName}
                              {item.sector ? ` · ${item.sector}` : ''}
                            </div>
                          </div>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>

              <button
                type="button"
                className="stock-custom-toggle"
                onClick={() => {
                  setCustomMode(true);
                  if (searchQuery.trim()) {
                    setSelectedSymbol(normalizeStockSymbol(searchQuery));
                  }
                  if (exchangeFilter !== 'ALL') {
                    setSelectedExchange(exchangeFilter);
                  }
                }}
              >
                + Can’t find it? Enter any NSE / BSE / US ticker manually
              </button>
            </>
          ) : customMode ? (
            <div className="stack-sm">
              <div className="form-grid-2">
                <SelectField
                  id="stock-custom-exch"
                  label="Exchange"
                  value={selectedExchange}
                  onChange={(e) =>
                    setSelectedExchange(e.target.value as StockExchange)
                  }
                >
                  {(Object.keys(STOCK_EXCHANGE_LABELS) as StockExchange[]).map((ex) => (
                    <option key={ex} value={ex}>
                      {STOCK_EXCHANGE_LABELS[ex]}
                    </option>
                  ))}
                </SelectField>
                <TextField
                  id="stock-custom-sym"
                  label="Ticker symbol"
                  required
                  placeholder={selectedExchange === 'NSE' ? 'e.g. BAJFINANCE' : 'e.g. NVDA'}
                  value={selectedSymbol}
                  onChange={(e) =>
                    setSelectedSymbol(e.target.value.toUpperCase())
                  }
                />
              </div>
              <TextField
                id="stock-custom-name"
                label="Company / ETF name"
                required
                placeholder="e.g. Bajaj Finance Limited"
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
              />
              <div className="flex-row flex-wrap" style={{ gap: 8 }}>
                <Button
                  variant="soft"
                  size="sm"
                  type="button"
                  disabled={!isValidStockSymbol(selectedSymbol) || quoteLoading}
                  onClick={() => {
                    setCustomMode(false);
                    void loadLiveQuotePreview(selectedSymbol, selectedExchange);
                  }}
                >
                  {quoteLoading ? (
                    <>
                      <Loader2 size={14} className="stock-search-spinner" /> Checking…
                    </>
                  ) : (
                    <>
                      <Sparkles size={14} /> Verify &amp; fetch live price
                    </>
                  )}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  type="button"
                  onClick={() => {
                    setCustomMode(false);
                    setSelectedSymbol('');
                  }}
                >
                  Back to search
                </Button>
              </div>
            </div>
          ) : (
            <div className="stock-selected-card">
              <div className="stock-selected-top">
                <div className="stock-search-row-left">
                  <span
                    className="stock-mini-monogram"
                    style={{
                      backgroundColor: accent?.softBg,
                      color: accent?.accent,
                      borderColor: accent?.border,
                      width: 40,
                      height: 40,
                      fontSize: '0.72rem',
                    }}
                  >
                    {accent?.monogram}
                  </span>
                  <div style={{ minWidth: 0 }}>
                    <div className="stock-search-sym-row">
                      <strong style={{ fontSize: '0.96rem' }}>{selectedSymbol}</strong>
                      <span
                        className={`stock-search-exch-tag ${
                          selectedCurrency === 'USD' ? 'is-us' : 'is-in'
                        }`}
                      >
                        {selectedExchange} · {selectedCurrency}
                      </span>
                      <span className="text-muted mono" style={{ fontSize: '0.7rem' }}>
                        {yahooSymbol}
                      </span>
                    </div>
                    <div className="text-secondary" style={{ fontSize: '0.82rem' }}>
                      {companyName || selectedSymbol}
                    </div>
                  </div>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  type="button"
                  disabled={quoteLoading}
                  onClick={() => void loadLiveQuotePreview(selectedSymbol, selectedExchange)}
                >
                  <RefreshCw size={13} /> {quoteLoading ? 'Fetching…' : 'Refresh'}
                </Button>
              </div>

              <div className="stock-selected-price-strip">
                {quoteLoading ? (
                  <span className="text-muted" style={{ fontSize: '0.8rem' }}>
                    Fetching live market quote…
                  </span>
                ) : previewQuote ? (
                  <>
                    <div className="flex-row" style={{ gap: 7 }}>
                      <span className="stock-live-dot" aria-hidden="true" />
                      <strong className="tabular-nums" style={{ fontSize: '0.95rem' }}>
                        {formatSharePrice(previewQuote.price, selectedCurrency)}
                      </strong>
                      {previewQuote.changePercent !== null ? (
                        <span
                          className={`tabular-nums ${
                            previewQuote.changePercent >= 0 ? 'text-positive' : 'text-danger'
                          }`}
                          style={{ fontSize: '0.78rem', fontWeight: 700 }}
                        >
                          {formatSignedPercent(previewQuote.changePercent)}
                        </span>
                      ) : null}
                    </div>
                    {selectedCurrency === 'USD' ? (
                      <span className="text-muted tabular-nums" style={{ fontSize: '0.74rem' }}>
                        ≈ {formatINR(Math.round(previewQuote.price * effectiveFxRate))} (@ ₹
                        {effectiveFxRate.toFixed(2)}/$)
                      </span>
                    ) : (
                      <span className="text-muted" style={{ fontSize: '0.73rem' }}>
                        Live quote ready
                      </span>
                    )}
                  </>
                ) : (
                  <span className="text-muted" style={{ fontSize: '0.78rem' }}>
                    {quoteHint || 'Click Refresh to preview live price, or set a fallback below.'}
                  </span>
                )}
              </div>

              {!previewQuote ? (
                <TextField
                  id="stock-fallback-price"
                  label={`Fallback share price (${selectedCurrency}, optional)`}
                  type="number"
                  step="any"
                  min={0}
                  placeholder={selectedCurrency === 'USD' ? 'e.g. 190.50' : 'e.g. 1745.00'}
                  value={manualPriceFallback}
                  onChange={(e) => setManualPriceFallback(e.target.value)}
                  help="Used only while offline or if live market feed is unavailable."
                />
              ) : null}
            </div>
          )}
        </div>

        {/* SECTION 2: Shares & Cost Basis (Lots or Quick Single Entry) */}
        <div className="stock-drawer-section">
          <div className="stock-drawer-section-head">
            <span className="stock-drawer-section-title">2. Shares &amp; cost basis</span>
          </div>

          <div className="stock-mode-switch" role="tablist" aria-label="Share entry mode">
            <button
              type="button"
              role="tab"
              aria-selected={entryMode === 'lots'}
              className={`stock-mode-btn ${entryMode === 'lots' ? 'active' : ''}`.trim()}
              onClick={() => setEntryMode('lots')}
            >
              Buy / Sell &amp; RSU Lots
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={entryMode === 'simple'}
              className={`stock-mode-btn ${entryMode === 'simple' ? 'active' : ''}`.trim()}
              onClick={() => setEntryMode('simple')}
            >
              Quick Single Entry
            </button>
          </div>

          {entryMode === 'lots' ? (
            <div className="stack-sm">
              {lotRows.map((row, idx) => (
                <div key={row.id} className="stock-lot-card">
                  <div className="stock-lot-card-head">
                    <span className="stock-lot-index">Lot #{idx + 1}</span>
                    {lotRows.length > 1 ? (
                      <Button
                        variant="ghost"
                        size="icon"
                        type="button"
                        aria-label={`Remove lot ${idx + 1}`}
                        onClick={() =>
                          setLotRows((prev) => prev.filter((item) => item.id !== row.id))
                        }
                      >
                        <Trash2 size={14} className="text-danger" />
                      </Button>
                    ) : null}
                  </div>

                  <div className="form-grid-2">
                    <SelectField
                      id={`lot-type-${row.id}`}
                      label="Transaction type"
                      value={row.type}
                      onChange={(e) =>
                        updateLotRow(row.id, { type: e.target.value as StockLotType })
                      }
                    >
                      {(Object.keys(STOCK_LOT_TYPE_LABELS) as StockLotType[]).map((t) => (
                        <option key={t} value={t}>
                          {STOCK_LOT_TYPE_LABELS[t]}
                        </option>
                      ))}
                    </SelectField>
                    <TextField
                      id={`lot-date-${row.id}`}
                      label="Date"
                      type="date"
                      required
                      value={row.date}
                      onChange={(e) => updateLotRow(row.id, { date: e.target.value })}
                    />
                  </div>

                  <div className="form-grid-2">
                    <TextField
                      id={`lot-shares-${row.id}`}
                      label="Shares / units"
                      type="number"
                      step="any"
                      min={0}
                      required
                      placeholder="e.g. 50"
                      value={row.shares}
                      onChange={(e) => updateLotRow(row.id, { shares: e.target.value })}
                    />
                    {row.type === 'bonus' ? (
                      <TextField
                        id={`lot-price-${row.id}`}
                        label={`Price (${selectedCurrency})`}
                        value="0 (Bonus / Split)"
                        disabled
                      />
                    ) : (
                      <TextField
                        id={`lot-price-${row.id}`}
                        label={
                          row.type === 'rsu_vest'
                            ? `Vest FMV / share (${selectedCurrency})`
                            : `Price / share (${selectedCurrency})`
                        }
                        type="number"
                        step="any"
                        min={0}
                        required
                        placeholder={selectedCurrency === 'USD' ? 'e.g. 155.00' : 'e.g. 1480'}
                        value={row.pricePerShare}
                        onChange={(e) =>
                          updateLotRow(row.id, { pricePerShare: e.target.value })
                        }
                      />
                    )}
                  </div>

                  <div className="form-grid-2">
                    <TextField
                      id={`lot-fees-${row.id}`}
                      label={`Fees / taxes (${selectedCurrency}, opt.)`}
                      type="number"
                      step="any"
                      min={0}
                      placeholder="0"
                      value={row.fees}
                      onChange={(e) => updateLotRow(row.id, { fees: e.target.value })}
                    />
                    <TextField
                      id={`lot-notes-${row.id}`}
                      label="Lot note (optional)"
                      placeholder="e.g. Q4 RSU vest"
                      value={row.notes}
                      onChange={(e) => updateLotRow(row.id, { notes: e.target.value })}
                    />
                  </div>
                </div>
              ))}

              <Button
                variant="secondary"
                size="sm"
                type="button"
                onClick={() => setLotRows((prev) => [...prev, makeEmptyLotRow()])}
              >
                <Plus size={14} /> Add another buy / vest / sell lot
              </Button>
            </div>
          ) : (
            <div className="form-grid-2">
              <TextField
                id="stock-simple-shares"
                label="Total shares / units held"
                type="number"
                step="any"
                min={0}
                required
                placeholder="e.g. 150"
                value={simpleShares}
                onChange={(e) => setSimpleShares(e.target.value)}
              />
              <TextField
                id="stock-simple-avg"
                label={`Avg. buy price (${selectedCurrency}, opt.)`}
                type="number"
                step="any"
                min={0}
                placeholder="Leave blank if unknown"
                value={simpleAvgPrice}
                onChange={(e) => setSimpleAvgPrice(e.target.value)}
                help="Used to compute live unrealized P&L."
              />
            </div>
          )}

          {/* Live Calculation Preview Bar */}
          {liveCalcSummary.shares > 0 ? (
            <div className="stock-calc-preview">
              <div className="stock-calc-cell">
                <span className="stock-calc-label">Net shares</span>
                <span className="stock-calc-val tabular-nums">
                  {formatShares(liveCalcSummary.shares)}
                </span>
              </div>
              <div className="stock-calc-cell">
                <span className="stock-calc-label">Avg. buy</span>
                <span className="stock-calc-val tabular-nums">
                  {liveCalcSummary.avgBuy !== null
                    ? formatSharePrice(liveCalcSummary.avgBuy, selectedCurrency)
                    : '—'}
                </span>
              </div>
              <div className="stock-calc-cell">
                <span className="stock-calc-label">
                  {previewQuote ? 'Live value' : 'Est. value'}
                </span>
                <span className="stock-calc-val tabular-nums">
                  {liveCalcSummary.valueINR !== null
                    ? formatINR(liveCalcSummary.valueINR)
                    : 'Awaiting price'}
                </span>
                {selectedCurrency === 'USD' && liveCalcSummary.valueNative !== null ? (
                  <span className="text-muted tabular-nums" style={{ fontSize: '0.7rem' }}>
                    {formatUSD(liveCalcSummary.valueNative)}
                  </span>
                ) : null}
              </div>
            </div>
          ) : null}
        </div>

        {/* SECTION 3: Broker, Owner & Family Details */}
        <div className="stock-drawer-section">
          <span className="stock-drawer-section-title">3. Broker &amp; household details</span>

          <TextField
            id="stock-broker"
            label="Broker / demat platform"
            required
            placeholder={
              selectedCurrency === 'USD'
                ? 'e.g. Morgan Stanley / E*TRADE, Charles Schwab'
                : 'e.g. Zerodha Kite, Groww, Upstox'
            }
            value={provider}
            onChange={(e) => setProvider(e.target.value)}
          />
          <div className="stock-suggest-chips">
            {brokerSuggestions.map((b) => (
              <button
                key={b}
                type="button"
                className={`stock-suggest-chip ${provider === b ? 'active' : ''}`.trim()}
                onClick={() => setProvider(b)}
              >
                {b}
              </button>
            ))}
          </div>

          <div className="stack-xs">
            <span className="field-label">Household owner(s)</span>
            <div className="stock-owner-grid">
              {workspace.members.map((m) => {
                const active = ownerMemberUids.includes(m.uid);
                return (
                  <button
                    key={m.uid}
                    type="button"
                    className={`stock-owner-pill ${active ? 'active' : ''}`.trim()}
                    onClick={() => toggleOwnerUid(m.uid)}
                  >
                    {active ? <Check size={13} /> : null}
                    <span>{m.displayName}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="form-grid-2">
            <TextField
              id="stock-goal"
              label="Goal tag (optional)"
              placeholder="e.g. Long-term Wealth, RSU"
              value={goalTag}
              onChange={(e) => setGoalTag(e.target.value)}
            />
            <TextField
              id="stock-folio"
              label="Demat / account ref (masked)"
              placeholder="e.g. IN30290249182210"
              value={accountFolio}
              onChange={(e) => setAccountFolio(e.target.value)}
            />
          </div>
          <div className="stock-suggest-chips">
            {INVESTMENT_GOAL_SUGGESTIONS.map((g) => (
              <button
                key={g}
                type="button"
                className={`stock-suggest-chip ${goalTag === g ? 'active' : ''}`.trim()}
                onClick={() => setGoalTag(g)}
              >
                {g}
              </button>
            ))}
          </div>

          <TextField
            id="stock-nominee"
            label="Nominee / beneficiary notes (optional)"
            placeholder="e.g. Spouse (100% — CDSL demat nominee)"
            value={nomineeNotes}
            onChange={(e) => setNomineeNotes(e.target.value)}
          />

          <TextField
            id="stock-stmt"
            label="Where to obtain statements (optional)"
            placeholder="e.g. Zerodha Console → Holdings / CDSL CAS"
            value={statementLocation}
            onChange={(e) => setStatementLocation(e.target.value)}
          />

          <TextAreaField
            id="stock-notes"
            label="Notes (optional)"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            warning={
              containsSensitiveCredentialHint(notes)
                ? 'Never store broker passwords, TPINs, or OTPs here.'
                : undefined
            }
          />
        </div>

        {error ? (
          <span className="field-error" role="alert">
            {error}
          </span>
        ) : null}
      </form>
    </Drawer>
  );
}
