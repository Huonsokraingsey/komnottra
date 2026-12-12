import { toIsoDate } from '@/lib/dateUtils';
import type { ReceiptData } from '@/types';
import type { ChartPoint } from '@/components/dashboard/SpendingChart';

export type RangeDays = 7 | 30 | 90;

const DAY_MS = 24 * 60 * 60 * 1000;

/** YYYY-MM-DD of a date, in local time. */
export function isoDay(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function addDays(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  return isoDay(new Date(new Date(y, m - 1, d).getTime() + days * DAY_MS));
}

const dayLabel = (iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

/** A receipt's total in the workspace's base currency, at the workspace rate. */
export function inBase(r: ReceiptData, base: 'KHR' | 'USD', rate: number): number {
  if (r.currency === base) return r.total;
  return base === 'KHR' ? r.total * rate : r.total / rate;
}

export interface PeriodStats {
  income: number;
  expenses: number;
  approved: number;
}

/** The last `days` days, today included: [first day, today], plus the period just before. */
export function periods(days: RangeDays, today: string) {
  const start = addDays(today, -(days - 1));
  return {
    current: { start, end: today },
    previous: { start: addDays(start, -days), end: addDays(start, -1) },
  };
}

const within = (iso: string, p: { start: string; end: string }) => iso >= p.start && iso <= p.end;

/** Approved receipts only: income, expenses (base currency) and how many, in a period. */
export function statsFor(
  receipts: ReceiptData[],
  period: { start: string; end: string },
  base: 'KHR' | 'USD',
  rate: number,
): PeriodStats {
  const out: PeriodStats = { income: 0, expenses: 0, approved: 0 };
  for (const r of receipts) {
    if (r.status !== 'APPROVED') continue;
    const day = toIsoDate(r.date);
    if (!day || !within(day, period)) continue;
    out.approved += 1;
    if (r.type === 'INCOME') out.income += inBase(r, base, rate);
    else out.expenses += inBase(r, base, rate);
  }
  return out;
}

/** Percentage change from `before` to `now`; null when there's nothing to compare with. */
export function change(now: number, before: number): number | null {
  if (before <= 0) return null;
  return Math.round(((now - before) / before) * 100);
}

/**
 * Approved expenses over the period, for the chart: one point a day for 7 and 30 days,
 * one a week for 90 (each week starting on the period's first day).
 */
export function expenseSeries(
  receipts: ReceiptData[],
  days: RangeDays,
  today: string,
  base: 'KHR' | 'USD',
  rate: number,
): ChartPoint[] {
  const { current } = periods(days, today);
  const step = days === 90 ? 7 : 1;
  const points: ChartPoint[] = [];
  for (let s = current.start; s <= current.end; s = addDays(s, step)) {
    points.push({ start: s, label: step === 7 ? `Week of ${dayLabel(s)}` : dayLabel(s), value: 0 });
  }
  for (const r of receipts) {
    if (r.status !== 'APPROVED' || r.type === 'INCOME') continue;
    const day = toIsoDate(r.date);
    if (!day || !within(day, current)) continue;
    // The last bucket that starts on or before the receipt's day.
    for (let i = points.length - 1; i >= 0; i--) {
      if (points[i].start <= day) {
        points[i].value += inBase(r, base, rate);
        break;
      }
    }
  }
  return points;
}
