// Centralized allow-list input validation, file upload checks, and safe link utilities.

export const ALLOWED_UPLOAD_MIME_TYPES = [
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
] as const;

export const ALLOWED_UPLOAD_EXTENSIONS = [
  '.pdf',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
] as const;

export const MAX_UPLOAD_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const SAFE_PHONE_CHARS = /^[+\d\s()-]{5,24}$/;

export function isValidEmail(email: string): boolean {
  const trimmed = email.trim();
  return trimmed.length <= 254 && EMAIL_PATTERN.test(trimmed);
}

export function isValidISODate(value: string): boolean {
  if (!ISO_DATE_PATTERN.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00`);
  return !Number.isNaN(parsed.getTime());
}

export function isNonNegativeNumber(value: number): boolean {
  return Number.isFinite(value) && value >= 0;
}

export function parsePositiveOrZero(raw: string): number | null {
  const cleaned = raw.replace(/,/g, '').trim();
  if (cleaned === '') return null;
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num < 0) return null;
  return num;
}

export function isValidInterestRate(rate: number): boolean {
  return Number.isFinite(rate) && rate >= 0 && rate <= 60;
}

export function isValidDueDay(day: number): boolean {
  return Number.isInteger(day) && day >= 1 && day <= 31;
}

export function isValidPhone(phone: string): boolean {
  return SAFE_PHONE_CHARS.test(phone.trim());
}

/**
 * Strips path separators and traversal sequences so uploaded filenames are only
 * ever displayed or stored as clean basename metadata, never as raw paths.
 */
export function sanitizeFileName(rawName: string): string {
  const base = rawName.split(/[\\/]/).pop() ?? 'document';
  const cleaned = base
    .replace(/\.\.+/g, '.')
    .replace(/[^\w.\-\s()]/g, '_')
    .trim();
  return cleaned.slice(0, 140) || 'document';
}

export function validateUploadFile(file: File): { valid: true; safeName: string } | { valid: false; error: string } {
  const safeName = sanitizeFileName(file.name);
  const lowerName = safeName.toLowerCase();
  const hasAllowedExt = ALLOWED_UPLOAD_EXTENSIONS.some((ext) => lowerName.endsWith(ext));
  const hasAllowedMime = (ALLOWED_UPLOAD_MIME_TYPES as readonly string[]).includes(file.type);

  if (!hasAllowedExt || !hasAllowedMime) {
    return {
      valid: false,
      error: 'Only PDF, PNG, JPG, and WEBP files are allowed.',
    };
  }

  if (file.size <= 0) {
    return { valid: false, error: 'Selected file appears to be empty.' };
  }

  if (file.size > MAX_UPLOAD_SIZE_BYTES) {
    return {
      valid: false,
      error: 'File exceeds the 10 MB upload limit.',
    };
  }

  // TODO(security): Before enabling live Google Drive uploads, perform server-side/BFF
  // magic-byte header inspection, antivirus/malware scanning, and CDR content stripping
  // for PDFs to remove active scripts or embedded objects.
  return { valid: true, safeName };
}

/**
 * Generates an unpredictable identifier using the browser's CSPRNG.
 */
export function generateSecureId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${prefix}_${hex}`;
}

export function generateInviteCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  const chars = Array.from(bytes, (b) => alphabet[b % alphabet.length]);
  return `HF-${chars.slice(0, 4).join('')}-${chars.slice(4, 8).join('')}`;
}

/**
 * Returns a safe tel: URI or null if invalid.
 */
export function toSafeTelHref(phone?: string): string | null {
  if (!phone) return null;
  const cleaned = phone.replace(/[^\d+]/g, '');
  if (cleaned.length < 5) return null;
  return `tel:${cleaned}`;
}

/**
 * Returns a safe mailto: URI or null if invalid.
 */
export function toSafeMailtoHref(email?: string): string | null {
  if (!email || !isValidEmail(email)) return null;
  return `mailto:${encodeURIComponent(email.trim())}`;
}

/**
 * Detects obvious sensitive credential keywords to warn users against storing
 * passwords, OTPs, PINs, or CVVs inside free-text notes (PRD Section 9.1).
 */
export function containsSensitiveCredentialHint(text: string): boolean {
  return /\b(password|passcode|mpin|tpin|atm\s*pin|cvv|netbanking\s*pwd|otp)\b/i.test(text);
}

/**
 * Escapes CSV cell values and neutralizes spreadsheet formula injection
 * (=, +, -, @, tab, carriage return prefixes).
 */
export function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  const str = value === null || value === undefined ? '' : String(value);
  const neutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

export function splitCommaList(raw: string): string[] {
  return raw
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

const STOCK_SYMBOL_PATTERN = /^[A-Z0-9][A-Z0-9.&_-]{0,19}$/;
const YAHOO_SYMBOL_PATTERN = /^[A-Z0-9^][A-Z0-9.&=_-]{0,23}$/;

export function normalizeStockSymbol(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/\.(NS|BO)$/i, '')
    .replace(/\s+/g, '');
}

export function isValidStockSymbol(symbol: string): boolean {
  const cleaned = normalizeStockSymbol(symbol);
  return STOCK_SYMBOL_PATTERN.test(cleaned);
}

export function isValidYahooSymbol(yahooSymbol: string): boolean {
  return YAHOO_SYMBOL_PATTERN.test(yahooSymbol.trim().toUpperCase());
}

export function buildYahooSymbol(
  rawSymbol: string,
  exchange: 'NSE' | 'BSE' | 'NASDAQ' | 'NYSE'
): string {
  const base = normalizeStockSymbol(rawSymbol);
  if (!base) return '';
  if (exchange === 'NSE') return `${base}.NS`;
  if (exchange === 'BSE') return `${base}.BO`;
  // US tickers on Yahoo Finance use hyphens for class shares (e.g. BRK.B -> BRK-B)
  return base.replace(/\./g, '-');
}

/**
 * Validates a user-provided Market Data Proxy URL.
 * Enforces HTTPS-only origin and blocks loopback/private/link-local hostnames
 * to prevent accidental SSRF or mixed-content credential leaks.
 */
export function isValidMarketProxyUrl(raw: string): { valid: true; normalized: string } | { valid: false; error: string } {
  const trimmed = raw.trim();
  if (!trimmed) return { valid: true, normalized: '' };
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, error: 'Enter a valid HTTPS URL (e.g. https://homefolio-quotes.your-name.workers.dev).' };
  }
  if (parsed.protocol !== 'https:') {
    return { valid: false, error: 'Market proxy URL must use HTTPS.' };
  }
  if (parsed.username || parsed.password) {
    return { valid: false, error: 'Do not include credentials in the URL.' };
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    /^127\./.test(host) ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^169\.254\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
    host === '::1' ||
    host === '0.0.0.0'
  ) {
    return { valid: false, error: 'Use a public HTTPS host for your market quote proxy.' };
  }
  const normalized = `${parsed.origin}${parsed.pathname.replace(/\/+$/, '')}`;
  return { valid: true, normalized };
}
