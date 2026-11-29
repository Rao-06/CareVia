/**
 * Calendar-date helpers. Dates without a time (e.g. date of birth) are stored
 * as 'YYYY-MM-DD' strings in the device's local calendar, so they never shift
 * by a day because of time zones.
 */

const pad = (n: number) => String(n).padStart(2, '0');

/** Date -> 'YYYY-MM-DD' using local calendar fields. */
export function toIsoDate(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** 'YYYY-MM-DD' -> Date at local midnight. */
export function fromIsoDate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, (m ?? 1) - 1, d ?? 1);
}

/** True for a well-formed, real calendar date such as '1958-03-12'. */
export function isValidIsoDate(iso: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  return toIsoDate(fromIsoDate(iso)) === iso;
}

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

/** '1958-03-12' -> '12 March 1958'. Spelled-out months avoid day/month confusion. */
export function formatLongDate(iso: string): string {
  const d = fromIsoDate(iso);
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

/** Date -> '8:30 AM'. */
export function formatTime(date: Date): string {
  const h = date.getHours();
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:${pad(date.getMinutes())} ${h < 12 ? 'AM' : 'PM'}`;
}

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** Date -> 'Saturday, 28 November'. */
export function formatDayHeading(date: Date): string {
  return `${WEEKDAYS[date.getDay()]}, ${date.getDate()} ${MONTHS[date.getMonth()]}`;
}

/** Friendly greeting for the time of day. */
export function greetingFor(date: Date): string {
  const h = date.getHours();
  if (h < 5) return 'Hello';
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}
