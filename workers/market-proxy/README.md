# Homefolio Authenticated Market Quote Proxy

A zero-dependency Cloudflare Worker (runs free on Cloudflare's 100,000 requests/day tier) that serves live NSE, BSE, NASDAQ, and NYSE stock prices + USD/INR exchange rates exclusively to signed-in Homefolio users.

## Why a Worker?

- **Bypasses Browser CORS:** Stock exchanges and Yahoo Finance block direct browser `fetch()` calls from static GitHub Pages apps.
- **Authenticated Only:** Verifies each caller's **Firebase Auth ID Token** (`RS256` against Google's official JWKS) before fetching prices — unauthenticated callers get `401 Unauthorized`.
- **Zero Portfolio Leakage:** Only ticker symbols (e.g. `RELIANCE.NS`, `GOOGL`, `USDINR=X`) are sent. Share counts, lots, buy prices, and INR values stay end-to-end encrypted in your browser and Firestore.

## 2-Minute Deploy

1. Edit `wrangler.toml`:
   - Set `FIREBASE_PROJECT_ID` to your Firebase Project ID.
   - Set `ALLOWED_ORIGINS` to your GitHub Pages origin (e.g. `https://<username>.github.io`).
2. Deploy with Wrangler:
   ```bash
   cd workers/market-proxy
   npx wrangler login
   npx wrangler deploy
   ```
3. Copy your deployed `https://homefolio-market-proxy.<subdomain>.workers.dev` URL into either:
   - **Settings → Integrations → Live Stock Prices** inside Homefolio (syncs to your whole household), or
   - Your GitHub Actions secret `VITE_MARKET_DATA_URL` (and local `.env.local`).
