import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  resolveMarketProxyConfig,
  type MarketProxyMode,
} from '../config/marketEnv';
import { isLiveStockInvestment } from '../features/investments/stockMath';
import {
  fetchLiveStockQuotes,
  searchStocksHybrid,
  testMarketProxyConnection,
} from '../services/marketDataService';
import type {
  LiveStockQuote,
  StockCurrency,
  StockExchange,
  StockSearchResult,
} from '../types/finance';
import { useHousehold } from './HouseholdContext';

const AUTO_REFRESH_INTERVAL_MS = 60_000;
const VISIBILITY_STALE_MS = 45_000;

interface MarketQuotesContextValue {
  quotesBySymbol: ReadonlyMap<string, LiveStockQuote>;
  usdInrRate: number | null;
  loading: boolean;
  lastSyncedAt: string | null;
  error: string | null;
  proxyMode: MarketProxyMode;
  /** Strictly true ONLY when the user is signed in and the vault is unlocked. */
  isLiveEnabled: boolean;
  refreshQuotes: (extraSymbols?: string[]) => Promise<void>;
  fetchSingleQuote: (
    yahooSymbol: string,
    currency: StockCurrency
  ) => Promise<{ quote: LiveStockQuote | null; usdInrRate: number | null; error?: string }>;
  searchStocks: (
    query: string,
    exchangeFilter: StockExchange | 'ALL',
    signal?: AbortSignal
  ) => Promise<StockSearchResult[]>;
  testProxyUrl: (proxyUrl: string) => Promise<{ ok: boolean; message: string }>;
}

const MarketQuotesContext = createContext<MarketQuotesContextValue | null>(null);

/**
 * Provides authenticated live NSE/BSE/US stock quotes and USD/INR FX rates.
 *
 * Security & privacy guarantees:
 * - Fetches live prices STRICTLY when the user is authenticated and their vault is unlocked.
 * - Immediately purges all in-memory quote state on sign-out or vault lock.
 * - Sends only ticker symbols; share quantities and portfolio totals never leave the browser.
 */
export function MarketQuotesProvider({ children }: { children: ReactNode }) {
  const { authMode, vaultStatus, workspace, getFirebaseIdToken } = useHousehold();

  const [quotesMap, setQuotesMap] = useState<Map<string, LiveStockQuote>>(() => new Map());
  const [usdInrRate, setUsdInrRate] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const isLiveEnabled =
    authMode === 'authenticated' &&
    (vaultStatus === 'unlocked' || vaultStatus === 'not_applicable');

  const householdProxyUrl = workspace.household.settings.marketDataProxyUrl;
  const proxyConfig = useMemo(
    () => resolveMarketProxyConfig(householdProxyUrl),
    [householdProxyUrl]
  );

  // Deduplicated list of active tracked stock yahooSymbols + whether any USD stock exists
  const { trackedSymbols, trackedKey, hasUsdStocks } = useMemo(() => {
    const syms: string[] = [];
    let usd = false;
    for (const inv of workspace.investments) {
      if (inv.status !== 'active') continue;
      if (!isLiveStockInvestment(inv)) continue;
      syms.push(inv.stock.yahooSymbol.toUpperCase());
      if (inv.stock.currency === 'USD') usd = true;
    }
    const unique = Array.from(new Set(syms)).sort();
    return {
      trackedSymbols: unique,
      trackedKey: unique.join(','),
      hasUsdStocks: usd,
    };
  }, [workspace.investments]);

  const lastFetchTimeMsRef = useRef<number>(0);
  const abortRef = useRef<AbortController | null>(null);

  // Purge all cached market quotes immediately when signed out or vault locked
  useEffect(() => {
    if (!isLiveEnabled) {
      abortRef.current?.abort();
      abortRef.current = null;
      setQuotesMap(new Map());
      setUsdInrRate(null);
      setLastSyncedAt(null);
      setError(null);
      setLoading(false);
      lastFetchTimeMsRef.current = 0;
    }
  }, [isLiveEnabled]);

  const refreshQuotes = useCallback(
    async (extraSymbols?: string[]) => {
      if (!isLiveEnabled) return;

      const combined = Array.from(
        new Set([
          ...trackedSymbols,
          ...(extraSymbols ?? []).map((s) => s.trim().toUpperCase()).filter(Boolean),
        ])
      );

      if (combined.length === 0) {
        setError(null);
        return;
      }

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setLoading(true);
      try {
        const res = await fetchLiveStockQuotes({
          isAuthenticated: isLiveEnabled,
          yahooSymbols: combined,
          includeUsdInr: hasUsdStocks,
          householdProxyUrl,
          getAuthToken: getFirebaseIdToken,
          signal: controller.signal,
        });

        if (controller.signal.aborted) return;

        if (Object.keys(res.quotes).length > 0) {
          setQuotesMap((prev) => {
            const next = new Map(prev);
            for (const [sym, quote] of Object.entries(res.quotes)) {
              next.set(sym, quote);
            }
            return next;
          });
          setLastSyncedAt(res.fetchedAt);
          lastFetchTimeMsRef.current = Date.now();
        }
        if (res.usdInrRate !== null) {
          setUsdInrRate(res.usdInrRate);
        }
        setError(res.error ?? null);
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    },
    [
      isLiveEnabled,
      trackedSymbols,
      hasUsdStocks,
      householdProxyUrl,
      getFirebaseIdToken,
    ]
  );

  // Initial fetch upon login/unlock and whenever tracked symbols or proxy config changes
  useEffect(() => {
    if (!isLiveEnabled || trackedSymbols.length === 0) return;
    void refreshQuotes();
    return () => {
      abortRef.current?.abort();
    };
  }, [isLiveEnabled, trackedKey, hasUsdStocks, householdProxyUrl, refreshQuotes, trackedSymbols.length]);

  // Periodic live refresh every 60s while tab is visible + refresh on tab focus when stale
  useEffect(() => {
    if (
      !isLiveEnabled ||
      trackedSymbols.length === 0 ||
      proxyConfig.mode === 'unconfigured'
    ) {
      return;
    }

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void refreshQuotes();
      }
    }, AUTO_REFRESH_INTERVAL_MS);

    const handleVisibility = () => {
      if (
        document.visibilityState === 'visible' &&
        Date.now() - lastFetchTimeMsRef.current > VISIBILITY_STALE_MS
      ) {
        void refreshQuotes();
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [isLiveEnabled, trackedSymbols.length, proxyConfig.mode, refreshQuotes]);

  const fetchSingleQuote = useCallback(
    async (yahooSymbol: string, currency: StockCurrency) => {
      if (!isLiveEnabled) {
        return { quote: null, usdInrRate: null, error: 'NOT_AUTHENTICATED' };
      }
      const norm = yahooSymbol.trim().toUpperCase();
      const res = await fetchLiveStockQuotes({
        isAuthenticated: isLiveEnabled,
        yahooSymbols: [norm],
        includeUsdInr: currency === 'USD',
        householdProxyUrl,
        getAuthToken: getFirebaseIdToken,
      });

      const found = res.quotes[norm] ?? null;
      if (found) {
        setQuotesMap((prev) => {
          const next = new Map(prev);
          next.set(norm, found);
          return next;
        });
      }
      if (res.usdInrRate !== null) {
        setUsdInrRate(res.usdInrRate);
      }
      return {
        quote: found,
        usdInrRate: res.usdInrRate ?? usdInrRate,
        error: res.error,
      };
    },
    [isLiveEnabled, householdProxyUrl, getFirebaseIdToken, usdInrRate]
  );

  const searchStocks = useCallback(
    async (
      query: string,
      exchangeFilter: StockExchange | 'ALL',
      signal?: AbortSignal
    ): Promise<StockSearchResult[]> => {
      return searchStocksHybrid({
        isAuthenticated: isLiveEnabled,
        query,
        exchangeFilter,
        householdProxyUrl,
        getAuthToken: getFirebaseIdToken,
        signal,
      });
    },
    [isLiveEnabled, householdProxyUrl, getFirebaseIdToken]
  );

  const testProxyUrl = useCallback(
    async (proxyUrl: string) => {
      return testMarketProxyConnection({
        proxyUrl,
        getAuthToken: getFirebaseIdToken,
      });
    },
    [getFirebaseIdToken]
  );

  const value: MarketQuotesContextValue = useMemo(
    () => ({
      quotesBySymbol: quotesMap,
      usdInrRate,
      loading,
      lastSyncedAt,
      error,
      proxyMode: proxyConfig.mode,
      isLiveEnabled,
      refreshQuotes,
      fetchSingleQuote,
      searchStocks,
      testProxyUrl,
    }),
    [
      quotesMap,
      usdInrRate,
      loading,
      lastSyncedAt,
      error,
      proxyConfig.mode,
      isLiveEnabled,
      refreshQuotes,
      fetchSingleQuote,
      searchStocks,
      testProxyUrl,
    ]
  );

  return (
    <MarketQuotesContext.Provider value={value}>
      {children}
    </MarketQuotesContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useMarketQuotes(): MarketQuotesContextValue {
  const ctx = useContext(MarketQuotesContext);
  if (!ctx) {
    throw new Error('useMarketQuotes must be used within MarketQuotesProvider');
  }
  return ctx;
}
