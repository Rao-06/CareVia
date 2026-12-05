import { daysBetween } from '@/features/schedules/logic/generate-doses';
import { formatLongDate, fromIsoDate, toIsoDate } from '@/utils/date';

import { MAX_RANGE_DAYS, type HistoryPeriod } from '../constants';

/**
 * A range of whole calendar days in the phone's time zone, 'YYYY-MM-DD',
 * both ends included. The same local days the dashboard and schedules use,
 * and the server keeps the patient's time zone in step (X-Time-Zone).
 */
export interface DateRange {
  from: string;
  to: string;
}

const dayOffset = (now: Date, offset: number) =>
  toIsoDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset));

/** Days in a range, counting both ends ('2026-12-01' to '2026-12-15' is 15). */
export function rangeDays({ from, to }: DateRange): number {
  return daysBetween(from, to) + 1;
}

/** The last `days` days, ending today. */
export function lastDays(now: Date, days: number): DateRange {
  return { from: dayOffset(now, -(days - 1)), to: dayOffset(now, 0) };
}

/** The range for a period. `custom` is used as given (check it with validateRange first). */
export function rangeFor(period: HistoryPeriod, now: Date, custom: DateRange): DateRange {
  switch (period) {
    case 'today':
      return lastDays(now, 1);
    case 'yesterday':
      return { from: dayOffset(now, -1), to: dayOffset(now, -1) };
    case '7':
      return lastDays(now, 7);
    case '30':
      return lastDays(now, 30);
    case '90':
      return lastDays(now, 90);
    case 'custom':
      return custom;
  }
}

/** A plain-language problem with a chosen range, or null if it can be used. */
export function validateRange(range: { from: string | null; to: string | null }, now: Date): string | null {
  const { from, to } = range;
  if (!from || !to) return 'Please choose a start date and an end date.';
  if (to < from) return 'The end date cannot be before the start date.';
  if (from > toIsoDate(now)) return 'The start date cannot be in the future.';
  if (rangeDays({ from, to }) > MAX_RANGE_DAYS) return `Please choose ${MAX_RANGE_DAYS} days or fewer.`;
  return null;
}

/** "Today", "Yesterday", "Last 7 days", "3 December 2026" or "1 to 15 December 2026". */
export function describeRange(range: DateRange, now: Date): string {
  const today = toIsoDate(now);
  if (range.from === range.to) {
    if (range.from === today) return 'Today';
    if (range.from === dayOffset(now, -1)) return 'Yesterday';
    return formatLongDate(range.from);
  }
  if (range.to === today) return `Last ${rangeDays(range)} days`;
  const a = fromIsoDate(range.from);
  const b = fromIsoDate(range.to);
  if (a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth()) {
    return `${a.getDate()} to ${formatLongDate(range.to)}`;
  }
  return `${formatLongDate(range.from)} to ${formatLongDate(range.to)}`;
}

/** From the 1st of this month to today. */
export function thisMonth(now: Date): DateRange {
  return { from: toIsoDate(new Date(now.getFullYear(), now.getMonth(), 1)), to: toIsoDate(now) };
}

/** The whole of last month. */
export function lastMonth(now: Date): DateRange {
  return {
    from: toIsoDate(new Date(now.getFullYear(), now.getMonth() - 1, 1)),
    to: toIsoDate(new Date(now.getFullYear(), now.getMonth(), 0)),
  };
}
