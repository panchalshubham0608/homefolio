import { isValidMarketProxyUrl } from '../utils/validation';

export type MarketProxyMode = 'custom' | 'env' | 'dev_proxy' | 'unconfigured';

export interface MarketProxyConfig {
  baseUrl: string | null;
  mode: MarketProxyMode;
  requiresAuthHeader: boolean;
}

/**
 * Resolves the active live market quote proxy URL.
 *
 * Resolution order:
 * 1. Household-configured HTTPS proxy URL (Settings -> Integrations)
 * 2. Build-time `VITE_MARKET_DATA_URL` environment variable
 * 3. Built-in Vite local dev middleware (`/homefolio/api/market`) when running locally
 *
 * Security notes:
 * - Never sends requests to arbitrary unvalidated HTTP endpoints.
 * - Never hardcodes third-party API keys in the static bundle.
 */
export function resolveMarketProxyConfig(
  householdProxyUrl?: string
): MarketProxyConfig {
  if (householdProxyUrl?.trim()) {
    const validated = isValidMarketProxyUrl(householdProxyUrl);
    if (validated.valid && validated.normalized) {
      return {
        baseUrl: validated.normalized,
        mode: 'custom',
        requiresAuthHeader: true,
      };
    }
  }

  const envRaw = import.meta.env.VITE_MARKET_DATA_URL;
  if (typeof envRaw === 'string' && envRaw.trim()) {
    const validated = isValidMarketProxyUrl(envRaw);
    if (validated.valid && validated.normalized) {
      return {
        baseUrl: validated.normalized,
        mode: 'env',
        requiresAuthHeader: true,
      };
    }
  }

  if (import.meta.env.DEV) {
    const base = (import.meta.env.BASE_URL || '/').replace(/\/+$/, '');
    return {
      baseUrl: `${base}/api/market`,
      mode: 'dev_proxy',
      requiresAuthHeader: false,
    };
  }

  return {
    baseUrl: null,
    mode: 'unconfigured',
    requiresAuthHeader: false,
  };
}
