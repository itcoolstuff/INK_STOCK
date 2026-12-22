import type { SettingsMap } from '../types/inventory';

/**
 * Return today's local date as YYYY-MM-DD (avoids UTC offset shifting the day).
 */
export function getTodayLocal(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Return current YYYY-MM prefix in local time for monthly statistics.
 */
export function getCurrentMonthPrefix(): string {
  return getTodayLocal().slice(0, 7);
}

/**
 * Format a YYYY-MM-DD date string according to the user's preferred date format.
 */
export function formatDate(
  dateStr: string,
  format: SettingsMap['dateFormat'] = 'YYYY-MM-DD',
): string {
  if (!dateStr) return '—';
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateStr);
  if (!match) return dateStr;
  const [, year, month, day] = match;
  if (format === 'DD/MM/YYYY') return `${day}/${month}/${year}`;
  if (format === 'MM/DD/YYYY') return `${month}/${day}/${year}`;
  return `${year}-${month}-${day}`;
}

/**
 * Format an ISO timestamp concisely for backup and metadata displays.
 */
export function formatDateTime(isoStr?: string): string {
  if (!isoStr) return 'Never';
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return isoStr;
  return d.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * Compute consistent human-readable stock status label and tone.
 */
export function getStockStatus(quantity: number, minThreshold: number, active: boolean): {
  label: string;
  tone: 'out' | 'low' | 'ok' | 'inactive';
} {
  if (!active) return { label: 'Inactive', tone: 'inactive' };
  if (quantity <= 0) return { label: 'Out of stock', tone: 'out' };
  if (quantity <= minThreshold) return { label: 'Low stock', tone: 'low' };
  return { label: 'In stock', tone: 'ok' };
}

/**
 * Strictly validate an integer >= min.
 */
export function parsePositiveInt(raw: string): number | null {
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const value = Number.parseInt(trimmed, 10);
  if (!Number.isSafeInteger(value) || value <= 0) return null;
  return value;
}

export function parseNonNegativeInt(raw: string): number | null {
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const value = Number.parseInt(trimmed, 10);
  if (!Number.isSafeInteger(value) || value < 0) return null;
  return value;
}

/**
 * Format a compact color swatch dot hex for ink colors (purely visual cue paired with color name text).
 */
export function getColorHex(color: string): string {
  const normalized = color.trim().toLowerCase();
  if (normalized.includes('cyan') && normalized.includes('light')) return '#7DD3FC';
  if (normalized.includes('cyan')) return '#06B6D4';
  if (normalized.includes('magenta') && normalized.includes('light')) return '#F9A8D4';
  if (normalized.includes('magenta')) return '#DB2777';
  if (normalized.includes('yellow')) return '#EAB308';
  if (normalized.includes('photo black')) return '#334155';
  if (normalized.includes('black')) return '#0F172A';
  if (normalized.includes('gray') || normalized.includes('grey')) return '#64748B';
  if (normalized.includes('tri')) return '#2563EB';
  return '#CBD5E1';
}
