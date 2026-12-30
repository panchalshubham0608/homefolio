/**
 * Homefolio Authenticated Market Quote Proxy (Cloudflare Worker)
 *
 * Serves live NSE/BSE/NASDAQ/NYSE stock quotes, USD/INR FX, and ticker search
 * exclusively to authenticated Homefolio Firebase users.
 *
 * Security guarantees:
 * - Verifies Firebase Auth ID tokens (RS256) against Google's official JWKS;
 *   rejects `none` and all non-RS256 algorithms, checks `aud`, `iss`, `exp`, `iat`, `sub`.
 * - Enforces a strict CORS origin allow-list (`ALLOWED_ORIGINS`); never uses `*`.
 * - Enforces allow-list HTTP methods (`GET`, `OPTIONS`) and strict ticker symbol regex.
 * - Per-user sliding-window rate limiting (60 requests/min per UID).
 * - Never receives or stores share counts, buy prices, or portfolio values.
 */

const JWKS_URL =
  'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
const VALID_YAHOO_SYMBOL_RE = /^[A-Z0-9^][A-Z0-9.&=_-]{0,23}$/;
const YAHOO_USER_AGENT = 'Mozilla/5.0 (compatible; HomefolioQuoteProxy/1.0)';
const QUOTE_CACHE_TTL_MS = 25_000;
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 60;

let jwksCache = { expiresAt: 0, keys: new Map() };
const quoteCache = new Map();
const rateLimitBuckets = new Map();

function base64UrlToUint8Array(b64url) {
  const padded = b64url.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  const bin = atob(padded + '='.repeat(padLen));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

function decodeJwtPart(part) {
  const bytes = base64UrlToUint8Array(part);
  return JSON.parse(new TextDecoder().decode(bytes));
}

async function getFirebasePublicKey(kid) {
  if (jwksCache.expiresAt > Date.now() && jwksCache.keys.has(kid)) {
    return jwksCache.keys.get(kid);
  }

  const res = await fetch(JWKS_URL);
  if (!res.ok) {
    throw new Error('Failed to load Firebase JWKS');
  }

  const cc = res.headers.get('cache-control') || '';
  const maxAgeMatch = cc.match(/max-age=(\d+)/i);
  const ttlSec = maxAgeMatch ? Math.max(300, Math.min(86400, Number(maxAgeMatch[1]))) : 3600;
  const jwks = await res.json();
  const nextKeys = new Map();

  for (const jwk of jwks.keys || []) {
    if (!jwk.kid || jwk.kty !== 'RSA') continue;
    const cryptoKey = await crypto.subtle.importKey(
      'jwk',
      jwk,
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['verify']
    );
    nextKeys.set(jwk.kid, cryptoKey);
  }

  jwksCache = {
    expiresAt: Date.now() + ttlSec * 1000,
    keys: nextKeys,
  };
  return nextKeys.get(kid) || null;
}

/**
 * Verifies a Firebase Auth ID token using hardcoded RS256 verification.
 * Returns the verified `uid` (`sub`) or `null` if invalid/expired.
 */
async function verifyFirebaseIdToken(authHeader, projectId) {
  if (!authHeader || !authHeader.startsWith('Bearer ') || !projectId) {
    return null;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  const parts = token.split('.');
  if (parts.length !== 3) return null;

  try {
    const header = decodeJwtPart(parts[0]);
    // Hardcoded RS256 check: never trust `none` or arbitrary algorithms from the token header
    if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) {
      return null;
    }

    const payload = decodeJwtPart(parts[1]);
    const nowSec = Math.floor(Date.now() / 1000);
    const expectedIss = `https://securetoken.google.com/${projectId}`;

    if (
      payload.aud !== projectId ||
      payload.iss !== expectedIss ||
      typeof payload.sub !== 'string' ||
      payload.sub.length === 0 ||
      payload.sub.length > 128 ||
      typeof payload.exp !== 'number' ||
      payload.exp <= nowSec ||
      typeof payload.iat !== 'number' ||
      payload.iat > nowSec + 300
    ) {
      return null;
    }

    const publicKey = await getFirebasePublicKey(header.kid);
    if (!publicKey) return null;

    const signingInput = new TextEncoder().encode(`${parts[0]}.${parts[1]}`);
    const signature = base64UrlToUint8Array(parts[2]);
    const verified = await crypto.subtle.verify(
      { name: 'RSASSA-PKCS1-v1_5' },
      publicKey,
      signature,
      signingInput
    );
    return verified ? payload.sub : null;
  } catch {
    return null;
  }
}

function checkRateLimit(uid) {
  const now = Date.now();
  const windowStart = now - RATE_LIMIT_WINDOW_MS;
  const timestamps = (rateLimitBuckets.get(uid) || []).filter((ts) => ts > windowStart);
  if (timestamps.length >= RATE_LIMIT_MAX_REQUESTS) {
    rateLimitBuckets.set(uid, timestamps);
    return false;
  }
  timestamps.push(now);
  rateLimitBuckets.set(uid, timestamps);
  return true;
}

function resolveAllowedOrigin(request, env) {
  const origin = request.headers.get('Origin');
  if (!origin) return null;
  const allowedList = String(env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
  return allowedList.includes(origin) ? origin : null;
}

function buildHeaders(allowedOrigin) {
  const headers = new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Cache-Control': 'private, max-age=20',
  });
  if (allowedOrigin) {
    headers.set('Access-Control-Allow-Origin', allowedOrigin);
    headers.set('Vary', 'Origin');
    headers.set('Access-Control-Allow-Methods', 'GET, OPTIONS');
    headers.set('Access-Control-Allow-Headers', 'Authorization, Accept');
    headers.set('Access-Control-Max-Age', '600');
  }
  return headers;
}

async function fetchYahooQuote(symbol) {
  const cached = quoteCache.get(symbol);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  const yahooUrl = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
    symbol
  )}?interval=1d&range=1d`;
  const res = await fetch(yahooUrl, {
    headers: {
      'User-Agent': YAHOO_USER_AGENT,
      Accept: 'application/json',
    },
  });
  if (!res.ok) return null;

  const json = await res.json();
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

  const data = {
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
      typeof meta.regularMarketDayHigh === 'number' ? meta.regularMarketDayHigh : null,
    dayLow:
      typeof meta.regularMarketDayLow === 'number' ? meta.regularMarketDayLow : null,
    fiftyTwoWeekHigh:
      typeof meta.fiftyTwoWeekHigh === 'number' ? meta.fiftyTwoWeekHigh : null,
    fiftyTwoWeekLow:
      typeof meta.fiftyTwoWeekLow === 'number' ? meta.fiftyTwoWeekLow : null,
    marketState: typeof meta.marketState === 'string' ? meta.marketState : undefined,
    marketTime,
  };

  quoteCache.set(symbol, { expiresAt: Date.now() + QUOTE_CACHE_TTL_MS, data });
  return data;
}

async function fetchYahooSearch(query, exchangeFilter) {
  const yahooUrl = `https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(
    query
  )}&quotesCount=14&newsCount=0&enableFuzzyQuery=false`;
  const res = await fetch(yahooUrl, {
    headers: {
      'User-Agent': YAHOO_USER_AGENT,
      Accept: 'application/json',
    },
  });
  if (!res.ok) return [];

  const json = await res.json();
  const quotes = Array.isArray(json?.quotes) ? json.quotes : [];
  const results = [];

  for (const q of quotes) {
    const quoteType = typeof q.quoteType === 'string' ? q.quoteType : '';
    if (quoteType !== 'EQUITY' && quoteType !== 'ETF') continue;

    const rawSym = typeof q.symbol === 'string' ? q.symbol.trim().toUpperCase() : '';
    if (!VALID_YAHOO_SYMBOL_RE.test(rawSym)) continue;

    const ex = typeof q.exchange === 'string' ? q.exchange.toUpperCase() : '';
    const exDisp = typeof q.exchDisp === 'string' ? q.exchDisp.toUpperCase() : '';

    let mappedExchange = null;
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
}

export default {
  async fetch(request, env) {
    const allowedOrigin = resolveAllowedOrigin(request, env);
    const headers = buildHeaders(allowedOrigin);

    // Reject cross-origin requests from untrusted origins
    if (request.headers.get('Origin') && !allowedOrigin) {
      return new Response(JSON.stringify({ error: 'Origin not allowed' }), {
        status: 403,
        headers,
      });
    }

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers });
    }

    if (request.method !== 'GET') {
      return new Response(JSON.stringify({ error: 'Method not allowed' }), {
        status: 405,
        headers,
      });
    }

    // Fail closed if FIREBASE_PROJECT_ID is not configured
    if (!env.FIREBASE_PROJECT_ID) {
      return new Response(JSON.stringify({ error: 'Server misconfigured' }), {
        status: 500,
        headers,
      });
    }

    const uid = await verifyFirebaseIdToken(
      request.headers.get('Authorization'),
      env.FIREBASE_PROJECT_ID
    );
    if (!uid) {
      return new Response(JSON.stringify({ error: 'Authentication required' }), {
        status: 401,
        headers,
      });
    }

    if (!checkRateLimit(uid)) {
      return new Response(JSON.stringify({ error: 'Rate limit exceeded' }), {
        status: 429,
        headers,
      });
    }

    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, '');

    if (path === '/quotes') {
      const symbols = Array.from(
        new Set(
          (url.searchParams.get('symbols') || '')
            .split(',')
            .map((s) => s.trim().toUpperCase())
            .filter((s) => VALID_YAHOO_SYMBOL_RE.test(s))
        )
      ).slice(0, 40);

      if (symbols.length === 0) {
        return new Response(JSON.stringify({ error: 'No valid symbols provided' }), {
          status: 400,
          headers,
        });
      }

      const settled = await Promise.allSettled(symbols.map((sym) => fetchYahooQuote(sym)));
      const quotes = settled
        .filter((item) => item.status === 'fulfilled' && item.value !== null)
        .map((item) => item.value);
      const fx = quotes.find((q) => q.yahooSymbol === 'USDINR=X');

      return new Response(
        JSON.stringify({
          quotes,
          usdInrRate: fx && typeof fx.price === 'number' ? fx.price : null,
        }),
        { status: 200, headers }
      );
    }

    if (path === '/search') {
      const query = (url.searchParams.get('q') || '').trim().slice(0, 60);
      const exchange = (url.searchParams.get('exchange') || 'ALL').toUpperCase();
      if (query.length < 2) {
        return new Response(JSON.stringify({ results: [] }), { status: 200, headers });
      }
      const results = await fetchYahooSearch(query, exchange);
      return new Response(JSON.stringify({ results }), { status: 200, headers });
    }

    return new Response(JSON.stringify({ error: 'Not found' }), {
      status: 404,
      headers,
    });
  },
};
