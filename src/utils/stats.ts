import type { Product, StockMovement } from '../types/inventory';
import { toLocalDateString } from './format';

export interface PeriodFlow {
  label: string;
  rangeLabel: string;
  startDate: string; // YYYY-MM-DD inclusive
  endDate: string; // YYYY-MM-DD inclusive
  received: number;
  issued: number;
  receivedCount: number;
  issuedCount: number;
}

export interface SupplyComparison {
  currentWeek: PeriodFlow;
  previousWeek: PeriodFlow;
  currentMonth: PeriodFlow;
  previousMonth: PeriodFlow;
  hasPreviousWeekData: boolean;
  hasPreviousMonthData: boolean;
  topConsumed: Array<{
    productId: string;
    productName: string;
    productCode: string;
    color: string;
    unit: string;
    issuedTotal: number;
    issueCount: number;
  }>;
}

function getMondayStart(date: Date): Date {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const day = d.getDay(); // 0 = Sun, 1 = Mon, ...
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  return d;
}

function addDays(date: Date, days: number): Date {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  d.setDate(d.getDate() + days);
  return d;
}

function formatShortMonthDay(d: Date): string {
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function formatMonthName(d: Date): string {
  return d.toLocaleDateString(undefined, { month: 'short', year: 'numeric' });
}

function summarizePeriod(
  movements: StockMovement[],
  label: string,
  rangeLabel: string,
  startDate: string,
  endDate: string,
): PeriodFlow {
  let received = 0;
  let issued = 0;
  let receivedCount = 0;
  let issuedCount = 0;

  for (const m of movements) {
    if (m.date < startDate || m.date > endDate) continue;
    if (m.type === 'receive') {
      received += m.quantity;
      receivedCount += 1;
    } else {
      issued += m.quantity;
      issuedCount += 1;
    }
  }

  return { label, rangeLabel, startDate, endDate, received, issued, receivedCount, issuedCount };
}

/**
 * Compute weekly (Mon–Sun) and calendar monthly incoming/outgoing totals strictly
 * from existing movement history with safe local-date boundaries.
 */
export function computeSupplyComparison(
  movements: StockMovement[],
  products: Product[],
  referenceDate: Date = new Date(),
): SupplyComparison {
  const weekStart = getMondayStart(referenceDate);
  const weekEnd = addDays(weekStart, 6);
  const prevWeekStart = addDays(weekStart, -7);
  const prevWeekEnd = addDays(weekStart, -1);

  const monthStart = new Date(referenceDate.getFullYear(), referenceDate.getMonth(), 1);
  const monthEnd = new Date(referenceDate.getFullYear(), referenceDate.getMonth() + 1, 0);
  const prevMonthStart = new Date(referenceDate.getFullYear(), referenceDate.getMonth() - 1, 1);
  const prevMonthEnd = new Date(referenceDate.getFullYear(), referenceDate.getMonth(), 0);

  const currentWeek = summarizePeriod(
    movements,
    'This week',
    `${formatShortMonthDay(weekStart)} – ${formatShortMonthDay(weekEnd)}`,
    toLocalDateString(weekStart),
    toLocalDateString(weekEnd),
  );

  const previousWeek = summarizePeriod(
    movements,
    'Last week',
    `${formatShortMonthDay(prevWeekStart)} – ${formatShortMonthDay(prevWeekEnd)}`,
    toLocalDateString(prevWeekStart),
    toLocalDateString(prevWeekEnd),
  );

  const currentMonth = summarizePeriod(
    movements,
    'This month',
    formatMonthName(monthStart),
    toLocalDateString(monthStart),
    toLocalDateString(monthEnd),
  );

  const previousMonth = summarizePeriod(
    movements,
    'Last month',
    formatMonthName(prevMonthStart),
    toLocalDateString(prevMonthStart),
    toLocalDateString(prevMonthEnd),
  );

  const productMap = new Map(products.map((p) => [p.id, p]));
  const consumedMap = new Map<
    string,
    { productId: string; productName: string; productCode: string; color: string; unit: string; issuedTotal: number; issueCount: number }
  >();

  for (const m of movements) {
    if (m.type !== 'issue') continue;
    const p = productMap.get(m.productId);
    const prev = consumedMap.get(m.productId);
    if (prev) {
      prev.issuedTotal += m.quantity;
      prev.issueCount += 1;
    } else {
      consumedMap.set(m.productId, {
        productId: m.productId,
        productName: p?.name ?? m.productName,
        productCode: p?.code ?? m.productCode,
        color: p?.color ?? 'N/A',
        unit: p?.unit ?? 'cartridge',
        issuedTotal: m.quantity,
        issueCount: 1,
      });
    }
  }

  const topConsumed = [...consumedMap.values()]
    .sort((a, b) => b.issuedTotal - a.issuedTotal || b.issueCount - a.issueCount)
    .slice(0, 4);

  return {
    currentWeek,
    previousWeek,
    currentMonth,
    previousMonth,
    hasPreviousWeekData: previousWeek.receivedCount > 0 || previousWeek.issuedCount > 0,
    hasPreviousMonthData: previousMonth.receivedCount > 0 || previousMonth.issuedCount > 0,
    topConsumed,
  };
}

/**
 * Format a concise delta text comparing current value to previous period.
 */
export function formatPeriodDelta(current: number, previous: number, hasPrevious: boolean): string | null {
  if (!hasPrevious && previous === 0) return null;
  const diff = current - previous;
  if (diff === 0) return 'Same as previous';
  return diff > 0 ? `+${diff} vs previous` : `${diff} vs previous`;
}
