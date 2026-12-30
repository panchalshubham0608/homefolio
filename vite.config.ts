import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

// https://vite.dev/config/
// Security note: Dev and preview servers bind strictly to 127.0.0.1 (never 0.0.0.0).
// Cross-Origin-Opener-Policy uses `same-origin-allow-popups` so Firebase Google Sign-In
// popups can close and return auth results cleanly.
// Referrer-Policy uses `strict-origin-when-cross-origin` so API key HTTP referrer
// restrictions continue to work without leaking paths or query parameters.
const securityHeaders = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
};

const VALID_YAHOO_SYMBOL_RE = /^[A-Z0-9^][A-Z0-9.&=_-]{0,23}$/;
const YAHOO_USER_AGENT = 'Mozilla/5.0 (compatible; HomefolioLocalDev/1.0)';
const DEV_CACHE_TTL_MS = 20_000;

interface CachedQuoteEntry {
  expiresAt: number;
  data: Record<string, unknown>;
}

/**
 * Local-only Vite middleware for live NSE/BSE/US stock quotes & symbol search during
 * development on 127.0.0.1. Production deployments on GitHub Pages route through the
 * Firebase-authenticated Cloudflare Worker in `workers/market-proxy/`.
 *
 * TODO(security): Local dev middleware runs strictly on loopback 127.0.0.1 without
 * Firebase JWT verification so offline/local testing works smoothly; production
 * `workers/market-proxy/worker.js` enforces RS256 Firebase ID token verification,
 * strict origin allow-list, and per-UID rate limiting.
 */
function homefolioLocalMarketProxy(): Plugin {
  const quoteCache = new Map<string, CachedQuoteEntry>();

  const fetchYahooChartQuote = async (symbol: string) => {
    const cached = quoteCache.get(symbol);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data;
    }

    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
      symbol
    )}?interval=1d&range=1d`;
    const res = await fetch(url, {
      headers: {
        'User-Agent': YAHOO_USER_AGENT,
        Accept: 'application/json',
      },
    });
    if (!res.ok) return null;

    const json = (await res.json()) as {
      chart?: {
        result?: Array<{
          meta?: Record<string, unknown>;
        }>;
      };
    };
    const meta = json?.chart?.result?.[0]?.meta;
    if (!meta || typeof meta.regularMarketPrice !== 'number') return null;

    const price = meta.regularMarketPrice;
    const previousClose =
      typeof meta.previousClose === 'number'
        ? meta.previousClose
        : typeof meta.chartPreviousClose === 'number'
          ? meta.chartPreviousClose
          : null;
    const change =
      previousClose !== null && previousClose > 0
        ? Math.round((price - previousClose) * 100) / 100
        : null;
    const changePercent =
      change !== null && previousClose !== null && previousClose > 0
        ? (change / previousClose) * 100
        : null;
    const marketTime =
      typeof meta.regularMarketTime === 'number'
        ? new Date(meta.regularMarketTime * 1000).toISOString()
        : undefined;

    const data: Record<string, unknown> = {
      yahooSymbol: symbol,
      symbol: symbol.replace(/\.(NS|BO)$/i, ''),
      shortName:
        typeof meta.shortName === 'string'
          ? meta.shortName
          : typeof meta.longName === 'string'
            ? meta.longName
            : symbol,
      currency: meta.currency === 'USD' ? 'USD' : 'INR',
      exchangeName:
        typeof meta.fullExchangeName === 'string'
          ? meta.fullExchangeName
          : typeof meta.exchangeName === 'string'
            ? meta.exchangeName
            : undefined,
      price,
      previousClose,
      change,
      changePercent,
      dayHigh:
        typeof meta.regularMarketDayHigh === 'number'
          ? meta.regularMarketDayHigh
          : null,
      dayLow:
        typeof meta.regularMarketDayLow === 'number'
          ? meta.regularMarketDayLow
          : null,
      fiftyTwoWeekHigh:
        typeof meta.fiftyTwoWeekHigh === 'number' ? meta.fiftyTwoWeekHigh : null,
      fiftyTwoWeekLow:
        typeof meta.fiftyTwoWeekLow === 'number' ? meta.fiftyTwoWeekLow : null,
      marketState:
        typeof meta.marketState === 'string' ? meta.marketState : undefined,
      marketTime,
    };

    quoteCache.set(symbol, { expiresAt: Date.now() + DEV_CACHE_TTL_MS, data });
    return data;
  };

  const fetchYahooSearch = async (query: string, exchangeFilter: string) => {
    const url = `https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(
      query
    )}&quotesCount=14&newsCount=0&enableFuzzyQuery=false`;
    const res = await fetch(url, {
      headers: {
        'User-Agent': YAHOO_USER_AGENT,
        Accept: 'application/json',
      },
    });
    if (!res.ok) return [];

    const json = (await res.json()) as {
      quotes?: Array<Record<string, unknown>>;
    };
    const quotes = Array.isArray(json?.quotes) ? json.quotes : [];
    const results: Array<Record<string, unknown>> = [];

    for (const q of quotes) {
      const quoteType = typeof q.quoteType === 'string' ? q.quoteType : '';
      if (quoteType !== 'EQUITY' && quoteType !== 'ETF') continue;

      const rawSym = typeof q.symbol === 'string' ? q.symbol.trim().toUpperCase() : '';
      if (!VALID_YAHOO_SYMBOL_RE.test(rawSym)) continue;

      const ex = typeof q.exchange === 'string' ? q.exchange.toUpperCase() : '';
      const exDisp = typeof q.exchDisp === 'string' ? q.exchDisp.toUpperCase() : '';

      let mappedExchange: 'NSE' | 'BSE' | 'NASDAQ' | 'NYSE' | null = null;
      if (rawSym.endsWith('.NS') || ex === 'NSI') mappedExchange = 'NSE';
      else if (rawSym.endsWith('.BO') || ex === 'BSE' || ex === 'BOM') mappedExchange = 'BSE';
      else if (ex === 'NMS' || ex === 'NGM' || ex === 'NCM' || exDisp.includes('NASDAQ')) {
        mappedExchange = 'NASDAQ';
      } else if (
        ex === 'NYQ' ||
        ex === 'PCX' ||
        ex === 'ASE' ||
        exDisp === 'NYSE' ||
        exDisp === 'NYSEARCA'
      ) {
        mappedExchange = 'NYSE';
      }

      if (!mappedExchange) continue;
      if (exchangeFilter !== 'ALL' && mappedExchange !== exchangeFilter) continue;

      const companyName =
        typeof q.longname === 'string' && q.longname.trim()
          ? q.longname.trim()
          : typeof q.shortname === 'string' && q.shortname.trim()
            ? q.shortname.trim()
            : rawSym;

      results.push({
        symbol: rawSym.replace(/\.(NS|BO)$/i, ''),
        yahooSymbol: rawSym,
        exchange: mappedExchange,
        currency: mappedExchange === 'NSE' || mappedExchange === 'BSE' ? 'INR' : 'USD',
        companyName,
        sector: typeof q.sector === 'string' ? q.sector : undefined,
        instrumentType: quoteType === 'ETF' ? 'ETF' : 'EQUITY',
      });
    }

    return results;
  };

  const attachMiddleware = (middlewares: {
    use: (
      handler: (
        req: { method?: string; url?: string },
        res: {
          statusCode: number;
          setHeader: (name: string, val: string) => void;
          end: (body: string) => void;
        },
        next: () => void
      ) => void
    ) => void;
  }) => {
    middlewares.use((req, res, next) => {
      const reqUrl = req.url ?? '';
      const isQuotes =
        reqUrl.startsWith('/homefolio/api/market/quotes') ||
        reqUrl.startsWith('/api/market/quotes');
      const isSearch =
        reqUrl.startsWith('/homefolio/api/market/search') ||
        reqUrl.startsWith('/api/market/search');

      if (!isQuotes && !isSearch) {
        next();
        return;
      }

      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('X-Content-Type-Options', 'nosniff');

      if (req.method !== 'GET') {
        res.statusCode = 405;
        res.end(JSON.stringify({ error: 'Method not allowed' }));
        return;
      }

      void (async () => {
        try {
          const parsed = new URL(reqUrl, 'http://127.0.0.1');
          if (isQuotes) {
            const rawSymbols = (parsed.searchParams.get('symbols') ?? '')
              .split(',')
              .map((s) => s.trim().toUpperCase())
              .filter((s) => VALID_YAHOO_SYMBOL_RE.test(s));
            const uniqueSymbols = Array.from(new Set(rawSymbols)).slice(0, 40);
            if (uniqueSymbols.length === 0) {
              res.statusCode = 400;
              res.end(JSON.stringify({ error: 'No valid symbols provided' }));
              return;
            }
            const settled = await Promise.allSettled(
              uniqueSymbols.map((sym) => fetchYahooChartQuote(sym))
            );
            const quotes = settled
              .filter(
                (
                  item
                ): item is PromiseFulfilledResult<Record<string, unknown> | null> =>
                  item.status === 'fulfilled'
              )
              .map((item) => item.value)
              .filter((item): item is Record<string, unknown> => item !== null);
            const fxQuote = quotes.find((q) => q.yahooSymbol === 'USDINR=X');
            res.statusCode = 200;
            res.end(
              JSON.stringify({
                quotes,
                usdInrRate:
                  fxQuote && typeof fxQuote.price === 'number' ? fxQuote.price : null,
              })
            );
            return;
          }

          const query = (parsed.searchParams.get('q') ?? '').trim().slice(0, 60);
          const exchange = (parsed.searchParams.get('exchange') ?? 'ALL').toUpperCase();
          if (query.length < 2) {
            res.statusCode = 200;
            res.end(JSON.stringify({ results: [] }));
            return;
          }
          const results = await fetchYahooSearch(query, exchange);
          res.statusCode = 200;
          res.end(JSON.stringify({ results }));
        } catch {
          res.statusCode = 502;
          res.end(JSON.stringify({ error: 'Market data upstream unavailable' }));
        }
      })();
    });
  };

  return {
    name: 'homefolio-local-market-proxy',
    configureServer(server) {
      attachMiddleware(server.middlewares);
    },
    configurePreviewServer(server) {
      attachMiddleware(server.middlewares);
    },
  };
}

export default defineConfig({
  base: '/homefolio/',
  plugins: [react(), homefolioLocalMarketProxy()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    headers: securityHeaders,
  },
  preview: {
    host: '127.0.0.1',
    port: 4173,
    headers: securityHeaders,
  },
});
