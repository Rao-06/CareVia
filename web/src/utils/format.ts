/**
 * Display formatting for numbers, money and dates. Uses the browser's locale
 * unless one is passed. Missing values show as an em dash, never as 0, so
 * "no data" is never mistaken for "zero".
 */

export const MISSING = '—';

type Maybe<T> = T | null | undefined;

export function formatNumber(value: Maybe<number>, locale?: string): string {
  return value === null || value === undefined || !Number.isFinite(value) ? MISSING : new Intl.NumberFormat(locale).format(value);
}

/** 12,400 → "12.4K". For chart axes and tight spaces; tables use formatNumber. */
export function formatCompact(value: Maybe<number>, locale?: string): string {
  return value === null || value === undefined || !Number.isFinite(value)
    ? MISSING
    : new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 1 }).format(value);
}

/** 0.256 → "25.6%". Takes a ratio (0–1), not a percentage. */
export function formatPercent(ratio: Maybe<number>, locale?: string, fractionDigits = 1): string {
  return ratio === null || ratio === undefined || !Number.isFinite(ratio)
    ? MISSING
    : new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: fractionDigits }).format(ratio);
}

/**
 * Money from an amount in MINOR units (e.g. paisa, cents), with the currency
 * the payment record states. There is deliberately no default currency: a
 * figure is only shown when a verified record says what currency it is in.
 */
/**
 * Decimal places of a currency's minor unit, by ISO 4217 (PKR, USD: 2).
 * Not Intl's display digits: browsers show PKR without decimals, but
 * amounts are stored in paisa, so the two must not be mixed up.
 */
const ISO_MINOR_DIGITS: Record<string, number> = { JPY: 0, KRW: 0, VND: 0, CLP: 0, ISK: 0, UGX: 0, BHD: 3, KWD: 3, OMR: 3, JOD: 3, TND: 3, IQD: 3, LYD: 3 };
export const minorDigits = (currency: string): number => ISO_MINOR_DIGITS[currency.toUpperCase()] ?? 2;

/** An amount stored in minor units (paisa, cents), e.g. 49900 PKR → "PKR 499.00". */
export function formatMoney(minorUnits: Maybe<number>, currency: string, locale?: string): string {
  if (minorUnits === null || minorUnits === undefined || !Number.isFinite(minorUnits)) return MISSING;
  const digits = minorDigits(currency);
  const fmt = new Intl.NumberFormat(locale, { style: 'currency', currency, minimumFractionDigits: digits, maximumFractionDigits: digits });
  return fmt.format(minorUnits / 10 ** digits);
}

function toDate(value: Maybe<string | Date>): Date | null {
  if (value === null || value === undefined || value === '') return null;
  // A bare 'YYYY-MM-DD' is a calendar date: read it as UTC so it never shifts a day.
  const d = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00Z`) : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** "3 Dec 2026". Calendar dates ('YYYY-MM-DD') and timestamps both work. */
export function formatDate(value: Maybe<string | Date>, locale?: string): string {
  const d = toDate(value);
  if (!d) return MISSING;
  const calendarOnly = typeof value === 'string' && value.length === 10;
  return new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    ...(calendarOnly ? { timeZone: 'UTC' } : {}),
  }).format(d);
}

/** "3 Dec 2026, 14:05" in the administrator's time zone. For timestamps (last login, audit entries). */
export function formatDateTime(value: Maybe<string | Date>, locale?: string): string {
  const d = toDate(value);
  return d
    ? new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(d)
    : MISSING;
}

/** "5 minutes ago", "2 days ago". Falls back to the date after 30 days. */
export function formatRelative(value: Maybe<string | Date>, now: Date = new Date(), locale?: string): string {
  const d = toDate(value);
  if (!d) return MISSING;
  const seconds = Math.round((d.getTime() - now.getTime()) / 1000);
  const abs = Math.abs(seconds);
  if (abs > 30 * 86_400) return formatDate(d, locale);
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
  if (abs < 60) return rtf.format(seconds, 'second');
  if (abs < 3_600) return rtf.format(Math.round(seconds / 60), 'minute');
  if (abs < 86_400) return rtf.format(Math.round(seconds / 3_600), 'hour');
  return rtf.format(Math.round(seconds / 86_400), 'day');
}
