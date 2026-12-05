import type { Weekday } from './types';

export const WEEKDAY_SHORT: Record<Weekday, string> = {
  0: 'Sun',
  1: 'Mon',
  2: 'Tue',
  3: 'Wed',
  4: 'Thu',
  5: 'Fri',
  6: 'Sat',
};

export const WEEKDAY_LONG: Record<Weekday, string> = {
  0: 'Sunday',
  1: 'Monday',
  2: 'Tuesday',
  3: 'Wednesday',
  4: 'Thursday',
  5: 'Friday',
  6: 'Saturday',
};

/** Monday-first order for pickers. */
export const WEEKDAY_ORDER: Weekday[] = [1, 2, 3, 4, 5, 6, 0];

export const DUE_WINDOW_OPTIONS = [
  { value: '30', label: '30 min' },
  { value: '60', label: '1 hour' },
  { value: '120', label: '2 hours' },
  { value: '240', label: '4 hours' },
] as const;

export const DEFAULT_DUE_WINDOW_MINUTES = 60;
export const MAX_TIMES_PER_DAY = 8;
export const MIN_INTERVAL_DAYS = 2;
export const MAX_INTERVAL_DAYS = 30;

export type DayPeriod = 'morning' | 'afternoon' | 'evening' | 'night';

export interface DayPeriodConfig {
  key: DayPeriod;
  label: string;
  /** Ionicons name. */
  icon: 'sunny-outline' | 'partly-sunny-outline' | 'cloudy-night-outline' | 'moon-outline';
  /** 'HH:mm' this part of the day starts at; it ends where the next one starts. */
  from: string;
  /** Quick-pick times. Suggestions only: any time can be added with "Other time". */
  presets: string[];
}

/**
 * Parts of the day for the schedule editor, in order. Change the presets or
 * the boundaries here; the editor and its summary follow. Times before the
 * first part (e.g. 2:00 AM) count as Night.
 */
export const DAY_PERIODS: readonly DayPeriodConfig[] = [
  { key: 'morning', label: 'Morning', icon: 'sunny-outline', from: '05:00', presets: ['06:00', '07:00', '08:00', '09:00'] },
  { key: 'afternoon', label: 'Afternoon', icon: 'partly-sunny-outline', from: '12:00', presets: ['12:00', '13:00', '14:00', '15:00'] },
  { key: 'evening', label: 'Evening', icon: 'cloudy-night-outline', from: '17:00', presets: ['17:00', '18:00', '19:00', '20:00'] },
  { key: 'night', label: 'Night', icon: 'moon-outline', from: '21:00', presets: ['21:00', '22:00', '23:00'] },
];
