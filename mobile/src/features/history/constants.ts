import type { HistoryStatus } from './types';

export type HistoryPeriod = 'today' | 'yesterday' | '7' | '30' | '90' | 'custom';

export const HISTORY_PERIODS: readonly { value: HistoryPeriod; label: string }[] = [
  { value: 'today', label: 'Today' },
  { value: 'yesterday', label: 'Yesterday' },
  { value: '7', label: 'Last 7 days' },
  { value: '30', label: 'Last 30 days' },
  { value: '90', label: 'Last 90 days' },
  { value: 'custom', label: 'Choose dates' },
];

export const DEFAULT_HISTORY_PERIOD: HistoryPeriod = '7';

/** Longest range for a custom period or a report (a year, counting both ends). */
export const MAX_RANGE_DAYS = 366;

/** Statuses the patient can filter the list by ("due" doses are always shown). */
export const STATUS_FILTERS: readonly {
  value: Exclude<HistoryStatus, 'due'>;
  label: string;
}[] = [
  { value: 'taken', label: 'Taken' },
  { value: 'skipped', label: 'Skipped' },
  { value: 'missed', label: 'Missed' },
];

/** How many days of doses are shown before "Show earlier days". */
export const DAYS_PER_PAGE = 7;
