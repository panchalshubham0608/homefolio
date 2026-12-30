import type {
  StockCurrency,
  StockExchange,
  StockSearchResult,
} from '../../types/finance';

export interface CuratedStockEntry {
  symbol: string;
  yahooSymbol: string;
  exchange: StockExchange;
  currency: StockCurrency;
  companyName: string;
  sector: string;
  instrumentType: 'EQUITY' | 'ETF';
}

/**
 * Curated directory of popular Indian (NSE/BSE) and US (NASDAQ/NYSE) equities & ETFs.
 * Provides instant zero-latency autocomplete even offline, seamlessly merged with
 * live authenticated search results when online.
 */
export const CURATED_STOCK_CATALOG: ReadonlyArray<CuratedStockEntry> = [
  // Indian Large-Cap & Popular NSE Equities
  { symbol: 'RELIANCE', yahooSymbol: 'RELIANCE.NS', exchange: 'NSE', currency: 'INR', companyName: 'Reliance Industries Limited', sector: 'Energy & Retail', instrumentType: 'EQUITY' },
  { symbol: 'TCS', yahooSymbol: 'TCS.NS', exchange: 'NSE', currency: 'INR', companyName: 'Tata Consultancy Services Limited', sector: 'IT Services', instrumentType: 'EQUITY' },
  { symbol: 'HDFCBANK', yahooSymbol: 'HDFCBANK.NS', exchange: 'NSE', currency: 'INR', companyName: 'HDFC Bank Limited', sector: 'Banking', instrumentType: 'EQUITY' },
  { symbol: 'INFY', yahooSymbol: 'INFY.NS', exchange: 'NSE', currency: 'INR', companyName: 'Infosys Limited', sector: 'IT Services', instrumentType: 'EQUITY' },
  { symbol: 'ICICIBANK', yahooSymbol: 'ICICIBANK.NS', exchange: 'NSE', currency: 'INR', companyName: 'ICICI Bank Limited', sector: 'Banking', instrumentType: 'EQUITY' },
  { symbol: 'BHARTIARTL', yahooSymbol: 'BHARTIARTL.NS', exchange: 'NSE', currency: 'INR', companyName: 'Bharti Airtel Limited', sector: 'Telecom', instrumentType: 'EQUITY' },
  { symbol: 'SBIN', yahooSymbol: 'SBIN.NS', exchange: 'NSE', currency: 'INR', companyName: 'State Bank of India', sector: 'Banking', instrumentType: 'EQUITY' },
  { symbol: 'ITC', yahooSymbol: 'ITC.NS', exchange: 'NSE', currency: 'INR', companyName: 'ITC Limited', sector: 'FMCG', instrumentType: 'EQUITY' },
  { symbol: 'LT', yahooSymbol: 'LT.NS', exchange: 'NSE', currency: 'INR', companyName: 'Larsen & Toubro Limited', sector: 'Infrastructure', instrumentType: 'EQUITY' },
  { symbol: 'HINDUNILVR', yahooSymbol: 'HINDUNILVR.NS', exchange: 'NSE', currency: 'INR', companyName: 'Hindustan Unilever Limited', sector: 'FMCG', instrumentType: 'EQUITY' },
  { symbol: 'KOTAKBANK', yahooSymbol: 'KOTAKBANK.NS', exchange: 'NSE', currency: 'INR', companyName: 'Kotak Mahindra Bank Limited', sector: 'Banking', instrumentType: 'EQUITY' },
  { symbol: 'AXISBANK', yahooSymbol: 'AXISBANK.NS', exchange: 'NSE', currency: 'INR', companyName: 'Axis Bank Limited', sector: 'Banking', instrumentType: 'EQUITY' },
  { symbol: 'BAJFINANCE', yahooSymbol: 'BAJFINANCE.NS', exchange: 'NSE', currency: 'INR', companyName: 'Bajaj Finance Limited', sector: 'Financial Services', instrumentType: 'EQUITY' },
  { symbol: 'BAJAJFINSV', yahooSymbol: 'BAJAJFINSV.NS', exchange: 'NSE', currency: 'INR', companyName: 'Bajaj Finserv Limited', sector: 'Financial Services', instrumentType: 'EQUITY' },
  { symbol: 'MARUTI', yahooSymbol: 'MARUTI.NS', exchange: 'NSE', currency: 'INR', companyName: 'Maruti Suzuki India Limited', sector: 'Automobile', instrumentType: 'EQUITY' },
  { symbol: 'M&M', yahooSymbol: 'M&M.NS', exchange: 'NSE', currency: 'INR', companyName: 'Mahindra & Mahindra Limited', sector: 'Automobile', instrumentType: 'EQUITY' },
  { symbol: 'TATAMOTORS', yahooSymbol: 'TATAMOTORS.NS', exchange: 'NSE', currency: 'INR', companyName: 'Tata Motors Limited', sector: 'Automobile', instrumentType: 'EQUITY' },
  { symbol: 'TATASTEEL', yahooSymbol: 'TATASTEEL.NS', exchange: 'NSE', currency: 'INR', companyName: 'Tata Steel Limited', sector: 'Metals', instrumentType: 'EQUITY' },
  { symbol: 'TATAPOWER', yahooSymbol: 'TATAPOWER.NS', exchange: 'NSE', currency: 'INR', companyName: 'Tata Power Company Limited', sector: 'Utilities', instrumentType: 'EQUITY' },
  { symbol: 'TITAN', yahooSymbol: 'TITAN.NS', exchange: 'NSE', currency: 'INR', companyName: 'Titan Company Limited', sector: 'Consumer Discretionary', instrumentType: 'EQUITY' },
  { symbol: 'SUNPHARMA', yahooSymbol: 'SUNPHARMA.NS', exchange: 'NSE', currency: 'INR', companyName: 'Sun Pharmaceutical Industries', sector: 'Pharma', instrumentType: 'EQUITY' },
  { symbol: 'DRREDDY', yahooSymbol: 'DRREDDY.NS', exchange: 'NSE', currency: 'INR', companyName: "Dr. Reddy's Laboratories Limited", sector: 'Pharma', instrumentType: 'EQUITY' },
  { symbol: 'CIPLA', yahooSymbol: 'CIPLA.NS', exchange: 'NSE', currency: 'INR', companyName: 'Cipla Limited', sector: 'Pharma', instrumentType: 'EQUITY' },
  { symbol: 'APOLLOHOSP', yahooSymbol: 'APOLLOHOSP.NS', exchange: 'NSE', currency: 'INR', companyName: 'Apollo Hospitals Enterprise', sector: 'Healthcare', instrumentType: 'EQUITY' },
  { symbol: 'ASIANPAINT', yahooSymbol: 'ASIANPAINT.NS', exchange: 'NSE', currency: 'INR', companyName: 'Asian Paints Limited', sector: 'Consumer Goods', instrumentType: 'EQUITY' },
  { symbol: 'PIDILITIND', yahooSymbol: 'PIDILITIND.NS', exchange: 'NSE', currency: 'INR', companyName: 'Pidilite Industries Limited', sector: 'Chemicals', instrumentType: 'EQUITY' },
  { symbol: 'HCLTECH', yahooSymbol: 'HCLTECH.NS', exchange: 'NSE', currency: 'INR', companyName: 'HCL Technologies Limited', sector: 'IT Services', instrumentType: 'EQUITY' },
  { symbol: 'WIPRO', yahooSymbol: 'WIPRO.NS', exchange: 'NSE', currency: 'INR', companyName: 'Wipro Limited', sector: 'IT Services', instrumentType: 'EQUITY' },
  { symbol: 'TECHM', yahooSymbol: 'TECHM.NS', exchange: 'NSE', currency: 'INR', companyName: 'Tech Mahindra Limited', sector: 'IT Services', instrumentType: 'EQUITY' },
  { symbol: 'ETERNAL', yahooSymbol: 'ETERNAL.NS', exchange: 'NSE', currency: 'INR', companyName: 'Eternal Limited (Zomato)', sector: 'Consumer Tech', instrumentType: 'EQUITY' },
  { symbol: 'TRENT', yahooSymbol: 'TRENT.NS', exchange: 'NSE', currency: 'INR', companyName: 'Trent Limited', sector: 'Retail', instrumentType: 'EQUITY' },
  { symbol: 'DMART', yahooSymbol: 'DMART.NS', exchange: 'NSE', currency: 'INR', companyName: 'Avenue Supermarts Limited (DMart)', sector: 'Retail', instrumentType: 'EQUITY' },
  { symbol: 'JIOFIN', yahooSymbol: 'JIOFIN.NS', exchange: 'NSE', currency: 'INR', companyName: 'Jio Financial Services Limited', sector: 'Financial Services', instrumentType: 'EQUITY' },
  { symbol: 'HAL', yahooSymbol: 'HAL.NS', exchange: 'NSE', currency: 'INR', companyName: 'Hindustan Aeronautics Limited', sector: 'Aerospace & Defence', instrumentType: 'EQUITY' },
  { symbol: 'BEL', yahooSymbol: 'BEL.NS', exchange: 'NSE', currency: 'INR', companyName: 'Bharat Electronics Limited', sector: 'Aerospace & Defence', instrumentType: 'EQUITY' },
  { symbol: 'IRCTC', yahooSymbol: 'IRCTC.NS', exchange: 'NSE', currency: 'INR', companyName: 'Indian Railway Catering & Tourism', sector: 'Travel & Services', instrumentType: 'EQUITY' },
  { symbol: 'INDIGO', yahooSymbol: 'INDIGO.NS', exchange: 'NSE', currency: 'INR', companyName: 'InterGlobe Aviation Limited (IndiGo)', sector: 'Aviation', instrumentType: 'EQUITY' },
  { symbol: 'DIXON', yahooSymbol: 'DIXON.NS', exchange: 'NSE', currency: 'INR', companyName: 'Dixon Technologies (India) Limited', sector: 'Electronics Mfg', instrumentType: 'EQUITY' },
  { symbol: 'NTPC', yahooSymbol: 'NTPC.NS', exchange: 'NSE', currency: 'INR', companyName: 'NTPC Limited', sector: 'Utilities', instrumentType: 'EQUITY' },
  { symbol: 'POWERGRID', yahooSymbol: 'POWERGRID.NS', exchange: 'NSE', currency: 'INR', companyName: 'Power Grid Corporation of India', sector: 'Utilities', instrumentType: 'EQUITY' },
  { symbol: 'COALINDIA', yahooSymbol: 'COALINDIA.NS', exchange: 'NSE', currency: 'INR', companyName: 'Coal India Limited', sector: 'Mining', instrumentType: 'EQUITY' },
  { symbol: 'ONGC', yahooSymbol: 'ONGC.NS', exchange: 'NSE', currency: 'INR', companyName: 'Oil & Natural Gas Corporation', sector: 'Energy', instrumentType: 'EQUITY' },
  { symbol: 'ULTRACEMCO', yahooSymbol: 'ULTRACEMCO.NS', exchange: 'NSE', currency: 'INR', companyName: 'UltraTech Cement Limited', sector: 'Materials', instrumentType: 'EQUITY' },
  { symbol: 'NESTLEIND', yahooSymbol: 'NESTLEIND.NS', exchange: 'NSE', currency: 'INR', companyName: 'Nestle India Limited', sector: 'FMCG', instrumentType: 'EQUITY' },
  { symbol: 'ADANIPORTS', yahooSymbol: 'ADANIPORTS.NS', exchange: 'NSE', currency: 'INR', companyName: 'Adani Ports & SEZ Limited', sector: 'Infrastructure', instrumentType: 'EQUITY' },
  { symbol: 'ADANIENT', yahooSymbol: 'ADANIENT.NS', exchange: 'NSE', currency: 'INR', companyName: 'Adani Enterprises Limited', sector: 'Conglomerate', instrumentType: 'EQUITY' },
  { symbol: 'BSE', yahooSymbol: 'BSE.NS', exchange: 'NSE', currency: 'INR', companyName: 'BSE Limited', sector: 'Capital Markets', instrumentType: 'EQUITY' },
  { symbol: 'CDSL', yahooSymbol: 'CDSL.NS', exchange: 'NSE', currency: 'INR', companyName: 'Central Depository Services (India)', sector: 'Capital Markets', instrumentType: 'EQUITY' },
  { symbol: 'SBILIFE', yahooSymbol: 'SBILIFE.NS', exchange: 'NSE', currency: 'INR', companyName: 'SBI Life Insurance Company Limited', sector: 'Insurance', instrumentType: 'EQUITY' },
  { symbol: 'HDFCLIFE', yahooSymbol: 'HDFCLIFE.NS', exchange: 'NSE', currency: 'INR', companyName: 'HDFC Life Insurance Company Limited', sector: 'Insurance', instrumentType: 'EQUITY' },

  // Popular Indian ETFs (NSE)
  { symbol: 'NIFTYBEES', yahooSymbol: 'NIFTYBEES.NS', exchange: 'NSE', currency: 'INR', companyName: 'Nippon India ETF Nifty 50 BeES', sector: 'Index ETF', instrumentType: 'ETF' },
  { symbol: 'JUNIORBEES', yahooSymbol: 'JUNIORBEES.NS', exchange: 'NSE', currency: 'INR', companyName: 'Nippon India ETF Nifty Next 50 BeES', sector: 'Index ETF', instrumentType: 'ETF' },
  { symbol: 'BANKBEES', yahooSymbol: 'BANKBEES.NS', exchange: 'NSE', currency: 'INR', companyName: 'Nippon India ETF Nifty Bank BeES', sector: 'Banking ETF', instrumentType: 'ETF' },
  { symbol: 'GOLDBEES', yahooSymbol: 'GOLDBEES.NS', exchange: 'NSE', currency: 'INR', companyName: 'Nippon India ETF Gold BeES', sector: 'Gold ETF', instrumentType: 'ETF' },
  { symbol: 'SILVERBEES', yahooSymbol: 'SILVERBEES.NS', exchange: 'NSE', currency: 'INR', companyName: 'Nippon India Silver ETF', sector: 'Silver ETF', instrumentType: 'ETF' },
  { symbol: 'MON100', yahooSymbol: 'MON100.NS', exchange: 'NSE', currency: 'INR', companyName: 'Motilal Oswal Nasdaq 100 ETF', sector: 'International ETF', instrumentType: 'ETF' },
  { symbol: 'LIQUIDBEES', yahooSymbol: 'LIQUIDBEES.NS', exchange: 'NSE', currency: 'INR', companyName: 'Nippon India ETF Nifty 1D Rate Liquid BeES', sector: 'Liquid ETF', instrumentType: 'ETF' },

  // Popular US Equities & ETFs (NASDAQ / NYSE)
  { symbol: 'GOOGL', yahooSymbol: 'GOOGL', exchange: 'NASDAQ', currency: 'USD', companyName: 'Alphabet Inc. (Class A)', sector: 'Technology', instrumentType: 'EQUITY' },
  { symbol: 'GOOG', yahooSymbol: 'GOOG', exchange: 'NASDAQ', currency: 'USD', companyName: 'Alphabet Inc. (Class C)', sector: 'Technology', instrumentType: 'EQUITY' },
  { symbol: 'AAPL', yahooSymbol: 'AAPL', exchange: 'NASDAQ', currency: 'USD', companyName: 'Apple Inc.', sector: 'Technology', instrumentType: 'EQUITY' },
  { symbol: 'MSFT', yahooSymbol: 'MSFT', exchange: 'NASDAQ', currency: 'USD', companyName: 'Microsoft Corporation', sector: 'Technology', instrumentType: 'EQUITY' },
  { symbol: 'AMZN', yahooSymbol: 'AMZN', exchange: 'NASDAQ', currency: 'USD', companyName: 'Amazon.com, Inc.', sector: 'Consumer Tech', instrumentType: 'EQUITY' },
  { symbol: 'NVDA', yahooSymbol: 'NVDA', exchange: 'NASDAQ', currency: 'USD', companyName: 'NVIDIA Corporation', sector: 'Semiconductors', instrumentType: 'EQUITY' },
  { symbol: 'META', yahooSymbol: 'META', exchange: 'NASDAQ', currency: 'USD', companyName: 'Meta Platforms, Inc.', sector: 'Technology', instrumentType: 'EQUITY' },
  { symbol: 'TSLA', yahooSymbol: 'TSLA', exchange: 'NASDAQ', currency: 'USD', companyName: 'Tesla, Inc.', sector: 'Automotive & Energy', instrumentType: 'EQUITY' },
  { symbol: 'NFLX', yahooSymbol: 'NFLX', exchange: 'NASDAQ', currency: 'USD', companyName: 'Netflix, Inc.', sector: 'Media & Entertainment', instrumentType: 'EQUITY' },
  { symbol: 'AMD', yahooSymbol: 'AMD', exchange: 'NASDAQ', currency: 'USD', companyName: 'Advanced Micro Devices, Inc.', sector: 'Semiconductors', instrumentType: 'EQUITY' },
  { symbol: 'AVGO', yahooSymbol: 'AVGO', exchange: 'NASDAQ', currency: 'USD', companyName: 'Broadcom Inc.', sector: 'Semiconductors', instrumentType: 'EQUITY' },
  { symbol: 'ADBE', yahooSymbol: 'ADBE', exchange: 'NASDAQ', currency: 'USD', companyName: 'Adobe Inc.', sector: 'Software', instrumentType: 'EQUITY' },
  { symbol: 'INTU', yahooSymbol: 'INTU', exchange: 'NASDAQ', currency: 'USD', companyName: 'Intuit Inc.', sector: 'Software', instrumentType: 'EQUITY' },
  { symbol: 'QCOM', yahooSymbol: 'QCOM', exchange: 'NASDAQ', currency: 'USD', companyName: 'QUALCOMM Incorporated', sector: 'Semiconductors', instrumentType: 'EQUITY' },
  { symbol: 'ORCL', yahooSymbol: 'ORCL', exchange: 'NYSE', currency: 'USD', companyName: 'Oracle Corporation', sector: 'Software', instrumentType: 'EQUITY' },
  { symbol: 'CRM', yahooSymbol: 'CRM', exchange: 'NYSE', currency: 'USD', companyName: 'Salesforce, Inc.', sector: 'Software', instrumentType: 'EQUITY' },
  { symbol: 'UBER', yahooSymbol: 'UBER', exchange: 'NYSE', currency: 'USD', companyName: 'Uber Technologies, Inc.', sector: 'Mobility & Tech', instrumentType: 'EQUITY' },
  { symbol: 'BRK-B', yahooSymbol: 'BRK-B', exchange: 'NYSE', currency: 'USD', companyName: 'Berkshire Hathaway Inc. (Class B)', sector: 'Financials', instrumentType: 'EQUITY' },
  { symbol: 'JPM', yahooSymbol: 'JPM', exchange: 'NYSE', currency: 'USD', companyName: 'JPMorgan Chase & Co.', sector: 'Banking', instrumentType: 'EQUITY' },
  { symbol: 'V', yahooSymbol: 'V', exchange: 'NYSE', currency: 'USD', companyName: 'Visa Inc.', sector: 'Payments', instrumentType: 'EQUITY' },
  { symbol: 'MA', yahooSymbol: 'MA', exchange: 'NYSE', currency: 'USD', companyName: 'Mastercard Incorporated', sector: 'Payments', instrumentType: 'EQUITY' },
  { symbol: 'VOO', yahooSymbol: 'VOO', exchange: 'NYSE', currency: 'USD', companyName: 'Vanguard S&P 500 ETF', sector: 'US Index ETF', instrumentType: 'ETF' },
  { symbol: 'VTI', yahooSymbol: 'VTI', exchange: 'NYSE', currency: 'USD', companyName: 'Vanguard Total Stock Market ETF', sector: 'US Index ETF', instrumentType: 'ETF' },
  { symbol: 'SPY', yahooSymbol: 'SPY', exchange: 'NYSE', currency: 'USD', companyName: 'SPDR S&P 500 ETF Trust', sector: 'US Index ETF', instrumentType: 'ETF' },
  { symbol: 'QQQ', yahooSymbol: 'QQQ', exchange: 'NASDAQ', currency: 'USD', companyName: 'Invesco QQQ Trust (Nasdaq-100)', sector: 'US Tech ETF', instrumentType: 'ETF' },
];

export function searchCuratedCatalog(
  query: string,
  exchangeFilter: StockExchange | 'ALL' = 'ALL',
  limit = 10
): StockSearchResult[] {
  const q = query.trim().toLowerCase();
  const candidates = CURATED_STOCK_CATALOG.filter(
    (entry) => exchangeFilter === 'ALL' || entry.exchange === exchangeFilter
  );

  if (!q) {
    return candidates.slice(0, limit).map((e) => ({ ...e, source: 'catalog' }));
  }

  const scored = candidates
    .map((entry) => {
      const sym = entry.symbol.toLowerCase();
      const name = entry.companyName.toLowerCase();
      const sec = entry.sector.toLowerCase();
      let score = 0;
      if (sym === q) score = 100;
      else if (sym.startsWith(q)) score = 80;
      else if (name.startsWith(q)) score = 60;
      else if (sym.includes(q)) score = 45;
      else if (name.includes(q)) score = 35;
      else if (sec.includes(q)) score = 15;
      return { entry, score };
    })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score || a.entry.symbol.localeCompare(b.entry.symbol));

  return scored.slice(0, limit).map(({ entry }) => ({ ...entry, source: 'catalog' }));
}

export interface TickerAccentStyle {
  accent: string;
  softBg: string;
  border: string;
  monogram: string;
}

const EXCHANGE_PALETTES: Record<StockExchange, { accent: string; softBg: string; border: string }> = {
  NSE: { accent: '#0d9488', softBg: '#f0fdfa', border: '#99f6e4' },
  BSE: { accent: '#0f766e', softBg: '#ecfdf5', border: '#a7f3d0' },
  NASDAQ: { accent: '#2563eb', softBg: '#eff6ff', border: '#bfdbfe' },
  NYSE: { accent: '#4f46e5', softBg: '#eef2ff', border: '#c7d2fe' },
};

export function resolveStockAccent(symbol: string, exchange: StockExchange): TickerAccentStyle {
  const palette = EXCHANGE_PALETTES[exchange];
  const clean = symbol.replace(/[^A-Z0-9]/gi, '').toUpperCase();
  const monogram = clean.slice(0, 4) || 'EQ';
  return {
    ...palette,
    monogram,
  };
}
