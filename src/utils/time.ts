/** Helpers for times of day stored as 'HH:mm' (24-hour, local time). */

const pad = (n: number) => String(n).padStart(2, '0');

export function isValidTimeOfDay(value: string): boolean {
  const match = /^(\d{2}):(\d{2})$/.exec(value);
  if (!match) return false;
  const h = Number(match[1]);
  const m = Number(match[2]);
  return h >= 0 && h <= 23 && m >= 0 && m <= 59;
}

export function parseTimeOfDay(value: string): {
  hours: number;
  minutes: number;
} {
  const [h, m] = value.split(':').map(Number);
  return { hours: h ?? 0, minutes: m ?? 0 };
}

/** Date -> 'HH:mm'. */
export function toTimeOfDay(date: Date): string {
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** 'HH:mm' -> a Date today at that time (for seeding time pickers). */
export function timeOfDayToDate(value: string, base: Date = new Date()): Date {
  const { hours, minutes } = parseTimeOfDay(value);
  return new Date(base.getFullYear(), base.getMonth(), base.getDate(), hours, minutes, 0, 0);
}

/** '20:05' -> '8:05 PM'. */
export function formatTimeOfDay(value: string): string {
  const { hours, minutes } = parseTimeOfDay(value);
  const hour12 = hours % 12 === 0 ? 12 : hours % 12;
  return `${hour12}:${pad(minutes)} ${hours < 12 ? 'AM' : 'PM'}`;
}

/** Sorted, de-duplicated list of times. */
export function normaliseTimes(times: string[]): string[] {
  return [...new Set(times)].sort();
}
