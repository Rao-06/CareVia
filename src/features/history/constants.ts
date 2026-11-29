import type { HistoryStatus } from './types';

export type HistoryPeriod = '7' | '30' | '90';

export const HISTORY_PERIODS: readonly {
  value: HistoryPeriod;
  label: string;
  days: number;
}[] = [
  { value: '7', label: '7 days', days: 7 },
  { value: '30', label: '30 days', days: 30 },
  { value: '90', label: '90 days', days: 90 },
];

export const DEFAULT_HISTORY_PERIOD: HistoryPeriod = '7';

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
