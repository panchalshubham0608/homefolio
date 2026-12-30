import {
  resolveMarketProxyConfig,
  type MarketProxyConfig,
} from '../config/marketEnv';
import { searchCuratedCatalog } from '../features/investments/stockCatalog';
import type {
  LiveStockQuote,
  StockCurrency,
  StockExchange,
  StockSearchResult,
} from '../types/finance';
import { isValidYahooSymbol } from '../utils/validation';

export const USD_INR_YAHOO_SYMBOL = 'USDINR=X';
const REQUEST_TIMEOUT_MS = 12_000;
const MAX_BATCH_SYMBOLS = 40;

export interface FetchQuotesResult {
  quotes: Record<string, LiveStockQuote>;
  usdInrRate: number | null;
  fetchedAt: string;
  proxyMode: MarketProxyConfig['mode'];
  error?: string;
}

interface RawQuoteResponseItem {
  yahooSymbol?: unknown;
  symbol?: unknown;
  shortName?: unknown;
  currency?: unknown;
  exchangeName?: unknown;
  price?: unknown;
  previousClose?: unknown;
  change?: unknown;
  changePercent?: unknown;
  dayHigh?: unknown;
  dayLow?: unknown;
  fiftyTwoWeekHigh?: unknown;
  fiftyTwoWeekLow?: unknown;
  marketState?: unknown;
  marketTime?: unknown;
}

interface RawSearchResponseItem {
  symbol?: unknown;
  yahooSymbol?: unknown;
  exchange?: unknown;
  currency?: unknown;
  companyName?: unknown;
  sector?: unknown;
  instrumentType?: unknown;
}

function asFiniteNumber(val: unknown): number | null {
  return typeof val === 'number' && Number.isFinite(val) ? val : null;
}

function asCurrency(val: unknown): StockCurrency {
  return val === 'USD' ? 'USD' : 'INR';
}

function asExchange(val: unknown): StockExchange | null {
  if (val === 'NSE' || val === 'BSE' || val === 'NASDAQ' || val === 'NYSE') {
    return val;
  }
  return null;
}

async function fetchJsonWithTimeout(
  url: string,
  options: {
    authToken?: string | null;
    signal?: AbortSignal;
  } = {}
): Promise<unknown> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  const onExternalAbort = () => controller.abort();
  options.signal?.addEventListener('abort', onExternalAbort, { once: true });

  try {
    const headers: Record<string, string> = {
      Accept: 'application/json',
    };
    if (options.authToken) {
      headers.Authorization = `Bearer ${options.authToken}`;
    }

    const response = await fetch(url, {
      method: 'GET',
      headers,
      cache: 'no-store',
      signal: controller.signal,
    });

    if (response.status === 401 || response.status === 403) {
      throw new Error('MARKET_AUTH_FAILED');
    }
    if (response.status === 429) {
      throw new Error('MARKET_RATE_LIMITED');
    }
    if (!response.ok) {
      throw new Error(`MARKET_HTTP_${response.status}`);
    }

    return await response.json();
  } finally {
    window.clearTimeout(timer);
    options.signal?.removeEventListener('abort', onExternalAbort);
  }
}

/**
 * Fetches live USD -> INR FX rate from Frankfurter (ECB public HTTPS API)
 * as a clean fallback when USDINR=X isn't returned by the market proxy.
 * Strictly sends zero user or portfolio data.
 */
async function fetchFallbackUsdInrRate(signal?: AbortSignal): Promise<number | null> {
  try {
    const data = (await fetchJsonWithTimeout(
      'https://api.frankfurter.dev/v1/latest?base=USD&symbols=INR',
      { signal }
    )) as { rates?: { INR?: unknown } };
    const rate = asFiniteNumber(data?.rates?.INR);
    return rate && rate > 20 && rate < 250 ? rate : null;
  } catch {
    return null;
  }
}

function parseQuoteItem(
  raw: RawQuoteResponseItem,
  fetchedAt: string
): LiveStockQuote | null {
  const yahooSymbol =
    typeof raw.yahooSymbol === 'string' ? raw.yahooSymbol.trim().toUpperCase() : '';
  const price = asFiniteNumber(raw.price);
  if (!yahooSymbol || !isValidYahooSymbol(yahooSymbol) || price === null || price <= 0) {
    return null;
  }

  const previousClose = asFiniteNumber(raw.previousClose);
  const rawChange = asFiniteNumber(raw.change);
  const change =
    rawChange !== null
      ? rawChange
      : previousClose !== null && previousClose > 0
        ? Math.round((price - previousClose) * 100) / 100
        : null;
  const rawChangePct = asFiniteNumber(raw.changePercent);
  const changePercent =
    rawChangePct !== null
      ? rawChangePct
      : change !== null && previousClose !== null && previousClose > 0
        ? (change / previousClose) * 100
        : null;

  return {
    yahooSymbol,
    symbol:
      typeof raw.symbol === 'string' && raw.symbol.trim()
        ? raw.symbol.trim().toUpperCase()
        : yahooSymbol.replace(/\.(NS|BO)$/i, ''),
    shortName:
      typeof raw.shortName === 'string' ? raw.shortName.trim().slice(0, 120) : undefined,
    currency: asCurrency(raw.currency),
    exchangeName:
      typeof raw.exchangeName === 'string'
        ? raw.exchangeName.trim().slice(0, 32)
        : undefined,
    price,
    previousClose,
    change,
    changePercent,
    dayHigh: asFiniteNumber(raw.dayHigh),
    dayLow: asFiniteNumber(raw.dayLow),
    fiftyTwoWeekHigh: asFiniteNumber(raw.fiftyTwoWeekHigh),
    fiftyTwoWeekLow: asFiniteNumber(raw.fiftyTwoWeekLow),
    marketState:
      typeof raw.marketState === 'string'
        ? raw.marketState.trim().toUpperCase().slice(0, 24)
        : undefined,
    marketTime:
      typeof raw.marketTime === 'string' ? raw.marketTime.trim().slice(0, 40) : undefined,
    fetchedAt,
  };
}

/**
 * Fetches live stock quotes strictly for an authenticated user session.
 * Never transmits quantities, buy prices, or user identifiers in the query;
 * only validated ticker symbols are requested.
 */
export async function fetchLiveStockQuotes(params: {
  isAuthenticated: boolean;
  yahooSymbols: string[];
  includeUsdInr: boolean;
  householdProxyUrl?: string;
  getAuthToken?: () => Promise<string | null>;
  signal?: AbortSignal;
}): Promise<FetchQuotesResult> {
  const fetchedAt = new Date().toISOString();
  const proxy = resolveMarketProxyConfig(params.householdProxyUrl);

  // Hard auth gate: never fetch live market prices when signed out or vault locked
  if (!params.isAuthenticated) {
    return {
      quotes: {},
      usdInrRate: null,
      fetchedAt,
      proxyMode: proxy.mode,
    };
  }

  const sanitized = Array.from(
    new Set(
      params.yahooSymbols
        .map((s) => s.trim().toUpperCase())
        .filter((s) => isValidYahooSymbol(s))
    )
  ).slice(0, MAX_BATCH_SYMBOLS);

  if (sanitized.length === 0) {
    return {
      quotes: {},
      usdInrRate: null,
      fetchedAt,
      proxyMode: proxy.mode,
    };
  }

  const requestSymbols = params.includeUsdInr
    ? Array.from(new Set([...sanitized, USD_INR_YAHOO_SYMBOL]))
    : sanitized;

  if (!proxy.baseUrl) {
    const usdInrRate = params.includeUsdInr
      ? await fetchFallbackUsdInrRate(params.signal)
      : null;
    return {
      quotes: {},
      usdInrRate,
      fetchedAt,
      proxyMode: 'unconfigured',
      error: 'LIVE_PROXY_NOT_CONFIGURED',
    };
  }

  let authToken: string | null = null;
  if (proxy.requiresAuthHeader && params.getAuthToken) {
    try {
      authToken = await params.getAuthToken();
    } catch {
      authToken = null;
    }
  }

  try {
    const url = `${proxy.baseUrl}/quotes?symbols=${encodeURIComponent(
      requestSymbols.join(',')
    )}`;
    const payload = (await fetchJsonWithTimeout(url, {
      authToken,
      signal: params.signal,
    })) as { quotes?: unknown; usdInrRate?: unknown };

    const rawList = Array.isArray(payload?.quotes)
      ? (payload.quotes as RawQuoteResponseItem[])
      : [];

    const quotes: Record<string, LiveStockQuote> = {};
    let usdInrRate = asFiniteNumber(payload?.usdInrRate);

    for (const item of rawList) {
      const parsed = parseQuoteItem(item, fetchedAt);
      if (!parsed) continue;
      if (parsed.yahooSymbol === USD_INR_YAHOO_SYMBOL) {
        if (parsed.price > 20 && parsed.price < 250) {
          usdInrRate = parsed.price;
        }
        continue;
      }
      quotes[parsed.yahooSymbol] = parsed;
    }

    if (params.includeUsdInr && usdInrRate === null) {
      usdInrRate = await fetchFallbackUsdInrRate(params.signal);
    }

    return {
      quotes,
      usdInrRate,
      fetchedAt,
      proxyMode: proxy.mode,
    };
  } catch (err: unknown) {
    const code = err instanceof Error ? err.message : 'MARKET_FETCH_ERROR';
    const usdInrRate = params.includeUsdInr
      ? await fetchFallbackUsdInrRate(params.signal)
      : null;
    return {
      quotes: {},
      usdInrRate,
      fetchedAt,
      proxyMode: proxy.mode,
      error: code,
    };
  }
}

/**
 * Searches Indian (NSE/BSE) & US (NASDAQ/NYSE) tickers by merging instant local
 * curated catalog matches with live authenticated proxy search results.
 */
export async function searchStocksHybrid(params: {
  isAuthenticated: boolean;
  query: string;
  exchangeFilter: StockExchange | 'ALL';
  householdProxyUrl?: string;
  getAuthToken?: () => Promise<string | null>;
  signal?: AbortSignal;
}): Promise<StockSearchResult[]> {
  const catalogHits = searchCuratedCatalog(params.query, params.exchangeFilter, 12);
  const trimmed = params.query.trim();

  if (!params.isAuthenticated || trimmed.length < 2) {
    return catalogHits;
  }

  const proxy = resolveMarketProxyConfig(params.householdProxyUrl);
  if (!proxy.baseUrl) {
    return catalogHits;
  }

  let authToken: string | null = null;
  if (proxy.requiresAuthHeader && params.getAuthToken) {
    try {
      authToken = await params.getAuthToken();
    } catch {
      authToken = null;
    }
  }

  try {
    const safeQuery = trimmed.slice(0, 60);
    const url = `${proxy.baseUrl}/search?q=${encodeURIComponent(
      safeQuery
    )}&exchange=${encodeURIComponent(params.exchangeFilter)}`;
    const payload = (await fetchJsonWithTimeout(url, {
      authToken,
      signal: params.signal,
    })) as { results?: unknown };

    const rawList = Array.isArray(payload?.results)
      ? (payload.results as RawSearchResponseItem[])
      : [];

    const merged = new Map<string, StockSearchResult>();
    for (const entry of catalogHits) {
      merged.set(entry.yahooSymbol, entry);
    }

    for (const raw of rawList) {
      const exchange = asExchange(raw.exchange);
      const yahooSymbol =
        typeof raw.yahooSymbol === 'string' ? raw.yahooSymbol.trim().toUpperCase() : '';
      const symbol =
        typeof raw.symbol === 'string' ? raw.symbol.trim().toUpperCase() : '';
      const companyName =
        typeof raw.companyName === 'string' ? raw.companyName.trim().slice(0, 120) : '';

      if (!exchange || !yahooSymbol || !symbol || !companyName) continue;
      if (!isValidYahooSymbol(yahooSymbol)) continue;
      if (params.exchangeFilter !== 'ALL' && exchange !== params.exchangeFilter) continue;

      if (!merged.has(yahooSymbol)) {
        merged.set(yahooSymbol, {
          symbol,
          yahooSymbol,
          exchange,
          currency: exchange === 'NSE' || exchange === 'BSE' ? 'INR' : 'USD',
          companyName,
          sector:
            typeof raw.sector === 'string' && raw.sector.trim()
              ? raw.sector.trim().slice(0, 60)
              : undefined,
          instrumentType: raw.instrumentType === 'ETF' ? 'ETF' : 'EQUITY',
          source: 'live',
        });
      }
    }

    return Array.from(merged.values()).slice(0, 16);
  } catch {
    return catalogHits;
  }
}

export async function testMarketProxyConnection(params: {
  proxyUrl: string;
  getAuthToken?: () => Promise<string | null>;
}): Promise<{ ok: boolean; message: string; samplePrice?: number }> {
  const res = await fetchLiveStockQuotes({
    isAuthenticated: true,
    yahooSymbols: ['RELIANCE.NS', 'GOOGL'],
    includeUsdInr: true,
    householdProxyUrl: params.proxyUrl,
    getAuthToken: params.getAuthToken,
  });

  if (res.error) {
    if (res.error === 'MARKET_AUTH_FAILED') {
      return {
        ok: false,
        message:
          'Proxy rejected authentication. Confirm FIREBASE_PROJECT_ID matches your Firebase project.',
      };
    }
    if (res.error === 'MARKET_RATE_LIMITED') {
      return { ok: false, message: 'Proxy rate limit reached. Try again in a minute.' };
    }
    return {
      ok: false,
      message:
        'Could not reach the market proxy. Verify the HTTPS URL and ALLOWED_ORIGINS setting.',
    };
  }

  const sample = res.quotes['RELIANCE.NS'] ?? res.quotes.GOOGL;
  if (!sample) {
    return {
      ok: false,
      message: 'Connected to proxy, but no quotes were returned.',
    };
  }

  return {
    ok: true,
    message: `Connected! Live quote received (${sample.symbol}${
      res.usdInrRate ? ` · USD/INR ₹${res.usdInrRate.toFixed(2)}` : ''
    }).`,
    samplePrice: sample.price,
  };
}
