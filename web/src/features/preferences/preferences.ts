import { PAGE_SIZES } from '@/components/tables';
import { DATE_RANGE_PRESETS, type DateRangePreset } from '@/utils/date-range';

/**
 * Dashboard preferences (Settings, Module 14). Kept in this browser only
 * (localStorage, like the collapsed sidebar): display choices, nothing
 * sensitive, nothing the backend depends on.
 */

export type DefaultRange = Exclude<DateRangePreset, 'custom'>;

/** Keys as useStoredState writes them (it adds the "carevia-admin:" prefix). */
export const PREFERENCE_KEYS = { range: 'pref-default-range', pageSize: 'pref-page-size' } as const;

export const RANGE_CHOICES = DATE_RANGE_PRESETS.filter((p) => p.value !== 'custom') as { value: DefaultRange; label: string }[];
export const DEFAULT_PAGE_SIZE = 20;

function read(key: string): unknown {
  try {
    const raw = window.localStorage.getItem(`carevia-admin:${key}`);
    return raw === null ? null : JSON.parse(raw);
  } catch {
    return null;
  }
}

/** The admin's chosen default date range, or null to use each page's own. */
export function preferredRange(): DefaultRange | null {
  const v = read(PREFERENCE_KEYS.range);
  return RANGE_CHOICES.some((c) => c.value === v) ? (v as DefaultRange) : null;
}

/** Rows per page that tables start with. */
export function preferredPageSize(): number {
  const v = read(PREFERENCE_KEYS.pageSize);
  return (PAGE_SIZES as readonly unknown[]).includes(v) ? (v as number) : DEFAULT_PAGE_SIZE;
}
