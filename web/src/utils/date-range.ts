/**
 * Date ranges for the global date filter, reports and sales analytics.
 *
 * A range is two calendar dates, `from` and `to`, both INCLUDED, written as
 * 'YYYY-MM-DD' (the same convention as the backend schema). Presets are worked
 * out in the administrator's own time zone, from the "today" passed in, so the
 * functions stay pure and testable.
 *
 * Calendar maths uses Date.UTC on purpose: a calendar date has no time of day,
 * so working in UTC means daylight-saving changes can never shift a day.
 */

export type DateRangePreset =
  | 'today'
  | 'yesterday'
  | 'last7'
  | 'last30'
  | 'last90'
  | 'thisMonth'
  | 'lastMonth'
  | 'thisYear'
  | 'custom';

/** Inclusive calendar-date range, 'YYYY-MM-DD'. */
export interface DateRange {
  from: string;
  to: string;
}

/** Size of the buckets a chart groups its data into. */
export type Granularity = 'day' | 'week' | 'month' | 'year';

export const DATE_RANGE_PRESETS: readonly { value: DateRangePreset; label: string }[] = [
  { value: 'today', label: 'Today' },
  { value: 'yesterday', label: 'Yesterday' },
  { value: 'last7', label: 'Last 7 days' },
  { value: 'last30', label: 'Last 30 days' },
  { value: 'last90', label: 'Last 90 days' },
  { value: 'thisMonth', label: 'This month' },
  { value: 'lastMonth', label: 'Last month' },
  { value: 'thisYear', label: 'This year' },
  { value: 'custom', label: 'Custom range' },
];

export const GRANULARITY_LABELS: Record<Granularity, string> = {
  day: 'Daily',
  week: 'Weekly',
  month: 'Monthly',
  year: 'Yearly',
};

/** Longest custom range accepted, so one request can't ask for decades of daily buckets. */
export const MAX_RANGE_DAYS = 3 * 366;

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_MS = 86_400_000;

const pad = (n: number) => String(n).padStart(2, '0');

function fromUtc(ms: number): string {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

/** Milliseconds at UTC midnight of an ISO date, or null when it isn't a real calendar date. */
function toUtc(iso: string): number | null {
  const m = ISO_DATE.exec(iso);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const ms = Date.UTC(y, mo - 1, d);
  // Rejects dates like 2026-02-30, which Date.UTC would silently roll over.
  return fromUtc(ms) === iso ? ms : null;
}

export function isIsoDate(value: string): boolean {
  return toUtc(value) !== null;
}

/** Today's calendar date in the browser's (the administrator's) time zone. */
export function todayIso(now: Date = new Date()): string {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function addDays(iso: string, days: number): string {
  const ms = toUtc(iso);
  if (ms === null) throw new RangeError(`Not a valid date: ${iso}`);
  return fromUtc(ms + days * DAY_MS);
}

/** Number of calendar days in a range, both ends included (a single day is 1). */
export function rangeDayCount({ from, to }: DateRange): number {
  const a = toUtc(from);
  const b = toUtc(to);
  if (a === null || b === null) return 0;
  return Math.round((b - a) / DAY_MS) + 1;
}

/** The range a preset covers, ending on `today`. 'custom' has no fixed range and returns null. */
export function resolvePreset(preset: DateRangePreset, today: string = todayIso()): DateRange | null {
  const ms = toUtc(today);
  if (ms === null) throw new RangeError(`Not a valid date: ${today}`);
  const d = new Date(ms);
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth();

  switch (preset) {
    case 'today':
      return { from: today, to: today };
    case 'yesterday': {
      const day = addDays(today, -1);
      return { from: day, to: day };
    }
    case 'last7':
      return { from: addDays(today, -6), to: today };
    case 'last30':
      return { from: addDays(today, -29), to: today };
    case 'last90':
      return { from: addDays(today, -89), to: today };
    case 'thisMonth':
      return { from: fromUtc(Date.UTC(y, m, 1)), to: today };
    case 'lastMonth':
      // Day 0 of this month is the last day of the previous month.
      return { from: fromUtc(Date.UTC(y, m - 1, 1)), to: fromUtc(Date.UTC(y, m, 0)) };
    case 'thisYear':
      return { from: fromUtc(Date.UTC(y, 0, 1)), to: today };
    case 'custom':
      return null;
  }
}

/**
 * Checks a custom range typed by the administrator. Returns a message to show,
 * or null when the range is fine. A range ending after today is allowed to be
 * picked but is cut back to today by `clampToToday`.
 */
export function validateRange(range: DateRange, today: string = todayIso()): string | null {
  if (!isIsoDate(range.from)) return 'Choose a valid start date.';
  if (!isIsoDate(range.to)) return 'Choose a valid end date.';
  if (range.from > range.to) return 'The start date must be on or before the end date.';
  if (range.from > today) return 'The start date cannot be in the future.';
  if (rangeDayCount(range) > MAX_RANGE_DAYS) return 'Choose a range of three years or less.';
  return null;
}

export function clampToToday(range: DateRange, today: string = todayIso()): DateRange {
  return range.to > today ? { from: range.from, to: today } : range;
}

/** The range of the same length just before this one, for "vs previous period" comparisons. */
export function previousPeriod(range: DateRange): DateRange {
  const days = rangeDayCount(range);
  const to = addDays(range.from, -1);
  return { from: addDays(to, -(days - 1)), to };
}

/** A sensible chart bucket size so a chart has neither 2 nor 1,000 points. */
export function suggestGranularity(range: DateRange): Granularity {
  const days = rangeDayCount(range);
  if (days <= 62) return 'day';
  if (days <= 26 * 7) return 'week';
  if (days <= 3 * 366) return 'month';
  return 'year';
}

/** Short human label, e.g. "3 Dec 2026" or "1 Nov – 30 Nov 2026". */
export function formatRangeLabel(range: DateRange, locale?: string): string {
  const a = toUtc(range.from);
  const b = toUtc(range.to);
  if (a === null || b === null) return '';
  const full = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  if (a === b) return full.format(a);
  const sameYear = range.from.slice(0, 4) === range.to.slice(0, 4);
  const start = sameYear ? new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(a) : full.format(a);
  return `${start} – ${full.format(b)}`;
}
