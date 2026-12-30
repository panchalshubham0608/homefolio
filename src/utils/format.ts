// Indian currency, local date, freshness, and status formatting helpers.

const exactInrFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});

const preciseInrFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const exactUsdFormatter = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const compactUsdFormatter = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 0,
});

const dateShortFormatter = new Intl.DateTimeFormat('en-IN', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
});

const dateMonthYearFormatter = new Intl.DateTimeFormat('en-IN', {
  month: 'short',
  year: 'numeric',
});

/**
 * Formats an INR value using standard Indian digit grouping (e.g., ₹42,65,000).
 * Optionally displays compact lakh/crore notation for tight KPI cards while
 * preserving exact values in tooltips/details.
 */
export function formatINR(amount: number, compact = false): string {
  if (!Number.isFinite(amount)) return '—';
  const abs = Math.abs(amount);
  const sign = amount < 0 ? '−' : '';

  if (compact) {
    if (abs >= 1_00_00_000) {
      return `${sign}₹${(abs / 1_00_00_000).toFixed(2).replace(/\.?0+$/, '')} Cr`;
    }
    if (abs >= 1_00_000) {
      return `${sign}₹${(abs / 1_00_000).toFixed(2).replace(/\.?0+$/, '')} L`;
    }
  }
  return `${sign}${exactInrFormatter.format(abs)}`;
}

export function formatSignedINR(amount: number, compact = false): string {
  if (!Number.isFinite(amount)) return '—';
  const prefix = amount > 0 ? '+' : '';
  return `${prefix}${formatINR(amount, compact)}`;
}

export function formatUSD(amount: number, decimals: 0 | 2 = 2): string {
  if (!Number.isFinite(amount)) return '—';
  const abs = Math.abs(amount);
  const sign = amount < 0 ? '−' : '';
  const fmt = decimals === 0 ? compactUsdFormatter : exactUsdFormatter;
  return `${sign}${fmt.format(abs)}`;
}

export function formatSignedUSD(amount: number, decimals: 0 | 2 = 2): string {
  if (!Number.isFinite(amount)) return '—';
  const prefix = amount > 0 ? '+' : '';
  return `${prefix}${formatUSD(amount, decimals)}`;
}

export function formatSharePrice(price: number, currency: 'INR' | 'USD'): string {
  if (!Number.isFinite(price)) return '—';
  const abs = Math.abs(price);
  const sign = price < 0 ? '−' : '';
  if (currency === 'USD') {
    return `${sign}${exactUsdFormatter.format(abs)}`;
  }
  return `${sign}${preciseInrFormatter.format(abs)}`;
}

export function formatShares(shares: number): string {
  if (!Number.isFinite(shares)) return '0';
  const rounded = Math.round(shares * 10000) / 10000;
  return rounded.toLocaleString('en-IN', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 4,
  });
}

export function formatPercent(value: number, decimals = 1): string {
  if (!Number.isFinite(value)) return '—';
  return `${value.toFixed(decimals)}%`;
}

export function formatSignedPercent(value: number, decimals = 2): string {
  if (!Number.isFinite(value)) return '—';
  const prefix = value > 0 ? '+' : value < 0 ? '−' : '';
  return `${prefix}${Math.abs(value).toFixed(decimals)}%`;
}

export function formatQuoteAge(isoTimestamp?: string): string {
  if (!isoTimestamp) return 'Not synced';
  const parsed = new Date(isoTimestamp);
  if (Number.isNaN(parsed.getTime())) return 'Not synced';
  const diffSec = Math.max(0, Math.floor((Date.now() - parsed.getTime()) / 1000));
  if (diffSec < 15) return 'Just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  return `${diffDays}d ago`;
}

export function parseISODate(iso?: string): Date | null {
  if (!iso) return null;
  const normalized = iso.length === 10 ? `${iso}T00:00:00` : iso;
  const parsed = new Date(normalized);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function formatDate(iso?: string): string {
  const date = parseISODate(iso);
  if (!date) return 'Not set';
  return dateShortFormatter.format(date);
}

export function formatMonthYear(iso?: string): string {
  const date = parseISODate(iso);
  if (!date) return 'Not set';
  return dateMonthYearFormatter.format(date);
}

export function todayISO(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function daysBetween(fromIso: string, toIso: string = todayISO()): number {
  const from = parseISODate(fromIso);
  const to = parseISODate(toIso);
  if (!from || !to) return 0;
  const diffMs = to.getTime() - from.getTime();
  return Math.floor(diffMs / (1000 * 60 * 60 * 24));
}

export function daysUntil(targetIso: string): number {
  return daysBetween(todayISO(), targetIso);
}

export function isStaleDate(dateIso: string | undefined, thresholdDays: number): boolean {
  if (!dateIso) return true;
  return daysBetween(dateIso) > thresholdDays;
}

export function isExpiredDate(dateIso?: string): boolean {
  if (!dateIso) return false;
  return daysUntil(dateIso) < 0;
}

export function isExpiringWithinMonths(dateIso: string | undefined, months: number): boolean {
  if (!dateIso) return false;
  const days = daysUntil(dateIso);
  return days >= 0 && days <= months * 30.5;
}

export function formatRelativeAge(dateIso?: string): string {
  if (!dateIso) return 'Unknown';
  const days = daysBetween(dateIso);
  if (days < 0) return `in ${Math.abs(days)}d`;
  if (days === 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 30) return `${days}d ago`;
  const months = Math.floor(days / 30);
  if (months < 12) return `${months}mo ago`;
  const years = Math.floor(months / 12);
  return `${years}y ago`;
}

export function formatDueCountdown(dateIso: string): string {
  const days = daysUntil(dateIso);
  if (days < -1) return `Overdue by ${Math.abs(days)} days`;
  if (days === -1) return 'Overdue by 1 day';
  if (days === 0) return 'Due today';
  if (days === 1) return 'Due tomorrow';
  if (days <= 30) return `In ${days} days`;
  const months = Math.round(days / 30);
  if (months < 12) return `In ~${months} mo`;
  const years = (days / 365).toFixed(1).replace(/\.0$/, '');
  return `In ~${years} yr`;
}

export function formatOrdinalDay(day: number): string {
  const mod100 = day % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${day}th`;
  switch (day % 10) {
    case 1:
      return `${day}st`;
    case 2:
      return `${day}nd`;
    case 3:
      return `${day}rd`;
    default:
      return `${day}th`;
  }
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatTenure(months: number): string {
  if (months <= 0) return '0 mo';
  const yrs = Math.floor(months / 12);
  const rem = months % 12;
  if (yrs === 0) return `${rem} mo`;
  if (rem === 0) return `${yrs} yr`;
  return `${yrs} yr ${rem} mo`;
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}
